"""API contract, security header, OpenAPI schema, and error-envelope tests."""

from __future__ import annotations

import asyncio
import json
import unittest

try:
    from .pg_test_base import PostgreSQLTransactionTestCase, asgi_request
except ImportError:
    from pg_test_base import PostgreSQLTransactionTestCase, asgi_request


class ApiContractUnitTests(unittest.TestCase):
    """Lightweight ASGI contract tests requiring no database writes."""

    def test_health_and_baseline_security_headers(self) -> None:
        status_code, headers, body = asyncio.run(asgi_request("GET", "/health"))
        self.assertEqual(status_code, 200)
        self.assertEqual(json.loads(body), {"status": "ok"})
        self.assertEqual(headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(headers.get("x-frame-options"), "DENY")
        self.assertEqual(headers.get("referrer-policy"), "strict-origin-when-cross-origin")

    def test_auth_config_policy_bounds_and_no_store_cache_header(self) -> None:
        status_code, headers, body = asyncio.run(asgi_request("GET", "/api/auth/config"))
        self.assertEqual(status_code, 200)
        self.assertIn("no-store", headers.get("cache-control", ""))
        payload = json.loads(body)
        self.assertEqual(payload["password_min_length"], 5)
        self.assertEqual(payload["password_max_length"], 20)
        self.assertEqual(payload["username_min_length"], 3)
        self.assertEqual(payload["username_max_length"], 32)
        self.assertIsInstance(payload["dev_mode_enabled"], bool)
        self.assertIsInstance(payload["registration_enabled"], bool)

    def test_openapi_schema_exposes_core_endpoints(self) -> None:
        status_code, headers, body = asyncio.run(asgi_request("GET", "/openapi.json"))
        self.assertEqual(status_code, 200)
        self.assertIn("application/json", headers.get("content-type", ""))
        schema = json.loads(body)
        self.assertTrue(str(schema.get("openapi", "")).startswith("3."))
        paths = set(schema.get("paths", {}).keys())
        required_paths = {
            "/health",
            "/api/auth/config",
            "/api/auth/register",
            "/api/auth/login",
            "/api/auth/logout",
            "/api/auth/delete-account",
            "/api/teams",
            "/api/datasets",
            "/api/workspace/bootstrap",
            "/api/episodes/{episode_id}",
        }
        self.assertTrue(required_paths.issubset(paths), f"Missing paths: {required_paths - paths}")

    def test_protected_routes_reject_unauthenticated_requests_and_unknown_route_is_404(self) -> None:
        protected = [
            ("GET", "/api/teams"),
            ("GET", "/api/datasets"),
            ("GET", "/api/workspace/bootstrap"),
            ("POST", "/api/scan"),
            ("POST", "/api/auth/delete-account"),
        ]
        for method, path in protected:
            hdrs = {"host": "testserver", "origin": "http://testserver"} if method != "GET" else None
            status_code, _, _ = asyncio.run(asgi_request(method, path, headers=hdrs))
            self.assertEqual(status_code, 401, f"Expected 401 for {method} {path}, got {status_code}")

        status_404, _, body_404 = asyncio.run(asgi_request("GET", "/api/does-not-exist"))
        self.assertEqual(status_404, 404)
        self.assertIn("detail", json.loads(body_404))


class ApiContractIntegrationTests(PostgreSQLTransactionTestCase):
    """Authenticated API validation boundary tests against real PostgreSQL."""

    def test_malformed_pagination_and_missing_resources_return_clean_4xx(self) -> None:
        self.authenticate_test_user()

        for query in ("limit=0", "limit=99999"):
            status_code, _, body = self.request("GET", f"/api/datasets/nonexistent/episodes/page?{query}")
            self.assertGreaterEqual(status_code, 400)
            self.assertLess(status_code, 500)
            self.assertIn("detail", json.loads(body))

        status_missing, _, body_missing = self.request("GET", "/api/episodes/nonexistent-episode-id")
        self.assertEqual(status_missing, 404)
        self.assertIn("detail", json.loads(body_missing))

    def test_mutating_endpoints_persist_before_response_for_sequential_reads(self) -> None:
        """Verify auth and team mutations are committed and immediately visible on follow-up GETs."""
        self.authenticate_test_user()

        status_create, _, body_create = self.request(
            "POST",
            "/api/teams",
            json_body={"name": "Sequential Persist Team"},
        )
        self.assertEqual(status_create, 201)
        team_id = json.loads(body_create)["id"]

        status_list, _, body_list = self.request("GET", "/api/teams")
        self.assertEqual(status_list, 200)
        team_ids = [t["id"] for t in json.loads(body_list)]
        self.assertIn(team_id, team_ids)

        status_patch, _, body_patch = self.request(
            "PATCH",
            f"/api/teams/{team_id}",
            json_body={"name": "Sequential Renamed Team"},
        )
        self.assertEqual(status_patch, 200)
        self.assertEqual(json.loads(body_patch)["name"], "Sequential Renamed Team")

        status_detail, _, body_detail = self.request("GET", f"/api/teams/{team_id}")
        self.assertEqual(status_detail, 200)
        self.assertEqual(json.loads(body_detail)["team"]["name"], "Sequential Renamed Team")

        status_delete, _, _ = self.request("DELETE", f"/api/teams/{team_id}")
        self.assertEqual(status_delete, 200)

        status_after_delete, _, _ = self.request("GET", f"/api/teams/{team_id}")
        self.assertEqual(status_after_delete, 404)


if __name__ == "__main__":
    unittest.main()
