import { expect, test } from "@playwright/test";
import { installMockRovonApi } from "./helpers/mockRovonApi";

test("mounts 4x hover preview video only while hovering an episode row", async ({ page }) => {
  await installMockRovonApi(page, { initialUser: "alice01" });

  await page.goto("/datasets/ds-so101");
  await expect(page.getByText("Pick up the red cube").first()).toBeVisible();

  const sidebar = page.locator("aside").first();
  await expect(sidebar.locator("video")).toHaveCount(0);

  const episodeZeroRow = sidebar
    .locator("button")
    .filter({ hasText: "#00" })
    .first()
    .locator("xpath=..");

  await episodeZeroRow.hover();

  const previewVideo = episodeZeroRow.locator("video");
  await expect(previewVideo).toHaveCount(1);
  await expect(previewVideo).toHaveAttribute("src", /\/api\/datasets\/ds-so101\/videos\//);
  const playbackRate = await previewVideo.evaluate((el) => (el as HTMLVideoElement).playbackRate);
  expect(playbackRate).toBe(4);

  // Move pointer away from the episode row and verify the preview video unmounts.
  await page.getByPlaceholder("Search episodes or tasks...").hover();
  await expect(sidebar.locator("video")).toHaveCount(0);
});
