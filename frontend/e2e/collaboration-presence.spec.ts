import { expect, test } from "@playwright/test";
import { installMockRovonApi, MOCK_USERS } from "./helpers/mockRovonApi";
import type { PresenceParticipant } from "../src/types/rovon";

function makeRemoteParticipant(
  overrides: Partial<PresenceParticipant> = {},
): PresenceParticipant {
  return {
    actor_id: "user-bob:remote-tab",
    user_id: MOCK_USERS.bob01.id,
    username: MOCK_USERS.bob01.username,
    display_name: MOCK_USERS.bob01.display_name,
    avatar_url: null,
    dataset_id: "ds-shared",
    episode_id: "ds-shared-ep-0",
    episode_index: 0,
    can_edit: true,
    mode: "editing",
    has_lock: false,
    acquired_at: "2026-12-14T12:00:00Z",
    last_heartbeat_at: "2026-12-14T12:00:00Z",
    expires_at: "2026-12-14T12:01:00Z",
    ...overrides,
  };
}

test.describe("Collaboration soft presence and conflict resolution", () => {
  test("shows dataset active avatars, Studio soft presence, and Updated by without Auto-Lock", async ({
    page,
  }) => {
    await installMockRovonApi(page, {
      initialPresence: [
        makeRemoteParticipant({
          dataset_id: "ds-shared",
          episode_id: "ds-shared-ep-1",
          episode_index: 1,
          can_edit: false,
          mode: "viewing",
        }),
      ],
    });

    // Shared team General tab no longer exposes legacy Auto-Lock setting.
    await page.goto("/teams/team-shared-lab");
    await page.getByRole("tab", { name: "General" }).click();
    await expect(page.getByText("エピソード自動ロック")).toHaveCount(0);

    // Datasets list for shared team shows active collaborator avatar.
    await page.goto("/datasets");
    await page.getByLabel("Team selector").selectOption("team-shared-lab");
    const sharedDatasetRow = page.locator("tbody tr", { hasText: "shared_lab_eval" });
    await expect(sharedDatasetRow).toBeVisible();
    await expect(sharedDatasetRow.getByText("BO")).toBeVisible();

    await page.goto("/datasets/ds-shared");

    // Header collaborators popover opens, shows Soft Presence badge and Bob, and jumps to episode #01 on click.
    const collabTrigger = page.getByRole("button", { name: "アクティブなメンバー" });
    await expect(collabTrigger).toBeVisible();
    await collabTrigger.click();
    await expect(page.getByText("ソフトプレゼンス")).toBeVisible();
    await expect(page.getByText("Bob Viewer")).toBeVisible();
    await expect(page.getByText("@bob01")).toBeVisible();
    await page.getByRole("button", { name: "#01", exact: true }).click();
    await expect(page.getByText("Episode #1")).toBeVisible();

    // Edit task and verify Updated by displays in Inspector Overview.
    await page.getByRole("button", { name: "Toggle right panel" }).click();
    await page.getByRole("tab", { name: "Edit" }).click();
    const taskInput = page.getByPlaceholder("Enter task instruction...");
    await taskInput.fill("Updated shared task text");
    await page.getByRole("button", { name: "Save Task" }).click();
    await page.getByRole("tab", { name: "Overview" }).click();
    await expect(page.getByText("最終更新者")).toBeVisible();
    await expect(page.getByText("Alice Owner").first()).toBeVisible();
  });

  test("shows responsive participant avatars and opens the full roster from overflow", async ({
    page,
  }) => {
    await installMockRovonApi(page, {
      initialPresence: [
        makeRemoteParticipant(),
        makeRemoteParticipant({
          actor_id: "user-bob:second-tab",
          episode_id: "ds-shared-ep-1",
          episode_index: 1,
        }),
        makeRemoteParticipant({
          actor_id: "user-carol:remote-tab",
          user_id: "user-carol",
          username: "carol02",
          display_name: "Carol Editor",
          episode_id: "ds-shared-ep-1",
          episode_index: 1,
        }),
        makeRemoteParticipant({
          actor_id: "user-dave:remote-tab",
          user_id: "user-dave",
          username: "dave03",
          display_name: "Dave Editor",
          episode_id: "ds-shared-ep-2",
          episode_index: 2,
        }),
        makeRemoteParticipant({
          actor_id: "user-ellen:remote-tab",
          user_id: "user-ellen",
          username: "ellen04",
          display_name: "Ellen Editor",
          episode_id: "ds-shared-ep-3",
          episode_index: 3,
        }),
        makeRemoteParticipant({
          actor_id: `${MOCK_USERS.alice01.id}:second-tab`,
          user_id: MOCK_USERS.alice01.id,
          username: MOCK_USERS.alice01.username,
          display_name: MOCK_USERS.alice01.display_name,
          episode_id: "ds-shared-ep-1",
          episode_index: 1,
        }),
      ],
    });

    await page.goto("/datasets/ds-shared");

    const collabTrigger = page.getByRole("button", { name: "アクティブなメンバー" });
    const bobAvatar = collabTrigger.locator('[title="Bob Viewer"]');
    const carolAvatar = collabTrigger.locator('[title="Carol Editor"]');
    const daveAvatar = collabTrigger.locator('[title="Dave Editor"]');
    const overflowIcon = collabTrigger.locator("svg.lucide-ellipsis:visible");

    await expect(bobAvatar).toBeVisible();
    await expect(bobAvatar).toHaveCount(1);
    await expect(collabTrigger.locator('[title="Alice Owner"]')).toHaveCount(0);
    await expect(collabTrigger).not.toContainText(/\d+\s*(名が参加中|active)/i);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(carolAvatar).toBeHidden();
    await expect(overflowIcon).toHaveCount(1);

    await page.setViewportSize({ width: 700, height: 900 });
    await expect(carolAvatar).toBeVisible();
    await expect(daveAvatar).toBeHidden();
    await expect(overflowIcon).toHaveCount(1);

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(daveAvatar).toBeVisible();
    await expect(overflowIcon).toHaveCount(1);

    await collabTrigger.click();
    await expect(page.getByText("Bob Viewer").first()).toBeVisible();
    await expect(page.getByText("Bob Viewer")).toHaveCount(2);
    await expect(page.getByText("Carol Editor")).toBeVisible();
    await expect(page.getByText("Dave Editor")).toBeVisible();
    await expect(page.getByText("Ellen Editor")).toBeVisible();
  });

  test("opens 409 diff modal for field conflict (with Overwrite) and disables Overwrite on deleted conflict", async ({
    page,
  }) => {
    // Part A: same-field 409 allows Overwrite with mine.
    await installMockRovonApi(page, {
      simulateTaskConflictOnFirstSave: {
        episodeId: "ds-shared-ep-0",
        serverTask: "Remote server task",
        reason: "field_conflict",
        updatedByUser: {
          user_id: MOCK_USERS.bob01.id,
          username: MOCK_USERS.bob01.username,
          display_name: MOCK_USERS.bob01.display_name,
          avatar_url: null,
        },
      },
    });

    await page.goto("/datasets/ds-shared");
    await page.getByRole("button", { name: "Toggle right panel" }).click();
    await page.getByRole("tab", { name: "Edit" }).click();
    const taskInput = page.getByPlaceholder("Enter task instruction...");
    await taskInput.fill("My local conflicting task");
    await page.getByRole("button", { name: "Save Task" }).click();

    const conflictDialog = page.getByRole("alertdialog");
    await expect(conflictDialog).toBeVisible();
    await expect(conflictDialog.getByText("編集の競合を検知しました")).toBeVisible();
    await expect(conflictDialog.getByText("My local conflicting task")).toBeVisible();
    await expect(conflictDialog.getByText("Remote server task")).toBeVisible();

    await conflictDialog.getByRole("button", { name: "自分の変更で上書き" }).click();
    await expect(conflictDialog).toHaveCount(0);
    await expect(taskInput).toHaveValue("My local conflicting task");

    // Part B: deleted 409 disables Overwrite and explains why.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await installMockRovonApi(page, {
      simulateTaskConflictOnFirstSave: {
        episodeId: "ds-shared-ep-0",
        serverTask: "Pick and place",
        reason: "deleted",
        serverDeleted: true,
        updatedByUser: {
          user_id: MOCK_USERS.bob01.id,
          username: MOCK_USERS.bob01.username,
          display_name: MOCK_USERS.bob01.display_name,
          avatar_url: null,
        },
      },
    });

    await page.goto("/datasets/ds-shared");
    await page.getByRole("button", { name: "Toggle right panel" }).click();
    await page.getByRole("tab", { name: "Edit" }).click();
    await page.getByPlaceholder("Enter task instruction...").fill("Edit on deleted episode");
    await page.getByRole("button", { name: "Save Task" }).click();

    const deletedDialog = page.getByRole("alertdialog");
    await expect(deletedDialog).toBeVisible();
    await expect(
      deletedDialog.getByText(/他メンバーによって削除または復元されたため保存できません/),
    ).toBeVisible();
    await expect(deletedDialog.getByRole("button", { name: "自分の変更で上書き" })).toHaveCount(0);
    await deletedDialog.getByRole("button", { name: "最新状態を採用" }).click();
    await expect(deletedDialog).toHaveCount(0);
  });
});
