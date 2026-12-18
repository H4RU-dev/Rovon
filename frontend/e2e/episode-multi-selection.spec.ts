import { expect, test } from "@playwright/test";
import { installMockRovonApi } from "./helpers/mockRovonApi";

test("supports Explorer-like Shift+Arrow, Ctrl+Arrow/Space, and Ctrl+Click episode selection", async ({
  page,
}) => {
  const state = await installMockRovonApi(page, { initialUser: "alice01" });
  const epState = state.episodeStateByDataset.get("ds-so101");
  const baseEpisode = epState?.episodes[0];
  if (!epState || !baseEpisode) {
    throw new Error("Expected ds-so101 base episode in mock state");
  }
  epState.episodes.push(
    {
      ...baseEpisode,
      id: "ds-so101-ep-1",
      sort_key: "000002",
      display_order: 1,
      episode_index: 1,
      tasks: ["Place the red cube"],
      task_summary: "Place the red cube",
    },
    {
      ...baseEpisode,
      id: "ds-so101-ep-2",
      sort_key: "000003",
      display_order: 2,
      episode_index: 2,
      tasks: ["Return to home pose"],
      task_summary: "Return to home pose",
    },
  );

  await page.goto("/datasets/ds-so101");
  await expect(page.getByText("Pick up the red cube").first()).toBeVisible();

  const sidebar = page.locator("aside").first();
  const cb0 = sidebar.getByRole("checkbox", { name: "Select episode 0 for merge" });
  const cb1 = sidebar.getByRole("checkbox", { name: "Select episode 1 for merge" });
  const cb2 = sidebar.getByRole("checkbox", { name: "Select episode 2 for merge" });

  await expect(cb0).not.toBeChecked();
  await expect(cb1).not.toBeChecked();

  // Shift+ArrowDown selects range from #00 to #01.
  await page.keyboard.press("Shift+ArrowDown");
  await expect(cb0).toBeChecked();
  await expect(cb1).toBeChecked();
  await expect(cb2).not.toBeChecked();

  // Unmodified ArrowDown clears multi-selection and moves to #02.
  await page.keyboard.press("ArrowDown");
  await expect(cb0).not.toBeChecked();
  await expect(cb1).not.toBeChecked();
  await expect(cb2).not.toBeChecked();

  // Ctrl+Space selects focused #02, then Ctrl+ArrowUp x2 + Ctrl+Space selects #00 (non-contiguous).
  await page.keyboard.press("Control+Space");
  await expect(cb2).toBeChecked();
  await page.keyboard.press("Control+ArrowUp");
  await page.keyboard.press("Control+ArrowUp");
  await page.keyboard.press("Control+Space");
  await expect(cb0).toBeChecked();
  await expect(cb1).not.toBeChecked();
  await expect(cb2).toBeChecked();

  // Clicking #01 without modifiers clears multi-selection, and Ctrl+Click #02 selects #01 + #02.
  await sidebar.locator("button").filter({ hasText: "#01" }).first().click();
  await expect(cb0).not.toBeChecked();
  await expect(cb2).not.toBeChecked();

  await sidebar
    .locator("button")
    .filter({ hasText: "#02" })
    .first()
    .click({ modifiers: ["Control"] });
  await expect(cb1).toBeChecked();
  await expect(cb2).toBeChecked();
});
