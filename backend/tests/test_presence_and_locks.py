"""PostgreSQL integration tests for soft presence, RBAC SSE updates, and history skip."""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import select

from rovon_server.database import EditOperation, EpisodePresence, Team
from rovon_server.realtime import dataset_event_hub
from rovon_server.scanner import scan_datasets

try:
    from .pg_test_base import PostgreSQLTransactionTestCase, asgi_request
    from .test_curation_and_export import TEST_FPS, _create_real_lerobot_dataset
except ImportError:
    from pg_test_base import PostgreSQLTransactionTestCase, asgi_request
    from test_curation_and_export import TEST_FPS, _create_real_lerobot_dataset


class TestPresenceAndLocks(PostgreSQLTransactionTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.tmp_dir = tempfile.TemporaryDirectory(prefix="rovon_pg_presence_")
        self.datasets_dir = Path(self.tmp_dir.name) / "datasets"
        self.dataset_id = f"presence_ds_{uuid.uuid4().hex[:8]}"
        _create_real_lerobot_dataset(self.datasets_dir, self.dataset_id, (24, 20, 16), TEST_FPS)

        self.env_patch = patch.dict(
            os.environ,
            {
                "ROVON_DATASETS_DIR": str(self.datasets_dir),
                "ROVON_DEFAULT_TEAM_AUTO_JOIN": "false",
            },
        )
        self.env_patch.start()
        self.addCleanup(self.env_patch.stop)
        self.addCleanup(self.tmp_dir.cleanup)

        try:
            scan_datasets(datasets_dir=self.datasets_dir, session=self.db)

            self.owner_username = f"Owner{uuid.uuid4().hex[:6]}"
            self.authenticate_test_user(username=self.owner_username)
            self.assign_default_team_owner(self.owner_username)

            default_team = self.db.scalar(select(Team).where(Team.slug == "default"))
            assert default_team is not None
            self.default_team_id = str(default_team.id)

            self.editor_username = f"Editor{uuid.uuid4().hex[:6]}"
            self.editor_id, self.editor_cookie = self.register_extra_user(self.editor_username)
            self._add_team_member(self.default_team_id, self.editor_username, "editor")

            self.admin_username = f"Admin{uuid.uuid4().hex[:6]}"
            self.admin_id, self.admin_cookie = self.register_extra_user(self.admin_username)
            self._add_team_member(self.default_team_id, self.admin_username, "admin")

            self.viewer_username = f"Viewer{uuid.uuid4().hex[:6]}"
            self.viewer_id, self.viewer_cookie = self.register_extra_user(self.viewer_username)
            self._add_team_member(self.default_team_id, self.viewer_username, "viewer")

            self.outsider_username = f"Outsider{uuid.uuid4().hex[:6]}"
            self.outsider_id, self.outsider_cookie = self.register_extra_user(self.outsider_username)
        except Exception:
            super().tearDown()
            raise

    def tearDown(self) -> None:
        super().tearDown()

    def _add_team_member(self, team_id: str, username: str, role: str) -> None:
        st, _, _ = self.request(
            "POST",
            f"/api/teams/{team_id}/members",
            json_body={"username": username, "role": role},
        )
        self.assertEqual(st, 201)

    def _headers(
        self,
        cookie_hdr: dict[str, str] | None = None,
        actor_id: str = "tab-1",
    ) -> dict[str, str]:
        hdrs = dict(cookie_hdr or self.auth_headers)
        hdrs["X-Rovon-Actor-Id"] = actor_id
        return hdrs

    def _list_episodes(self) -> list[dict[str, object]]:
        st, _, body = self.request("GET", f"/api/datasets/{self.dataset_id}/episodes")
        self.assertEqual(st, 200)
        return list(json.loads(body))

    def test_presence_lifecycle_and_ttl_pruning(self) -> None:
        episodes = self._list_episodes()
        ep0_id = str(episodes[0]["id"])
        ep1_id = str(episodes[1]["id"])

        # Owner joins ep0 in default soft mode.
        st, _, body = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(actor_id="owner-tab"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st, 200)
        payload = json.loads(body)
        self.assertFalse(payload["episode_auto_lock"])
        self.assertEqual(payload["lease_ttl_s"], 45)
        self.assertIsNotNone(payload["self_presence"])
        self.assertEqual(payload["self_presence"]["mode"], "editing")
        self.assertFalse(payload["self_presence"]["has_lock"])
        self.assertEqual(payload["self_presence"]["episode_index"], 0)

        # Editor joins ep1.
        st_ed, _, _ = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.editor_cookie, actor_id="editor-tab"),
            json_body={"episode_id": ep1_id},
        )
        self.assertEqual(st_ed, 200)

        # GET presence lists both.
        st_list, _, body_list = self.request("GET", f"/api/datasets/{self.dataset_id}/presence")
        self.assertEqual(st_list, 200)
        participants = json.loads(body_list)["participants"]
        self.assertEqual(len(participants), 2)

        # Simulate expired lease on editor row -> GET prunes expired entry.
        editor_row = self.db.scalar(
            select(EpisodePresence).where(
                EpisodePresence.dataset_id == self.dataset_id,
                EpisodePresence.actor_id == f"{self.editor_id}:editor-tab",
            )
        )
        assert editor_row is not None
        editor_row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
        self.db.flush()

        st_after_exp, _, body_after_exp = self.request(
            "GET", f"/api/datasets/{self.dataset_id}/presence"
        )
        self.assertEqual(st_after_exp, 200)
        self.assertEqual(len(json.loads(body_after_exp)["participants"]), 1)

        # Owner leaves via POST /leave (beacon endpoint) -> roster becomes empty.
        st_leave, _, body_leave = self.request(
            "POST",
            f"/api/datasets/{self.dataset_id}/presence/leave?actor_id=owner-tab",
            headers=self._headers(actor_id="owner-tab"),
        )
        self.assertEqual(st_leave, 200)
        self.assertTrue(json.loads(body_leave)["removed"])

        st_empty, _, body_empty = self.request("GET", f"/api/datasets/{self.dataset_id}/presence")
        self.assertEqual(st_empty, 200)
        self.assertEqual(json.loads(body_empty)["participants"], [])

    def test_soft_mode_concurrent_editing_updated_by_and_history_skip(self) -> None:
        episodes = self._list_episodes()
        ep0_id = str(episodes[0]["id"])

        # Both owner and editor open ep0 in soft presence mode -> both have mode="editing", no locks.
        st1, _, b1 = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(actor_id="o-1"),
            json_body={"episode_id": ep0_id},
        )
        st2, _, b2 = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.editor_cookie, actor_id="e-1"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st1, 200)
        self.assertEqual(st2, 200)
        self.assertFalse(json.loads(b1)["self_presence"]["has_lock"])
        self.assertFalse(json.loads(b2)["self_presence"]["has_lock"])

        # Owner edits task on ep0 (succeeds, sets updated_by_user).
        st_task, _, body_task = self.request(
            "PATCH",
            f"/api/episodes/{ep0_id}/task",
            headers=self._headers(actor_id="o-1"),
            json_body={"task_text": "owner updated task", "expected_version": 1},
        )
        self.assertEqual(st_task, 200)
        ep_detail = json.loads(body_task)["episode_detail"]
        self.assertIsNotNone(ep_detail["updated_by_user"])
        self.assertEqual(ep_detail["updated_by_user"]["username"], self.owner_username)
        self.assertIsNotNone(ep_detail["updated_at"])

        # Editor trims ep0 on same version (expected_version=1): independent field auto-merges cleanly (v3)!
        st_merge_trim, _, body_merge_trim = self.request(
            "PATCH",
            f"/api/episodes/{ep0_id}/trim",
            headers=self._headers(self.editor_cookie, actor_id="e-1"),
            json_body={"start_frame": 1, "end_frame": 10, "expected_version": 1},
        )
        self.assertEqual(st_merge_trim, 200)
        trim_res = json.loads(body_merge_trim)
        self.assertTrue(trim_res["auto_merged"])
        self.assertEqual(trim_res["episode_detail"]["version"], 3)
        self.assertEqual(trim_res["episode_detail"]["task_summary"], "owner updated task")
        self.assertEqual(trim_res["episode_detail"]["updated_by_user"]["username"], self.editor_username)

        # Owner edits task again on stale version=2 while Owner's task was overwritten? No, v3 updated clips only, so task edit on v2 also auto-merges; same-field trim on v2 -> 409!
        st_stale_trim, _, body_stale_trim = self.request(
            "PATCH",
            f"/api/episodes/{ep0_id}/trim",
            headers=self._headers(actor_id="o-1"),
            json_body={"start_frame": 2, "end_frame": 8, "expected_version": 2},
        )
        self.assertEqual(st_stale_trim, 409)
        self.assertEqual(json.loads(body_stale_trim)["detail"]["reason"], "field_conflict")

        # Same-field conflicting Undo: Owner modifies task (v3->v4), Editor modifies task (v4->v5), Owner Undo -> 409, then skip clears.
        st_task2, _, _ = self.request(
            "PATCH",
            f"/api/episodes/{ep0_id}/task",
            headers=self._headers(actor_id="o-1"),
            json_body={"task_text": "owner second task", "expected_version": 3},
        )
        self.assertEqual(st_task2, 200)
        st_task3, _, _ = self.request(
            "PATCH",
            f"/api/episodes/{ep0_id}/task",
            headers=self._headers(self.editor_cookie, actor_id="e-1"),
            json_body={"task_text": "editor steals task", "expected_version": 4},
        )
        self.assertEqual(st_task3, 200)

        st_undo_409, _, _ = self.request(
            "POST",
            f"/api/datasets/{self.dataset_id}/undo",
            headers=self._headers(actor_id="o-1"),
        )
        self.assertEqual(st_undo_409, 409)
        op_row = self.db.scalar(
            select(EditOperation)
            .where(
                EditOperation.dataset_id == self.dataset_id,
                EditOperation.actor_id == self.scoped_actor_id("o-1"),
            )
            .order_by(EditOperation.actor_seq.desc())
            .limit(1)
        )
        assert op_row is not None
        self.assertEqual(op_row.status, "applied")

        # Owner explicitly skips the conflicting undo entry -> history advances cleanly.
        st_skip, _, body_skip = self.request(
            "POST",
            f"/api/datasets/{self.dataset_id}/history/skip",
            headers=self._headers(actor_id="o-1"),
            json_body={"direction": "undo"},
        )
        self.assertEqual(st_skip, 200)
        self.assertTrue(json.loads(body_skip)["can_undo"])
        st_skip2, _, body_skip2 = self.request(
            "POST",
            f"/api/datasets/{self.dataset_id}/history/skip",
            headers=self._headers(actor_id="o-1"),
            json_body={"direction": "undo"},
        )
        self.assertEqual(st_skip2, 200)
        self.assertFalse(json.loads(body_skip2)["can_undo"])

    def test_auto_lock_endpoints_removed_and_soft_presence_team_summary(self) -> None:
        episodes = self._list_episodes()
        ep0_id = str(episodes[0]["id"])

        # Removed Auto-Lock endpoints must not be exposed.
        st_settings, _, _ = self.request(
            "PATCH",
            f"/api/teams/{self.default_team_id}/settings",
            json_body={"episode_auto_lock": True},
        )
        self.assertIn(st_settings, (404, 405))

        st_force, _, _ = self.request(
            "POST",
            f"/api/datasets/{self.dataset_id}/episodes/{ep0_id}/lock/force-release",
        )
        self.assertIn(st_force, (404, 405))

        # Viewer opens ep0 -> viewing mode, no lock; Editor opens ep0 -> editing mode, no lock.
        st_viewer, _, body_viewer = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.viewer_cookie, actor_id="v-1"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st_viewer, 200)
        self.assertFalse(json.loads(body_viewer)["self_presence"]["has_lock"])
        self.assertEqual(json.loads(body_viewer)["self_presence"]["mode"], "viewing")

        st_ed, _, body_ed = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.editor_cookie, actor_id="e-tab1"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st_ed, 200)
        self.assertFalse(json.loads(body_ed)["self_presence"]["has_lock"])
        self.assertEqual(json.loads(body_ed)["self_presence"]["mode"], "editing")

        # Team presence summary endpoint & outsider 404 guard.
        st_tp, _, body_tp = self.request("GET", f"/api/teams/{self.default_team_id}/presence")
        self.assertEqual(st_tp, 200)
        ds_entries = json.loads(body_tp)["datasets"]
        self.assertEqual(len(ds_entries), 1)
        self.assertEqual(ds_entries[0]["dataset_id"], self.dataset_id)

        self.assertEqual(
            self.request(
                "GET",
                f"/api/teams/{self.default_team_id}/presence",
                headers=self.outsider_cookie,
            )[0],
            404,
        )

    def test_permission_downgrade_updates_presence_and_emits_sse_permissions_changed(self) -> None:
        ep0_id = str(self._list_episodes()[0]["id"])

        # Editor registers soft presence on ep0.
        st_ed, _, _ = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.editor_cookie, actor_id="ed-tab"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st_ed, 200)

        # Demote Editor -> Viewer: active presence immediately becomes viewing & SSE receives permissions_changed.
        async def _observe_demotion() -> tuple[int, bytes]:
            sse_task = asyncio.create_task(
                asgi_request(
                    "GET",
                    f"/api/datasets/{self.dataset_id}/events?max_events=1&actor_id=ed-tab",
                    headers=self.editor_cookie,
                )
            )
            for _ in range(50):
                if dataset_event_hub.subscriber_count(self.dataset_id) >= 1:
                    break
                await asyncio.sleep(0.01)

            st_patch, _, _ = await asgi_request(
                "PATCH",
                f"/api/teams/{self.default_team_id}/members/{self.editor_id}",
                headers={**self.auth_headers, "content-type": "application/json"},
                body=json.dumps({"role": "viewer"}).encode("utf-8"),
            )
            self.assertEqual(st_patch, 200)
            self.db.expire_all()
            downgraded_row = self.db.scalar(
                select(EpisodePresence).where(
                    EpisodePresence.dataset_id == self.dataset_id,
                    EpisodePresence.actor_id == f"{self.editor_id}:ed-tab",
                )
            )
            assert downgraded_row is not None
            self.assertFalse(downgraded_row.can_edit)
            self.assertEqual(downgraded_row.mode, "viewing")
            # Deliver the queued access_changed + presence_changed notification cleanly inside the same transaction/hub.
            dataset_event_hub.publish_local({"type": "access_changed", "dataset_id": self.dataset_id})
            dataset_event_hub.publish_local(
                {"type": "presence_changed", "dataset_id": self.dataset_id}
            )
            return await asyncio.wait_for(sse_task, timeout=3.0)

        st_sse, _, raw_sse = asyncio.run(_observe_demotion())
        self.assertEqual(st_sse, 200)
        decoded = raw_sse.decode("utf-8")
        self.assertIn("event: permissions_changed", decoded)
        self.assertIn('"can_edit":false', decoded)

        # Register presence again and verify removing member cleans up their active presence immediately.
        st_ed2, _, _ = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.editor_cookie, actor_id="ed-tab"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st_ed2, 200)
        st_del_mem, _, _ = self.request(
            "DELETE",
            f"/api/teams/{self.default_team_id}/members/{self.editor_id}",
        )
        self.assertEqual(st_del_mem, 200)
        self.db.expire_all()
        self.assertIsNone(
            self.db.scalar(
                select(EpisodePresence).where(
                    EpisodePresence.dataset_id == self.dataset_id,
                    EpisodePresence.actor_id == f"{self.editor_id}:ed-tab",
                )
            )
        )

    def test_sse_hub_has_actor_prevents_aba_presence_removal(self) -> None:
        ep0_id = str(self._list_episodes()[0]["id"])
        scoped_actor = f"{self.editor_id}:reconnect-tab"

        async def _verify_aba() -> None:
            e1 = dataset_event_hub.register(
                self.dataset_id, user_id=self.editor_id, actor_id=scoped_actor
            )
            e2 = dataset_event_hub.register(
                self.dataset_id, user_id=self.editor_id, actor_id=scoped_actor
            )
            try:
                dataset_event_hub.unregister(self.dataset_id, e1)
                self.assertTrue(dataset_event_hub.has_actor(self.dataset_id, scoped_actor))
                dataset_event_hub.unregister(self.dataset_id, e2)
                self.assertFalse(dataset_event_hub.has_actor(self.dataset_id, scoped_actor))
            finally:
                dataset_event_hub.unregister(self.dataset_id, e1)
                dataset_event_hub.unregister(self.dataset_id, e2)

        asyncio.run(_verify_aba())

        # Also ensure presence stays intact if another connection is active.
        st_put, _, _ = self.request(
            "PUT",
            f"/api/datasets/{self.dataset_id}/presence",
            headers=self._headers(self.editor_cookie, actor_id="reconnect-tab"),
            json_body={"episode_id": ep0_id},
        )
        self.assertEqual(st_put, 200)
