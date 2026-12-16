import { expect, test } from "@playwright/test";
import { installMockRovonApi } from "./helpers/mockRovonApi";

test("hides layout controls when dataset has only 1 camera", async ({ page }) => {
  await installMockRovonApi(page, { initialUser: "alice01" });

  await page.goto("/datasets/ds-so101");
  await expect(page.locator('[data-camera-key="observation.images.top"]')).toBeVisible();

  await expect(
    page.getByRole("button", { name: /^(レイアウトをリセット|Reset layout)$/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /^(このカメラをメイン表示（他はワイプ化）|Set as main camera \(others become PiP\))$/,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /^(このカメラのみ最大化|Maximize this camera only)$/,
    }),
  ).toHaveCount(0);
});

test("supports split divider drag with persistence, reset, Focus PiP swap, and solo Esc exit", async ({
  page,
}) => {
  const state = await installMockRovonApi(page, { initialUser: "alice01" });

  // Add a second camera ("wrist") to ds-so101 in the mock state.
  const ds = state.datasets.find((d) => d.id === "ds-so101");
  if (!ds) throw new Error("Expected ds-so101 in mock datasets");
  ds.cameras.push({
    key: "observation.images.wrist",
    label: "wrist",
    width: 640,
    height: 480,
    fps: 30,
    codec: "h264",
    pix_fmt: "yuv420p",
    is_depth_map: false,
  });
  const epState = state.episodeStateByDataset.get("ds-so101");
  if (epState) {
    for (const ep of epState.episodes) {
      ep.cameras.push({
        camera_key: "observation.images.wrist",
        label: "wrist",
        chunk_index: 0,
        file_index: 0,
        relative_path: "videos/observation.images.wrist/chunk-000/file-000.mp4",
        from_timestamp: 0,
        to_timestamp: 3.0,
        width: 640,
        height: 480,
        fps: 30,
        codec: "h264",
        stream_url: "/api/datasets/ds-so101/videos/observation.images.wrist/0/0",
      });
      ep.clips[0]?.cameras.push({
        camera_key: "observation.images.wrist",
        label: "wrist",
        chunk_index: 0,
        file_index: 0,
        relative_path: "videos/observation.images.wrist/chunk-000/file-000.mp4",
        from_timestamp: 0,
        to_timestamp: 3.0,
        source_from_timestamp: 0,
        source_to_timestamp: 3.0,
        width: 640,
        height: 480,
        fps: 30,
        codec: "h264",
        stream_url: "/api/datasets/ds-so101/videos/observation.images.wrist/0/0",
      });
    }
  }

  await page.goto("/datasets/ds-so101");

  const topTile = page.locator('[data-camera-key="observation.images.top"]');
  const wristTile = page.locator('[data-camera-key="observation.images.wrist"]');
  await expect(topTile).toBeVisible();
  await expect(wristTile).toBeVisible();
  await expect(topTile).toHaveAttribute("data-camera-role", "split");
  await expect(wristTile).toHaveAttribute("data-camera-role", "split");

  const initialTopBox = await topTile.boundingBox();
  const divider = page.locator("[data-split-divider]").first();
  const dividerBox = await divider.boundingBox();
  if (!initialTopBox || !dividerBox) {
    throw new Error("Expected split tile and divider bounds");
  }

  // 1) Drag split divider right by 140px -> top tile widens, reset becomes enabled.
  const startX = dividerBox.x + dividerBox.width / 2;
  const startY = dividerBox.y + dividerBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 140, startY, { steps: 5 });
  await page.mouse.up();

  const widenedTopBox = await topTile.boundingBox();
  expect(widenedTopBox).not.toBeNull();
  expect((widenedTopBox?.width ?? 0) - initialTopBox.width).toBeGreaterThan(80);

  // 2) Reload preserves the custom split ratio in localStorage.
  await page.reload();
  await expect(topTile).toBeVisible();
  const reloadedTopBox = await topTile.boundingBox();
  expect(Math.abs((reloadedTopBox?.width ?? 0) - (widenedTopBox?.width ?? 0))).toBeLessThan(10);

  // 3) Reset layout restores initial split ratio.
  const resetBtn = page.getByRole("button", { name: /^(レイアウトをリセット|Reset layout)$/ });
  await expect(resetBtn).toBeEnabled();
  await resetBtn.click();
  const resetTopBox = await topTile.boundingBox();
  expect(Math.abs((resetTopBox?.width ?? 0) - initialTopBox.width)).toBeLessThan(10);

  // 4) Click Focus button on top -> top becomes main, wrist becomes PiP.
  await topTile
    .getByRole("button", {
      name: /^(このカメラをメイン表示（他はワイプ化）|Set as main camera \(others become PiP\))$/,
    })
    .click();
  await expect(topTile).toHaveAttribute("data-camera-role", "main");
  await expect(wristTile).toHaveAttribute("data-camera-role", "pip");
  const getTileZIndex = (tile: typeof topTile) =>
    tile.evaluate((element) => {
      const wrapper = element.parentElement;
      return wrapper ? window.getComputedStyle(wrapper).zIndex : "";
    });
  expect(await getTileZIndex(topTile)).toBe("1");
  expect(await getTileZIndex(wristTile)).toBe("20");
  await wristTile.click();
  expect(await getTileZIndex(wristTile)).toBe("21");
  expect(await getTileZIndex(topTile)).toBe("1");

  // 5) Double-click wrist PiP -> swaps wrist to main and top to PiP.
  await wristTile.dblclick();
  await expect(wristTile).toHaveAttribute("data-camera-role", "main");
  await expect(topTile).toHaveAttribute("data-camera-role", "pip");

  // 6) Click Solo button on wrist -> wrist becomes solo, top is hidden; Esc restores Focus.
  await wristTile
    .getByRole("button", {
      name: /^(このカメラのみ最大化|Maximize this camera only)$/,
    })
    .click();
  await expect(wristTile).toHaveAttribute("data-camera-role", "solo");
  await expect(topTile).toBeHidden();

  await page.keyboard.press("Escape");
  await expect(wristTile).toHaveAttribute("data-camera-role", "main");
  await expect(topTile).toHaveAttribute("data-camera-role", "pip");
  await expect(topTile).toBeVisible();

  // 7) Drag PiP to a new free/snapped position and verify persistence across reload.
  const pipBeforeDrag = await topTile.boundingBox();
  if (!pipBeforeDrag) {
    throw new Error("Expected PiP bounding box");
  }
  const pipCenterX = pipBeforeDrag.x + pipBeforeDrag.width / 2;
  const pipCenterY = pipBeforeDrag.y + pipBeforeDrag.height / 2;
  await page.mouse.move(pipCenterX, pipCenterY);
  await page.mouse.down();
  await page.mouse.move(pipCenterX - 180, pipCenterY - 80, { steps: 6 });
  await page.mouse.up();

  const pipAfterDrag = await topTile.boundingBox();
  expect(pipAfterDrag).not.toBeNull();
  expect(Math.abs((pipAfterDrag?.x ?? 0) - pipBeforeDrag.x)).toBeGreaterThan(80);

  await page.reload();
  await expect(topTile).toHaveAttribute("data-camera-role", "pip");
  const pipAfterReload = await topTile.boundingBox();
  expect(Math.abs((pipAfterReload?.x ?? 0) - (pipAfterDrag?.x ?? 0))).toBeLessThan(10);
  expect(Math.abs((pipAfterReload?.y ?? 0) - (pipAfterDrag?.y ?? 0))).toBeLessThan(10);

  // 8) Horizontal siblings expose Swap at the sides, and Ctrl+Z / Ctrl+Y undoes/redoes it.
  await resetBtn.click();
  await expect(topTile).toHaveAttribute("data-camera-role", "split");
  await expect(wristTile).toHaveAttribute("data-camera-role", "split");

  const splitTopBox = await topTile.boundingBox();
  const splitWristBox = await wristTile.boundingBox();
  if (!splitTopBox || !splitWristBox) {
    throw new Error("Expected split tile bounding boxes");
  }
  const dragStartX = splitTopBox.x + splitTopBox.width / 2;
  const dragStartY = splitTopBox.y + splitTopBox.height * 0.5;
  const dropTargetX = splitWristBox.x + splitWristBox.width * 0.8;
  const dropTargetY = splitWristBox.y + splitWristBox.height * 0.5;
  const dropOverlay = page.locator("[data-drop-zone-overlay]");
  await page.mouse.move(dragStartX, dragStartY);
  await page.mouse.down();

  // Top/Bottom remain available; horizontal siblings do not expose Left/Right.
  await page.mouse.move(
    splitWristBox.x + splitWristBox.width * 0.05,
    splitWristBox.y + splitWristBox.height * 0.05,
    { steps: 4 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "top");
  await expect
    .poll(async () => {
      const box = await dropOverlay.boundingBox();
      return Math.abs((box?.width ?? 0) - splitWristBox.width);
    })
    .toBeLessThan(2);

  await page.mouse.move(
    splitWristBox.x + splitWristBox.width * 0.95,
    splitWristBox.y + splitWristBox.height * 0.95,
    { steps: 4 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "bottom");

  await page.mouse.move(
    splitWristBox.x + splitWristBox.width * 0.05,
    splitWristBox.y + splitWristBox.height * 0.5,
    { steps: 4 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "center");
  const swapClipPath = await dropOverlay.evaluate((element) => getComputedStyle(element).clipPath);
  expect(swapClipPath).toContain("polygon");

  await page.mouse.move(
    splitWristBox.x + splitWristBox.width * 0.95,
    splitWristBox.y + splitWristBox.height * 0.5,
    { steps: 4 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "center");

  await page.mouse.move(dropTargetX, dropTargetY, { steps: 6 });
  await page.mouse.up();

  const swappedTopBox = await topTile.boundingBox();
  const swappedWristBox = await wristTile.boundingBox();
  expect(swappedTopBox).not.toBeNull();
  expect(swappedWristBox).not.toBeNull();
  expect(swappedWristBox?.x ?? 0).toBeLessThan(swappedTopBox?.x ?? 0);
  expect(Math.abs((swappedWristBox?.y ?? 0) - (swappedTopBox?.y ?? 0))).toBeLessThan(10);

  // 9) Ctrl+Z undoes swap while video workspace is focused; Ctrl+Y redoes swap.
  await page.keyboard.press("Control+z");
  const undoneTopBox = await topTile.boundingBox();
  const undoneWristBox = await wristTile.boundingBox();
  expect(undoneTopBox?.x ?? 0).toBeLessThan(undoneWristBox?.x ?? 0);

  await page.keyboard.press("Control+y");
  const redoneTopBox = await topTile.boundingBox();
  const redoneWristBox = await wristTile.boundingBox();
  expect(redoneWristBox?.x ?? 0).toBeLessThan(redoneTopBox?.x ?? 0);

  // Drag the lower wrist tile to the bottom of top, then to either side to restore a row.
  await resetBtn.click();
  const startingTopBox = await topTile.boundingBox();
  const startingWristBox = await wristTile.boundingBox();
  if (!startingTopBox || !startingWristBox) {
    throw new Error("Expected reset split tile bounds");
  }
  await page.mouse.move(
    startingWristBox.x + startingWristBox.width * 0.5,
    startingWristBox.y + startingWristBox.height * 0.5,
  );
  await page.mouse.down();
  await page.mouse.move(
    startingTopBox.x + startingTopBox.width * 0.5,
    startingTopBox.y + startingTopBox.height * 0.95,
    { steps: 6 },
  );
  await page.mouse.up();
  const stackedTopBox = await topTile.boundingBox();
  const stackedWristBox = await wristTile.boundingBox();
  if (!stackedTopBox || !stackedWristBox) {
    throw new Error("Expected stacked tile bounds");
  }
  expect(stackedWristBox.y).toBeGreaterThan(stackedTopBox.y);

  await page.mouse.move(
    stackedWristBox.x + stackedWristBox.width * 0.5,
    stackedWristBox.y + stackedWristBox.height * 0.5,
  );
  await page.mouse.down();
  await page.mouse.move(
    stackedTopBox.x + stackedTopBox.width * 0.5,
    stackedTopBox.y + stackedTopBox.height * 0.05,
    { steps: 4 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "center");
  await page.mouse.move(
    stackedTopBox.x + stackedTopBox.width * 0.24,
    stackedTopBox.y + stackedTopBox.height * 0.05,
    { steps: 6 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "left");
  await expect
    .poll(async () => {
      const box = await dropOverlay.boundingBox();
      return Math.abs((box?.width ?? 0) - stackedTopBox.width * 0.26);
    })
    .toBeLessThan(2);
  await expect
    .poll(async () => {
      const box = await dropOverlay.boundingBox();
      return Math.abs((box?.height ?? 0) - stackedTopBox.height);
    })
    .toBeLessThan(2);
  await page.mouse.up();
  const restoredTopBox = await topTile.boundingBox();
  const restoredWristBox = await wristTile.boundingBox();
  if (!restoredTopBox || !restoredWristBox) {
    throw new Error("Expected restored side-by-side tile bounds");
  }
  expect(restoredWristBox.x).toBeLessThan(restoredTopBox.x);

  await page.mouse.move(
    restoredWristBox.x + restoredWristBox.width * 0.5,
    restoredWristBox.y + restoredWristBox.height * 0.5,
  );
  await page.mouse.down();
  await page.mouse.move(
    restoredTopBox.x + restoredTopBox.width * 0.5,
    restoredTopBox.y + restoredTopBox.height * 0.95,
    { steps: 6 },
  );
  await page.mouse.up();
  const stackedAgainTopBox = await topTile.boundingBox();
  const stackedAgainWristBox = await wristTile.boundingBox();
  if (!stackedAgainTopBox || !stackedAgainWristBox) {
    throw new Error("Expected second stacked tile bounds");
  }

  await page.mouse.move(
    stackedAgainWristBox.x + stackedAgainWristBox.width * 0.5,
    stackedAgainWristBox.y + stackedAgainWristBox.height * 0.5,
  );
  await page.mouse.down();
  await page.mouse.move(
    stackedAgainTopBox.x + stackedAgainTopBox.width * 0.76,
    stackedAgainTopBox.y + stackedAgainTopBox.height * 0.95,
    { steps: 6 },
  );
  await expect(dropOverlay).toHaveAttribute("data-drop-zone-overlay", "right");
  await page.mouse.up();
  const restoredRightTopBox = await topTile.boundingBox();
  const restoredRightWristBox = await wristTile.boundingBox();
  if (!restoredRightTopBox || !restoredRightWristBox) {
    throw new Error("Expected right restored side-by-side tile bounds");
  }
  expect(restoredRightWristBox.x).toBeGreaterThan(restoredRightTopBox.x);
});

test("raises the last clicked PiP above other PiPs without covering the main camera", async ({
  page,
}) => {
  const state = await installMockRovonApi(page, { initialUser: "alice01" });
  const dataset = state.datasets.find((item) => item.id === "ds-so101");
  const episodeState = state.episodeStateByDataset.get("ds-so101");
  if (!dataset || !episodeState) {
    throw new Error("Expected ds-so101 mock state");
  }

  for (const camera of [
    { key: "observation.images.pip_a", label: "pip_a" },
    { key: "observation.images.pip_b", label: "pip_b" },
  ]) {
    dataset.cameras.push({
      key: camera.key,
      label: camera.label,
      width: 640,
      height: 480,
      fps: 30,
      codec: "h264",
      pix_fmt: "yuv420p",
      is_depth_map: false,
    });

    for (const episode of episodeState.episodes) {
      const streamUrl = `/api/datasets/ds-so101/videos/${camera.key}/0/0`;
      const relativePath = `videos/${camera.key}/chunk-000/file-000.mp4`;
      episode.cameras.push({
        camera_key: camera.key,
        label: camera.label,
        chunk_index: 0,
        file_index: 0,
        relative_path: relativePath,
        from_timestamp: 0,
        to_timestamp: 3,
        width: 640,
        height: 480,
        fps: 30,
        codec: "h264",
        stream_url: streamUrl,
      });
      episode.clips[0]?.cameras.push({
        camera_key: camera.key,
        label: camera.label,
        chunk_index: 0,
        file_index: 0,
        relative_path: relativePath,
        from_timestamp: 0,
        to_timestamp: 3,
        source_from_timestamp: 0,
        source_to_timestamp: 3,
        width: 640,
        height: 480,
        fps: 30,
        codec: "h264",
        stream_url: streamUrl,
      });
    }
  }

  await page.goto("/datasets/ds-so101");
  const mainTile = page
    .locator('[data-camera-key="observation.images.top"]:visible')
    .first();
  const firstPip = page
    .locator('[data-camera-key="observation.images.pip_a"]:visible')
    .first();
  const secondPip = page
    .locator('[data-camera-key="observation.images.pip_b"]:visible')
    .first();
  await mainTile
    .getByRole("button", {
      name: /^(このカメラをメイン表示（他はワイプ化）|Set as main camera \(others become PiP\))$/,
    })
    .click();
  await expect(mainTile).toHaveAttribute("data-camera-role", "main");
  await expect(firstPip).toHaveAttribute("data-camera-role", "pip");
  await expect(secondPip).toHaveAttribute("data-camera-role", "pip");

  const getTileZIndex = (tile: typeof mainTile) =>
    tile.evaluate((element) => {
      const wrapper = element.parentElement;
      return wrapper ? window.getComputedStyle(wrapper).zIndex : "";
    });
  expect(await getTileZIndex(mainTile)).toBe("1");
  expect(await getTileZIndex(firstPip)).toBe("20");
  expect(await getTileZIndex(secondPip)).toBe("20");

  await firstPip.click();
  expect(await getTileZIndex(firstPip)).toBe("21");
  expect(await getTileZIndex(secondPip)).toBe("20");
  expect(await getTileZIndex(mainTile)).toBe("1");

  await secondPip.click();
  expect(await getTileZIndex(firstPip)).toBe("20");
  expect(await getTileZIndex(secondPip)).toBe("21");
  expect(await getTileZIndex(mainTile)).toBe("1");
});
