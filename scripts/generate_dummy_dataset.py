#!/usr/bin/env python3
"""Generate original LeRobot v3.0 demo dataset directories for Rovon.

Creates two synthetic, state-driven multi-camera robotics datasets under
``./data/datasets/`` (or ``--output-dir``):

1. ``rovon_arm_demo/``: 6-DOF stationary benchtop arm, 2 cameras (top, side), 5 episodes.
2. ``rovon_mobile_demo/``: 9-DOF wheeled mobile manipulator, 3 cameras (overhead, front, wrist), 5 episodes.

Every frame is rendered from the exact ``observation.state`` / ``action``
trajectory stored in Parquet so the animated robot, gripper jaws, mobile base,
and objects stay strictly synchronized with Rovon's waveform plots.

No ``lerobot`` or ``torch`` dependencies are used (reference-separated design).
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from typing import Any

import av
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
from PIL import Image, ImageDraw, ImageFont

CODEBASE_VERSION = "v3.0"
DEFAULT_FPS = 30
DEFAULT_GOP_SIZE = 15
VIDEO_WIDTH = 640
VIDEO_HEIGHT = 480
VIDEO_CHANNELS = 3
DEFAULT_CHUNK_SIZE = 1000
DATA_FILE_SIZE_IN_MB = 100
VIDEO_FILE_SIZE_IN_MB = 200
CHUNK_FILE_PATTERN = "chunk-{chunk_index:03d}/file-{file_index:03d}"
DEFAULT_DATA_PATH = f"data/{CHUNK_FILE_PATTERN}.parquet"
DEFAULT_VIDEO_PATH = f"videos/{{video_key}}/{CHUNK_FILE_PATTERN}.mp4"
DEFAULT_EPISODES_PATH = f"meta/episodes/{CHUNK_FILE_PATTERN}.parquet"
DEFAULT_TASKS_PATH = "meta/tasks.parquet"

RGBColor = tuple[int, int, int]

# Clean light-neutral engineering illustration palette
PALETTE_BG: RGBColor = (241, 245, 249)
PALETTE_SURFACE: RGBColor = (226, 232, 240)
PALETTE_GRID: RGBColor = (212, 220, 231)
PALETTE_BORDER: RGBColor = (148, 163, 184)
PALETTE_INK: RGBColor = (15, 23, 42)
PALETTE_MUTED: RGBColor = (71, 85, 105)
PALETTE_ROBOT: RGBColor = (30, 41, 59)
PALETTE_ROBOT_ALT: RGBColor = (51, 65, 85)
PALETTE_JOINT: RGBColor = (248, 250, 252)
PALETTE_ACCENT: RGBColor = (14, 116, 144)
PALETTE_SHADOW: RGBColor = (198, 207, 219)
PALETTE_HUD_BG: RGBColor = (15, 23, 42)
PALETTE_HUD_TEXT: RGBColor = (248, 250, 252)
PALETTE_HUD_SUB: RGBColor = (186, 230, 253)

PHASE_LABELS = ("APPROACH", "GRASP", "LIFT", "MOVE", "RELEASE", "RETURN")
PHASE_BOUNDS = (0.0, 0.22, 0.34, 0.48, 0.72, 0.84, 1.0)


@dataclass(frozen=True)
class CameraSpec:
    """Camera stream key, display label, and renderer view mode."""

    key: str
    label: str
    view: str


@dataclass(frozen=True)
class ArmEpisodeSpec:
    """Original benchtop arm manipulation task specification."""

    length: int
    task: str
    object_color: RGBColor
    object_name: str
    pick_xy: tuple[float, float]
    place_xy: tuple[float, float]
    lift_height: float
    divider_x: float | None = None


@dataclass(frozen=True)
class MobileEpisodeSpec:
    """Original mobile manipulator navigation + manipulation task specification."""

    length: int
    task: str
    object_color: RGBColor
    object_name: str
    start_pose: tuple[float, float, float]
    pick_xy: tuple[float, float]
    place_xy: tuple[float, float]
    obstacles: tuple[tuple[float, float, float], ...] = ()


@dataclass(frozen=True)
class DatasetSpec:
    """Complete specification for one original Rovon demo dataset."""

    dataset_id: str
    robot_type: str
    fps: int
    axis_names: tuple[str, ...]
    cameras: tuple[CameraSpec, ...]
    episodes: tuple[ArmEpisodeSpec | MobileEpisodeSpec, ...]


@dataclass(frozen=True)
class EpisodeTrajectory:
    """Single source of truth for Parquet vectors and rendered MP4 frames."""

    spec: ArmEpisodeSpec | MobileEpisodeSpec
    state: np.ndarray
    action: np.ndarray
    phases: list[str]
    obj_xyz: np.ndarray
    attached: np.ndarray
    base_pose: np.ndarray | None = None


ARM_AXIS_NAMES: tuple[str, ...] = (
    "base_yaw.deg",
    "shoulder.deg",
    "elbow.deg",
    "wrist_pitch.deg",
    "wrist_roll.deg",
    "gripper.open",
)

MOBILE_AXIS_NAMES: tuple[str, ...] = (
    "arm_yaw.deg",
    "arm_shoulder.deg",
    "arm_elbow.deg",
    "arm_wrist.deg",
    "arm_roll.deg",
    "gripper.open",
    "base_vx.mps",
    "base_vy.mps",
    "base_wz.radps",
)

DATASET_SPECS: tuple[DatasetSpec, ...] = (
    DatasetSpec(
        dataset_id="rovon_arm_demo",
        robot_type="rovon_arm_6dof",
        fps=DEFAULT_FPS,
        axis_names=ARM_AXIS_NAMES,
        cameras=(
            CameraSpec(key="observation.images.top", label="TOP VIEW", view="arm_top"),
            CameraSpec(key="observation.images.side", label="SIDE VIEW", view="arm_side"),
        ),
        episodes=(
            ArmEpisodeSpec(
                length=90,
                task="Transfer the amber part from Zone A to Tray B",
                object_color=(217, 119, 6),
                object_name="amber_part",
                pick_xy=(0.24, 0.56),
                place_xy=(0.76, 0.52),
                lift_height=0.72,
            ),
            ArmEpisodeSpec(
                length=105,
                task="Lift the teal block over the divider to Slot C",
                object_color=(13, 148, 136),
                object_name="teal_block",
                pick_xy=(0.22, 0.44),
                place_xy=(0.78, 0.42),
                lift_height=0.92,
                divider_x=0.50,
            ),
            ArmEpisodeSpec(
                length=96,
                task="Slide the coral canister from the staging pad to the drop zone",
                object_color=(225, 29, 72),
                object_name="coral_can",
                pick_xy=(0.28, 0.68),
                place_xy=(0.72, 0.34),
                lift_height=0.52,
            ),
            ArmEpisodeSpec(
                length=114,
                task="Pick the indigo puck from the left feeder and center it on the scale",
                object_color=(79, 70, 229),
                object_name="indigo_puck",
                pick_xy=(0.18, 0.50),
                place_xy=(0.56, 0.48),
                lift_height=0.80,
            ),
            ArmEpisodeSpec(
                length=108,
                task="Place the lime cube onto the inspection stand and release",
                object_color=(101, 163, 13),
                object_name="lime_cube",
                pick_xy=(0.74, 0.64),
                place_xy=(0.30, 0.36),
                lift_height=0.78,
            ),
        ),
    ),
    DatasetSpec(
        dataset_id="rovon_mobile_demo",
        robot_type="rovon_mobile_arm",
        fps=DEFAULT_FPS,
        axis_names=MOBILE_AXIS_NAMES,
        cameras=(
            CameraSpec(key="observation.images.overhead", label="ARENA MAP", view="mobile_overhead"),
            CameraSpec(key="observation.images.front", label="BASE FRONT", view="mobile_front"),
            CameraSpec(key="observation.images.wrist", label="WRIST CAM", view="mobile_wrist"),
        ),
        episodes=(
            MobileEpisodeSpec(
                length=105,
                task="Roll to the supply rack and carry the amber crate to Bay 1",
                object_color=(217, 119, 6),
                object_name="amber_crate",
                start_pose=(0.16, 0.72, -0.35),
                pick_xy=(0.40, 0.30),
                place_xy=(0.82, 0.68),
                obstacles=((0.56, 0.52, 0.07),),
            ),
            MobileEpisodeSpec(
                length=120,
                task="Bypass the center pillar and deliver the teal module to Dock B",
                object_color=(13, 148, 136),
                object_name="teal_module",
                start_pose=(0.14, 0.28, 0.25),
                pick_xy=(0.38, 0.72),
                place_xy=(0.84, 0.28),
                obstacles=((0.54, 0.44, 0.08), (0.68, 0.66, 0.06)),
            ),
            MobileEpisodeSpec(
                length=96,
                task="Fetch the coral tote from the west lane and stage it near North Gate",
                object_color=(225, 29, 72),
                object_name="coral_tote",
                start_pose=(0.24, 0.50, 0.0),
                pick_xy=(0.48, 0.54),
                place_xy=(0.80, 0.26),
                obstacles=((0.60, 0.70, 0.07),),
            ),
            MobileEpisodeSpec(
                length=114,
                task="Route around the floor cone and park the indigo box at Station D",
                object_color=(79, 70, 229),
                object_name="indigo_box",
                start_pose=(0.82, 0.76, math.pi),
                pick_xy=(0.56, 0.30),
                place_xy=(0.18, 0.62),
                obstacles=((0.42, 0.48, 0.07),),
            ),
            MobileEpisodeSpec(
                length=108,
                task="Collect the lime sample kit and return it to the charge bay",
                object_color=(101, 163, 13),
                object_name="lime_kit",
                start_pose=(0.18, 0.80, -0.4),
                pick_xy=(0.76, 0.24),
                place_xy=(0.22, 0.28),
                obstacles=((0.48, 0.56, 0.08),),
            ),
        ),
    ),
)


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
    )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


FONT_HUD = _load_font(13)
FONT_LABEL = _load_font(12)
FONT_BADGE = _load_font(11)


def _smoothstep(u: float) -> float:
    clamped = max(0.0, min(1.0, u))
    return clamped * clamped * (3.0 - 2.0 * clamped)


def _lerp(a: float, b: float, u: float) -> float:
    return a + (b - a) * u


def _phase_at(progress: float) -> tuple[str, int, float]:
    for idx, label in enumerate(PHASE_LABELS):
        lo, hi = PHASE_BOUNDS[idx], PHASE_BOUNDS[idx + 1]
        if progress <= hi or idx == len(PHASE_LABELS) - 1:
            local = (progress - lo) / max(1e-6, hi - lo)
            return label, idx, _smoothstep(local)
    return PHASE_LABELS[-1], len(PHASE_LABELS) - 1, 1.0


def _build_arm_trajectory(ep: ArmEpisodeSpec, fps: int) -> EpisodeTrajectory:
    n = ep.length
    state = np.zeros((n, len(ARM_AXIS_NAMES)), dtype=np.float32)
    obj_xyz = np.zeros((n, 3), dtype=np.float32)
    attached = np.zeros(n, dtype=bool)
    phases: list[str] = []

    home_xy = (0.50, 0.22)
    pick_yaw = math.degrees(math.atan2(ep.pick_xy[0] - 0.50, 0.90 - ep.pick_xy[1]))
    place_yaw = math.degrees(math.atan2(ep.place_xy[0] - 0.50, 0.90 - ep.place_xy[1]))
    home_yaw = 0.0

    for i in range(n):
        p = i / max(1, n - 1)
        label, idx, u = _phase_at(p)
        phases.append(label)

        if idx == 0:  # APPROACH
            ee_x = _lerp(home_xy[0], ep.pick_xy[0], u)
            ee_y = _lerp(home_xy[1], ep.pick_xy[1], u)
            ee_z = _lerp(0.65, 0.14, u)
            yaw = _lerp(home_yaw, pick_yaw, u)
            grip = _lerp(0.95, 0.85, u)
            ox, oy, oz, held = ep.pick_xy[0], ep.pick_xy[1], 0.0, False
        elif idx == 1:  # GRASP
            ee_x, ee_y = ep.pick_xy
            ee_z = _lerp(0.14, 0.04, u)
            yaw = pick_yaw
            grip = _lerp(0.85, 0.18, u)
            held = u > 0.55
            ox, oy, oz = ee_x, ee_y, ee_z if held else 0.0
        elif idx == 2:  # LIFT
            ee_x, ee_y = ep.pick_xy
            ee_z = _lerp(0.04, ep.lift_height, u)
            yaw = pick_yaw
            grip = 0.18
            held = True
            ox, oy, oz = ee_x, ee_y, ee_z
        elif idx == 3:  # MOVE
            ee_x = _lerp(ep.pick_xy[0], ep.place_xy[0], u)
            ee_y = _lerp(ep.pick_xy[1], ep.place_xy[1], u)
            arc = math.sin(math.pi * u) * 0.18
            ee_z = _lerp(ep.lift_height, 0.16, u**1.6) + arc
            yaw = _lerp(pick_yaw, place_yaw, u)
            grip = 0.18
            held = True
            ox, oy, oz = ee_x, ee_y, ee_z
        elif idx == 4:  # RELEASE
            ee_x, ee_y = ep.place_xy
            ee_z = _lerp(0.16, 0.04, u * 0.5)
            yaw = place_yaw
            grip = _lerp(0.18, 0.90, u)
            held = u < 0.45
            ox, oy, oz = ep.place_xy[0], ep.place_xy[1], ee_z if held else 0.0
        else:  # RETURN
            ee_x = _lerp(ep.place_xy[0], home_xy[0], u)
            ee_y = _lerp(ep.place_xy[1], home_xy[1], u)
            ee_z = _lerp(0.10, 0.65, u)
            yaw = _lerp(place_yaw, home_yaw, u)
            grip = _lerp(0.90, 0.95, u)
            ox, oy, oz, held = ep.place_xy[0], ep.place_xy[1], 0.0, False

        # Derive articulated joint angles smoothly from end-effector target
        reach = math.hypot(ee_x - 0.50, 0.90 - ee_y)
        shoulder = -32.0 + reach * 68.0 - ee_z * 28.0
        elbow = 72.0 - reach * 48.0 + ee_z * 18.0
        wrist_pitch = -(shoulder + elbow) * 0.65
        wrist_roll = math.sin(p * math.pi * 2.0) * 14.0

        state[i] = [yaw, shoulder, elbow, wrist_pitch, wrist_roll, grip]
        obj_xyz[i] = [ox, oy, oz]
        attached[i] = held

    action = np.roll(state, -1, axis=0)
    action[-1] = state[-1]
    return EpisodeTrajectory(spec=ep, state=state, action=action, phases=phases, obj_xyz=obj_xyz, attached=attached)


def _build_mobile_trajectory(ep: MobileEpisodeSpec, fps: int) -> EpisodeTrajectory:
    n = ep.length
    state = np.zeros((n, len(MOBILE_AXIS_NAMES)), dtype=np.float32)
    obj_xyz = np.zeros((n, 3), dtype=np.float32)
    attached = np.zeros(n, dtype=bool)
    base_pose = np.zeros((n, 3), dtype=np.float32)
    phases: list[str] = []

    sx, sy, stheta = ep.start_pose
    px, py = ep.pick_xy
    dx, dy = ep.place_xy

    for i in range(n):
        p = i / max(1, n - 1)
        label, idx, u = _phase_at(p)
        phases.append(label)

        if idx == 0:  # APPROACH pick
            bx = _lerp(sx, px, u)
            by = _lerp(sy, py, u)
            heading = math.atan2(py - sy, px - sx)
            btheta = _lerp(stheta, heading, u)
            arm_z = _lerp(0.60, 0.16, u)
            grip = 0.90
            ox, oy, oz, held = px, py, 0.0, False
        elif idx == 1:  # GRASP
            bx, by = px, py
            btheta = math.atan2(py - sy, px - sx)
            arm_z = _lerp(0.16, 0.04, u)
            grip = _lerp(0.90, 0.18, u)
            held = u > 0.5
            ox, oy, oz = px, py, arm_z if held else 0.0
        elif idx == 2:  # LIFT
            bx, by = px, py
            btheta = math.atan2(dy - py, dx - px)
            arm_z = _lerp(0.04, 0.55, u)
            grip = 0.18
            held = True
            ox, oy, oz = px, py, arm_z
        elif idx == 3:  # MOVE to drop
            arc = math.sin(math.pi * u) * 0.06
            bx = _lerp(px, dx, u)
            by = _lerp(py, dy, u) - arc
            btheta = math.atan2(dy - py, dx - px)
            arm_z = _lerp(0.55, 0.22, u)
            grip = 0.18
            held = True
            ox, oy, oz = bx, by, arm_z
        elif idx == 4:  # RELEASE
            bx, by = dx, dy
            btheta = math.atan2(dy - py, dx - px)
            arm_z = _lerp(0.22, 0.06, u * 0.5)
            grip = _lerp(0.18, 0.92, u)
            held = u < 0.45
            ox, oy, oz = dx, dy, arm_z if held else 0.0
        else:  # RETURN/BACK OFF
            bx = _lerp(dx, dx - math.cos(math.atan2(dy - py, dx - px)) * 0.10, u)
            by = _lerp(dy, dy - math.sin(math.atan2(dy - py, dx - px)) * 0.10, u)
            btheta = math.atan2(dy - py, dx - px)
            arm_z = _lerp(0.14, 0.58, u)
            grip = 0.92
            ox, oy, oz, held = dx, dy, 0.0, False

        base_pose[i] = [bx, by, btheta]
        obj_xyz[i] = [ox, oy, oz]
        attached[i] = held

        yaw = math.sin(p * math.pi * 2.0) * 18.0
        shoulder = -22.0 + (1.0 - arm_z) * 44.0
        elbow = 54.0 - (1.0 - arm_z) * 32.0
        wrist = -(shoulder + elbow) * 0.6
        roll = math.cos(p * math.pi * 2.0) * 12.0
        state[i, :6] = [yaw, shoulder, elbow, wrist, roll, grip]

    # Differentiate world pose into robot-frame velocities (vx, vy, wz)
    for i in range(n - 1):
        dt = 1.0 / fps
        dvx = (base_pose[i + 1, 0] - base_pose[i, 0]) / dt
        dvy = (base_pose[i + 1, 1] - base_pose[i, 1]) / dt
        theta = float(base_pose[i, 2])
        cos_t, sin_t = math.cos(theta), math.sin(theta)
        vx_body = dvx * cos_t + dvy * sin_t
        vy_body = -dvx * sin_t + dvy * cos_t
        dtheta = float(base_pose[i + 1, 2] - base_pose[i, 2])
        wz = math.atan2(math.sin(dtheta), math.cos(dtheta)) / dt
        state[i, 6:] = [vx_body * 0.8, vy_body * 0.8, wz * 0.5]
    state[-1, 6:] = 0.0

    action = np.roll(state, -1, axis=0)
    action[-1] = state[-1]
    return EpisodeTrajectory(
        spec=ep,
        state=state,
        action=action,
        phases=phases,
        obj_xyz=obj_xyz,
        attached=attached,
        base_pose=base_pose,
    )


def _draw_hud(
    draw: ImageDraw.ImageDraw,
    camera: CameraSpec,
    ep_idx: int,
    frame_idx: int,
    ep_len: int,
    fps: int,
    phase: str,
) -> None:
    """Draw minimal translucent corner pills for camera label, time, and phase."""
    # Top-left camera label
    draw.rounded_rectangle([(12, 12), (126, 36)], radius=6, fill=PALETTE_HUD_BG)
    draw.text((22, 17), camera.label, fill=PALETTE_HUD_SUB, font=FONT_BADGE)

    # Top-right frame & timestamp counter
    ts = frame_idx / fps
    counter = f"EP {ep_idx:02d}  F {frame_idx:03d}/{ep_len - 1:03d}  {ts:4.2f}s"
    draw.rounded_rectangle([(VIDEO_WIDTH - 228, 12), (VIDEO_WIDTH - 12, 36)], radius=6, fill=PALETTE_HUD_BG)
    draw.text((VIDEO_WIDTH - 216, 17), counter, fill=PALETTE_HUD_TEXT, font=FONT_BADGE)

    # Bottom-left motion phase pill
    draw.rounded_rectangle([(12, VIDEO_HEIGHT - 36), (112, VIDEO_HEIGHT - 12)], radius=6, fill=PALETTE_ACCENT)
    draw.text((22, VIDEO_HEIGHT - 31), phase, fill=PALETTE_HUD_TEXT, font=FONT_BADGE)


def _make_arm_top_bg(ep: ArmEpisodeSpec) -> Image.Image:
    img = Image.new("RGB", (VIDEO_WIDTH, VIDEO_HEIGHT), PALETTE_BG)
    draw = ImageDraw.Draw(img)
    # Workbench mat
    draw.rounded_rectangle([(36, 54), (VIDEO_WIDTH - 36, VIDEO_HEIGHT - 48)], radius=16, fill=PALETTE_SURFACE)
    for x in range(60, VIDEO_WIDTH - 40, 40):
        draw.line([(x, 54), (x, VIDEO_HEIGHT - 48)], fill=PALETTE_GRID, width=1)
    for y in range(74, VIDEO_HEIGHT - 48, 40):
        draw.line([(36, y), (VIDEO_WIDTH - 36, y)], fill=PALETTE_GRID, width=1)
    draw.rounded_rectangle(
        [(36, 54), (VIDEO_WIDTH - 36, VIDEO_HEIGHT - 48)], radius=16, outline=PALETTE_BORDER, width=2
    )

    # Pick & place zones
    for label, (nx, ny), color in (("PICK", ep.pick_xy, (14, 116, 144)), ("DROP", ep.place_xy, (22, 163, 74))):
        cx, cy = int(nx * VIDEO_WIDTH), int(ny * VIDEO_HEIGHT)
        draw.rounded_rectangle([(cx - 34, cy - 34), (cx + 34, cy + 34)], radius=8, outline=color, width=2)
        draw.text((cx - 16, cy + 38), label, fill=color, font=FONT_LABEL)

    if ep.divider_x is not None:
        dx = int(ep.divider_x * VIDEO_WIDTH)
        draw.rectangle([(dx - 6, 86), (dx + 6, VIDEO_HEIGHT - 76)], fill=(100, 116, 139))
    return img


def _render_arm_top(
    bg: Image.Image, traj: EpisodeTrajectory, cam: CameraSpec, ep_idx: int, i: int, fps: int
) -> np.ndarray:
    img = bg.copy()
    draw = ImageDraw.Draw(img)
    ep = traj.spec
    assert isinstance(ep, ArmEpisodeSpec)

    ox, oy, oz = traj.obj_xyz[i]
    grip = float(traj.state[i, 5])
    held = bool(traj.attached[i])

    # Arm base anchored at bottom-center of workbench
    bx, by = VIDEO_WIDTH // 2, VIDEO_HEIGHT - 64
    ex, ey = int(ox * VIDEO_WIDTH), int(oy * VIDEO_HEIGHT)
    if not held:
        # Derive EE position from pick/place & phase progress for clean visuals
        yaw_rad = math.radians(float(traj.state[i, 0]))
        shoulder = float(traj.state[i, 1])
        reach = max(70.0, min(280.0, 120.0 + (shoulder + 32.0) * 2.4))
        ex = int(bx + math.sin(yaw_rad) * reach)
        ey = int(by - math.cos(yaw_rad) * reach)

    # Object shadow + body
    obj_px, obj_py = int(ox * VIDEO_WIDTH), int(oy * VIDEO_HEIGHT)
    s_off = int(oz * 16)
    draw.rounded_rectangle(
        [(obj_px - 16 + s_off, obj_py - 16 + s_off), (obj_px + 16 + s_off, obj_py + 16 + s_off)],
        radius=6,
        fill=PALETTE_SHADOW,
    )
    scale = 1.0 + oz * 0.22
    half = int(16 * scale)
    draw.rounded_rectangle(
        [(obj_px - half, obj_py - half), (obj_px + half, obj_py + half)],
        radius=6,
        fill=ep.object_color,
        outline=PALETTE_INK,
        width=2,
    )

    # 2-link arm projection with elbow bend
    mid_x = int((bx + ex) * 0.5 + (ey - by) * 0.14)
    mid_y = int((by + ey) * 0.5 - (ex - bx) * 0.14)
    draw.line([(bx, by), (mid_x, mid_y)], fill=PALETTE_ROBOT, width=16)
    draw.line([(mid_x, mid_y), (ex, ey)], fill=PALETTE_ROBOT_ALT, width=12)

    # Base and elbow joints
    for jx, jy, r in ((bx, by, 22), (mid_x, mid_y, 10)):
        draw.ellipse([(jx - r, jy - r), (jx + r, jy + r)], fill=PALETTE_ROBOT, outline=PALETTE_JOINT, width=3)

    # Gripper jaws driven by gripper.open
    jaw = int(8 + grip * 18)
    draw.rectangle([(ex - jaw - 4, ey - 10), (ex - jaw + 4, ey + 10)], fill=PALETTE_ACCENT, outline=PALETTE_INK)
    draw.rectangle([(ex + jaw - 4, ey - 10), (ex + jaw + 4, ey + 10)], fill=PALETTE_ACCENT, outline=PALETTE_INK)
    draw.ellipse([(ex - 7, ey - 7), (ex + 7, ey + 7)], fill=PALETTE_JOINT, outline=PALETTE_INK, width=2)

    _draw_hud(draw, cam, ep_idx, i, ep.length, fps, traj.phases[i])
    return np.asarray(img, dtype=np.uint8)


def _make_arm_side_bg(ep: ArmEpisodeSpec) -> Image.Image:
    img = Image.new("RGB", (VIDEO_WIDTH, VIDEO_HEIGHT), PALETTE_BG)
    draw = ImageDraw.Draw(img)
    table_y = 372
    for x in range(0, VIDEO_WIDTH, 40):
        draw.line([(x, 0), (x, table_y)], fill=PALETTE_GRID, width=1)
    for y in range(40, table_y, 40):
        draw.line([(0, y), (VIDEO_WIDTH, y)], fill=PALETTE_GRID, width=1)
    # Table slab
    draw.rectangle([(24, table_y), (VIDEO_WIDTH - 24, table_y + 24)], fill=PALETTE_SURFACE, outline=PALETTE_BORDER, width=2)

    for label, (nx, _), color in (("PICK", ep.pick_xy, (14, 116, 144)), ("DROP", ep.place_xy, (22, 163, 74))):
        cx = int(nx * VIDEO_WIDTH)
        draw.rectangle([(cx - 28, table_y - 4), (cx + 28, table_y)], fill=color)
        draw.text((cx - 16, table_y + 30), label, fill=color, font=FONT_LABEL)

    if ep.divider_x is not None:
        dx = int(ep.divider_x * VIDEO_WIDTH)
        draw.rectangle([(dx - 6, table_y - 96), (dx + 6, table_y)], fill=(100, 116, 139))
    return img


def _render_arm_side(
    bg: Image.Image, traj: EpisodeTrajectory, cam: CameraSpec, ep_idx: int, i: int, fps: int
) -> np.ndarray:
    img = bg.copy()
    draw = ImageDraw.Draw(img)
    ep = traj.spec
    assert isinstance(ep, ArmEpisodeSpec)

    table_y = 372
    ox, _, oz = traj.obj_xyz[i]
    grip = float(traj.state[i, 5])
    shoulder_deg = float(traj.state[i, 1])
    elbow_deg = float(traj.state[i, 2])

    # Object elevation directly linked to oz
    obj_x = int(ox * VIDEO_WIDTH)
    obj_y = int(table_y - 22 - oz * 170)
    draw.rounded_rectangle([(obj_x - 16, obj_y - 16), (obj_x + 16, obj_y + 16)], radius=5, fill=ep.object_color, outline=PALETTE_INK, width=2)

    # Articulated side-profile arm mounted at center pedestal
    bx, by = VIDEO_WIDTH // 2, table_y - 28
    draw.rectangle([(bx - 24, by), (bx + 24, table_y)], fill=PALETTE_ROBOT)

    l1, l2 = 132.0, 124.0
    a1 = math.radians(-90.0 + shoulder_deg)
    ex1 = bx + math.cos(a1) * l1
    ey1 = by + math.sin(a1) * l1
    a2 = a1 + math.radians(elbow_deg)
    ex2 = ex1 + math.cos(a2) * l2
    ey2 = ey1 + math.sin(a2) * l2

    draw.line([(bx, by), (ex1, ey1)], fill=PALETTE_ROBOT, width=16)
    draw.line([(ex1, ey1), (ex2, ey2)], fill=PALETTE_ROBOT_ALT, width=12)

    for jx, jy, r in ((bx, by, 10), (ex1, ey1, 9), (ex2, ey2, 7)):
        draw.ellipse([(jx - r, jy - r), (jx + r, jy + r)], fill=PALETTE_JOINT, outline=PALETTE_INK, width=2)

    jaw = int(6 + grip * 14)
    draw.line([(ex2 - jaw, ey2), (ex2 - jaw, ey2 + 22)], fill=PALETTE_ACCENT, width=5)
    draw.line([(ex2 + jaw, ey2), (ex2 + jaw, ey2 + 22)], fill=PALETTE_ACCENT, width=5)

    _draw_hud(draw, cam, ep_idx, i, ep.length, fps, traj.phases[i])
    return np.asarray(img, dtype=np.uint8)


def _make_mobile_overhead_bg(ep: MobileEpisodeSpec) -> Image.Image:
    img = Image.new("RGB", (VIDEO_WIDTH, VIDEO_HEIGHT), PALETTE_BG)
    draw = ImageDraw.Draw(img)
    for x in range(0, VIDEO_WIDTH, 40):
        draw.line([(x, 0), (x, VIDEO_HEIGHT)], fill=PALETTE_GRID, width=1)
    for y in range(0, VIDEO_HEIGHT, 40):
        draw.line([(0, y), (VIDEO_WIDTH, y)], fill=PALETTE_GRID, width=1)
    draw.rectangle([(24, 48), (VIDEO_WIDTH - 24, VIDEO_HEIGHT - 44)], outline=PALETTE_BORDER, width=2)

    for label, (nx, ny), color in (("PICK", ep.pick_xy, (14, 116, 144)), ("DROP", ep.place_xy, (22, 163, 74))):
        cx, cy = int(nx * VIDEO_WIDTH), int(ny * VIDEO_HEIGHT)
        draw.rounded_rectangle([(cx - 32, cy - 32), (cx + 32, cy + 32)], radius=8, outline=color, width=2)
        draw.text((cx - 16, cy + 36), label, fill=color, font=FONT_LABEL)

    for ox, oy, r in ep.obstacles:
        cx, cy, pr = int(ox * VIDEO_WIDTH), int(oy * VIDEO_HEIGHT), int(r * VIDEO_WIDTH)
        draw.ellipse([(cx - pr, cy - pr), (cx + pr, cy + pr)], fill=(148, 163, 184), outline=PALETTE_ROBOT, width=2)
    return img


def _render_mobile_overhead(
    bg: Image.Image, traj: EpisodeTrajectory, cam: CameraSpec, ep_idx: int, i: int, fps: int
) -> np.ndarray:
    img = bg.copy()
    draw = ImageDraw.Draw(img)
    ep = traj.spec
    assert isinstance(ep, MobileEpisodeSpec)
    assert traj.base_pose is not None

    # Breadcrumb trail
    if i > 1:
        pts = [(int(traj.base_pose[k, 0] * VIDEO_WIDTH), int(traj.base_pose[k, 1] * VIDEO_HEIGHT)) for k in range(0, i + 1, 2)]
        if len(pts) >= 2:
            draw.line(pts, fill=PALETTE_ACCENT, width=3)

    # Robot chassis
    bx, by, btheta = traj.base_pose[i]
    rx, ry = int(bx * VIDEO_WIDTH), int(by * VIDEO_HEIGHT)
    r = 22
    draw.ellipse([(rx - r, ry - r), (rx + r, ry + r)], fill=PALETTE_ROBOT, outline=PALETTE_JOINT, width=3)
    hx = int(rx + math.cos(float(btheta)) * 30)
    hy = int(ry + math.sin(float(btheta)) * 30)
    draw.line([(rx, ry), (hx, hy)], fill=(56, 189, 248), width=4)

    # Object
    ox, oy, _ = traj.obj_xyz[i]
    opx, opy = int(ox * VIDEO_WIDTH), int(oy * VIDEO_HEIGHT)
    draw.rounded_rectangle([(opx - 12, opy - 12), (opx + 12, opy + 12)], radius=4, fill=ep.object_color, outline=PALETTE_INK, width=2)

    _draw_hud(draw, cam, ep_idx, i, ep.length, fps, traj.phases[i])
    return np.asarray(img, dtype=np.uint8)


def _render_mobile_front(
    traj: EpisodeTrajectory, cam: CameraSpec, ep_idx: int, i: int, fps: int
) -> np.ndarray:
    img = Image.new("RGB", (VIDEO_WIDTH, VIDEO_HEIGHT), (226, 232, 240))
    draw = ImageDraw.Draw(img)
    ep = traj.spec
    assert isinstance(ep, MobileEpisodeSpec)
    assert traj.base_pose is not None

    horizon_y = 210
    draw.rectangle([(0, 0), (VIDEO_WIDTH, horizon_y)], fill=(241, 245, 249))
    draw.line([(0, horizon_y), (VIDEO_WIDTH, horizon_y)], fill=PALETTE_BORDER, width=2)

    # Perspective floor lines shifting with robot motion
    bx, by, btheta = traj.base_pose[i]
    shift = (bx * 320 + by * 160) % 60
    for k in range(-5, 6):
        top_x = VIDEO_WIDTH // 2 + k * 34
        bot_x = VIDEO_WIDTH // 2 + k * 140
        draw.line([(top_x, horizon_y), (bot_x, VIDEO_HEIGHT)], fill=(203, 213, 225), width=1)
    for row in range(6):
        y = int(horizon_y + ((row * 46 + shift) % (VIDEO_HEIGHT - horizon_y)))
        draw.line([(0, y), (VIDEO_WIDTH, y)], fill=(203, 213, 225), width=1)

    # Object projected by distance from robot base
    ox, oy, oz = traj.obj_xyz[i]
    dx, dy = float(ox - bx), float(oy - by)
    dist = max(0.06, math.hypot(dx, dy))
    bearing = math.atan2(dy, dx) - float(btheta)
    bearing = math.atan2(math.sin(bearing), math.cos(bearing))
    screen_x = int(VIDEO_WIDTH // 2 + max(-220, min(220, bearing * 260)))
    box_size = int(max(18, min(92, 22 / dist)))
    screen_y = int(horizon_y + min(195, 36 / dist) - oz * 90)
    draw.rounded_rectangle(
        [(screen_x - box_size // 2, screen_y - box_size // 2), (screen_x + box_size // 2, screen_y + box_size // 2)],
        radius=6,
        fill=ep.object_color,
        outline=PALETTE_INK,
        width=2,
    )

    # Foreground gripper jaws driven by gripper.open
    grip = float(traj.state[i, 5])
    jaw = int(28 + grip * 72)
    draw.polygon([(140 - jaw // 4, VIDEO_HEIGHT), (VIDEO_WIDTH // 2 - jaw, 330), (VIDEO_WIDTH // 2 - jaw + 22, 330), (190 - jaw // 4, VIDEO_HEIGHT)], fill=PALETTE_ROBOT)
    draw.polygon([(VIDEO_WIDTH - 140 + jaw // 4, VIDEO_HEIGHT), (VIDEO_WIDTH // 2 + jaw, 330), (VIDEO_WIDTH // 2 + jaw - 22, 330), (VIDEO_WIDTH - 190 + jaw // 4, VIDEO_HEIGHT)], fill=PALETTE_ROBOT)

    _draw_hud(draw, cam, ep_idx, i, ep.length, fps, traj.phases[i])
    return np.asarray(img, dtype=np.uint8)


def _render_mobile_wrist(
    traj: EpisodeTrajectory, cam: CameraSpec, ep_idx: int, i: int, fps: int
) -> np.ndarray:
    img = Image.new("RGB", (VIDEO_WIDTH, VIDEO_HEIGHT), (236, 241, 247))
    draw = ImageDraw.Draw(img)
    ep = traj.spec
    assert isinstance(ep, MobileEpisodeSpec)
    assert traj.base_pose is not None

    cx, cy = VIDEO_WIDTH // 2, VIDEO_HEIGHT // 2
    draw.ellipse([(cx - 120, cy - 120), (cx + 120, cy + 120)], outline=PALETTE_BORDER, width=2)
    draw.line([(cx - 150, cy), (cx + 150, cy)], fill=PALETTE_GRID, width=1)
    draw.line([(cx, cy - 150), (cx, cy + 150)], fill=PALETTE_GRID, width=1)

    bx, by, _ = traj.base_pose[i]
    ox, oy, _ = traj.obj_xyz[i]
    dist = math.hypot(float(ox - bx), float(oy - by))
    scale = 1.0 if traj.attached[i] else max(0.30, min(1.0, 0.25 / max(0.08, dist)))
    half = int(68 * scale)
    draw.rounded_rectangle([(cx - half, cy - half), (cx + half, cy + half)], radius=10, fill=ep.object_color, outline=PALETTE_INK, width=3)

    grip = float(traj.state[i, 5])
    jaw_x = int(76 + grip * 90)
    draw.rounded_rectangle([(cx - jaw_x - 24, cy - 64), (cx - jaw_x, cy + 64)], radius=8, fill=PALETTE_ROBOT, outline=PALETTE_INK, width=2)
    draw.rounded_rectangle([(cx + jaw_x, cy - 64), (cx + jaw_x + 24, cy + 64)], radius=8, fill=PALETTE_ROBOT, outline=PALETTE_INK, width=2)

    _draw_hud(draw, cam, ep_idx, i, ep.length, fps, traj.phases[i])
    return np.asarray(img, dtype=np.uint8)


def _encode_camera_video(
    spec: DatasetSpec,
    camera: CameraSpec,
    trajectories: list[EpisodeTrajectory],
    output_path: Path,
) -> list[tuple[float, float]]:
    """Encode all episodes into one MP4 using deterministic H.264 seeking parameters."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    segments: list[tuple[float, float]] = []
    global_frame = 0

    container = av.open(str(output_path), mode="w", options={"movflags": "faststart"})
    try:
        stream = container.add_stream("libx264", rate=spec.fps)
        stream.width = VIDEO_WIDTH
        stream.height = VIDEO_HEIGHT
        stream.pix_fmt = "yuv420p"
        stream.time_base = Fraction(1, spec.fps)
        stream.options = {
            "g": str(DEFAULT_GOP_SIZE),
            "keyint_min": str(DEFAULT_GOP_SIZE),
            "sc_threshold": "0",
            "bf": "0",
            "preset": "ultrafast",
            "crf": "23",
        }

        for ep_idx, traj in enumerate(trajectories):
            start_frame = global_frame
            bg: Image.Image | None = None
            if camera.view == "arm_top" and isinstance(traj.spec, ArmEpisodeSpec):
                bg = _make_arm_top_bg(traj.spec)
            elif camera.view == "arm_side" and isinstance(traj.spec, ArmEpisodeSpec):
                bg = _make_arm_side_bg(traj.spec)
            elif camera.view == "mobile_overhead" and isinstance(traj.spec, MobileEpisodeSpec):
                bg = _make_mobile_overhead_bg(traj.spec)

            for i in range(traj.spec.length):
                if camera.view == "arm_top":
                    assert bg is not None
                    rgb = _render_arm_top(bg, traj, camera, ep_idx, i, spec.fps)
                elif camera.view == "arm_side":
                    assert bg is not None
                    rgb = _render_arm_side(bg, traj, camera, ep_idx, i, spec.fps)
                elif camera.view == "mobile_overhead":
                    assert bg is not None
                    rgb = _render_mobile_overhead(bg, traj, camera, ep_idx, i, spec.fps)
                elif camera.view == "mobile_front":
                    rgb = _render_mobile_front(traj, camera, ep_idx, i, spec.fps)
                else:
                    rgb = _render_mobile_wrist(traj, camera, ep_idx, i, spec.fps)

                video_frame = av.VideoFrame.from_ndarray(rgb, format="rgb24")
                video_frame.pts = global_frame
                for packet in stream.encode(video_frame):
                    container.mux(packet)
                global_frame += 1

            segments.append((start_frame / spec.fps, global_frame / spec.fps))

        for packet in stream.encode():
            container.mux(packet)
    finally:
        container.close()

    return segments


def _probe_video_feature_info(video_path: Path) -> dict[str, Any]:
    with av.open(str(video_path), mode="r") as container:
        stream = container.streams.video[0]
        rate = float(stream.base_rate) if stream.base_rate else float(DEFAULT_FPS)
        fps_val: int | float = int(rate) if rate.is_integer() else rate
        return {
            "video.height": int(stream.height),
            "video.width": int(stream.width),
            "video.codec": str(stream.codec.canonical_name),
            "video.pix_fmt": str(stream.pix_fmt),
            "video.fps": fps_val,
            "video.channels": VIDEO_CHANNELS,
            "has_audio": False,
            "is_depth_map": False,
        }


def _write_data_parquet(
    spec: DatasetSpec, trajectories: list[EpisodeTrajectory], root: Path
) -> list[dict[str, Any]]:
    data_path = root / DEFAULT_DATA_PATH.format(chunk_index=0, file_index=0)
    data_path.parent.mkdir(parents=True, exist_ok=True)
    dim = len(spec.axis_names)

    schema = pa.schema(
        [
            pa.field("observation.state", pa.list_(pa.float32(), dim)),
            pa.field("action", pa.list_(pa.float32(), dim)),
            pa.field("timestamp", pa.float32()),
            pa.field("frame_index", pa.int64()),
            pa.field("episode_index", pa.int64()),
            pa.field("index", pa.int64()),
            pa.field("task_index", pa.int64()),
        ]
    )

    episode_records: list[dict[str, Any]] = []
    global_index = 0
    writer = pq.ParquetWriter(data_path, schema=schema, compression="snappy", use_dictionary=True)
    try:
        for ep_idx, traj in enumerate(trajectories):
            length = traj.spec.length
            frame_indices = np.arange(length, dtype=np.int64)
            timestamps = (frame_indices / float(spec.fps)).astype(np.float32)
            global_indices = np.arange(global_index, global_index + length, dtype=np.int64)

            table = pa.table(
                {
                    "observation.state": pa.array(traj.state.tolist(), type=pa.list_(pa.float32(), dim)),
                    "action": pa.array(traj.action.tolist(), type=pa.list_(pa.float32(), dim)),
                    "timestamp": pa.array(timestamps, type=pa.float32()),
                    "frame_index": pa.array(frame_indices, type=pa.int64()),
                    "episode_index": pa.array(np.full(length, ep_idx, dtype=np.int64)),
                    "index": pa.array(global_indices, type=pa.int64()),
                    "task_index": pa.array(np.full(length, ep_idx, dtype=np.int64)),
                },
                schema=schema,
            )
            writer.write_table(table, row_group_size=length)

            episode_records.append(
                {
                    "episode_index": ep_idx,
                    "tasks": [traj.spec.task],
                    "length": length,
                    "data/chunk_index": 0,
                    "data/file_index": 0,
                    "dataset_from_index": global_index,
                    "dataset_to_index": global_index + length,
                    "meta/episodes/chunk_index": 0,
                    "meta/episodes/file_index": 0,
                }
            )
            global_index += length
    finally:
        writer.close()

    return episode_records


def _write_tasks_parquet(spec: DatasetSpec, root: Path) -> None:
    tasks = [ep.task for ep in spec.episodes]
    df = pd.DataFrame({"task_index": list(range(len(tasks)))}, index=pd.Index(tasks, name="task"))
    tasks_path = root / DEFAULT_TASKS_PATH
    tasks_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(tasks_path)


def _write_episodes_parquet(
    spec: DatasetSpec,
    episode_records: list[dict[str, Any]],
    video_segments: dict[str, list[tuple[float, float]]],
    root: Path,
) -> None:
    columns: dict[str, list[Any]] = {
        "episode_index": [],
        "tasks": [],
        "length": [],
        "data/chunk_index": [],
        "data/file_index": [],
        "dataset_from_index": [],
        "dataset_to_index": [],
        "meta/episodes/chunk_index": [],
        "meta/episodes/file_index": [],
    }
    for cam in spec.cameras:
        columns[f"videos/{cam.key}/chunk_index"] = []
        columns[f"videos/{cam.key}/file_index"] = []
        columns[f"videos/{cam.key}/from_timestamp"] = []
        columns[f"videos/{cam.key}/to_timestamp"] = []

    for rec in episode_records:
        ep_idx = int(rec["episode_index"])
        for key in (
            "episode_index",
            "tasks",
            "length",
            "data/chunk_index",
            "data/file_index",
            "dataset_from_index",
            "dataset_to_index",
            "meta/episodes/chunk_index",
            "meta/episodes/file_index",
        ):
            columns[key].append(rec[key])

        for cam in spec.cameras:
            from_ts, to_ts = video_segments[cam.key][ep_idx]
            columns[f"videos/{cam.key}/chunk_index"].append(0)
            columns[f"videos/{cam.key}/file_index"].append(0)
            columns[f"videos/{cam.key}/from_timestamp"].append(float(from_ts))
            columns[f"videos/{cam.key}/to_timestamp"].append(float(to_ts))

    episodes_path = root / DEFAULT_EPISODES_PATH.format(chunk_index=0, file_index=0)
    episodes_path.parent.mkdir(parents=True, exist_ok=True)
    pq.write_table(pa.Table.from_pydict(columns), episodes_path, compression="snappy")


def _compute_vector_stats(arrays: list[np.ndarray]) -> dict[str, Any]:
    joined = np.concatenate(arrays, axis=0)
    return {
        "min": joined.min(axis=0).astype(float).tolist(),
        "max": joined.max(axis=0).astype(float).tolist(),
        "mean": joined.mean(axis=0).astype(float).tolist(),
        "std": joined.std(axis=0).astype(float).tolist(),
        "count": [int(joined.shape[0])],
    }


def _write_info_and_stats(
    spec: DatasetSpec,
    trajectories: list[EpisodeTrajectory],
    video_info_by_key: dict[str, dict[str, Any]],
    root: Path,
) -> None:
    dim = len(spec.axis_names)
    total_episodes = len(trajectories)
    total_frames = sum(t.spec.length for t in trajectories)

    features: dict[str, Any] = {
        "observation.state": {"dtype": "float32", "shape": [dim], "names": list(spec.axis_names)},
        "action": {"dtype": "float32", "shape": [dim], "names": list(spec.axis_names)},
    }
    for cam in spec.cameras:
        features[cam.key] = {
            "dtype": "video",
            "shape": [VIDEO_HEIGHT, VIDEO_WIDTH, VIDEO_CHANNELS],
            "names": ["height", "width", "channels"],
            "info": video_info_by_key[cam.key],
        }
    features.update(
        {
            "timestamp": {"dtype": "float32", "shape": [1], "names": None},
            "frame_index": {"dtype": "int64", "shape": [1], "names": None},
            "episode_index": {"dtype": "int64", "shape": [1], "names": None},
            "index": {"dtype": "int64", "shape": [1], "names": None},
            "task_index": {"dtype": "int64", "shape": [1], "names": None},
        }
    )

    info_payload = {
        "codebase_version": CODEBASE_VERSION,
        "robot_type": spec.robot_type,
        "total_episodes": total_episodes,
        "total_frames": total_frames,
        "total_tasks": total_episodes,
        "chunks_size": DEFAULT_CHUNK_SIZE,
        "data_files_size_in_mb": DATA_FILE_SIZE_IN_MB,
        "video_files_size_in_mb": VIDEO_FILE_SIZE_IN_MB,
        "fps": spec.fps,
        "splits": {"train": f"0:{total_episodes}"},
        "data_path": DEFAULT_DATA_PATH,
        "video_path": DEFAULT_VIDEO_PATH,
        "features": features,
    }
    meta_dir = root / "meta"
    meta_dir.mkdir(parents=True, exist_ok=True)
    (meta_dir / "info.json").write_text(json.dumps(info_payload, indent=2) + "\n", encoding="utf-8")

    stats_payload = {
        "observation.state": _compute_vector_stats([t.state for t in trajectories]),
        "action": _compute_vector_stats([t.action for t in trajectories]),
    }
    (meta_dir / "stats.json").write_text(json.dumps(stats_payload, indent=2) + "\n", encoding="utf-8")


def generate_dataset(spec: DatasetSpec, output_dir: Path) -> Path:
    """Generate one LeRobot v3.0 dataset directory, replacing any prior copy."""
    trajectories = [
        _build_arm_trajectory(ep, spec.fps) if isinstance(ep, ArmEpisodeSpec) else _build_mobile_trajectory(ep, spec.fps)
        for ep in spec.episodes
    ]

    dataset_root = output_dir / spec.dataset_id
    if dataset_root.exists():
        shutil.rmtree(dataset_root)
    dataset_root.mkdir(parents=True, exist_ok=True)

    video_segments: dict[str, list[tuple[float, float]]] = {}
    video_info_by_key: dict[str, dict[str, Any]] = {}
    for cam in spec.cameras:
        video_path = dataset_root / DEFAULT_VIDEO_PATH.format(video_key=cam.key, chunk_index=0, file_index=0)
        video_segments[cam.key] = _encode_camera_video(spec, cam, trajectories, video_path)
        video_info_by_key[cam.key] = _probe_video_feature_info(video_path)

    episode_records = _write_data_parquet(spec, trajectories, dataset_root)
    _write_tasks_parquet(spec, dataset_root)
    _write_episodes_parquet(spec, episode_records, video_segments, dataset_root)
    _write_info_and_stats(spec, trajectories, video_info_by_key, dataset_root)
    return dataset_root


def parse_args() -> argparse.Namespace:
    default_out = Path(__file__).resolve().parent.parent / "data" / "datasets"
    choices = ("all", *(spec.dataset_id for spec in DATASET_SPECS))
    parser = argparse.ArgumentParser(description="Generate original Rovon LeRobot v3.0 demo dataset directories.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=default_out,
        help="Directory where demo dataset folders will be created (default: <repo>/data/datasets).",
    )
    parser.add_argument(
        "--dataset",
        choices=choices,
        default="all",
        help="Select which demo dataset to generate (default: all).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    output_dir = args.output_dir.expanduser().resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    selected = DATASET_SPECS if args.dataset == "all" else tuple(s for s in DATASET_SPECS if s.dataset_id == args.dataset)

    for spec in selected:
        dataset_root = generate_dataset(spec, output_dir)
        total_frames = sum(ep.length for ep in spec.episodes)
        print(
            f"Generated {dataset_root.name}/ ({spec.robot_type}): "
            f"{len(spec.episodes)} episodes, {total_frames} frames, "
            f"{len(spec.cameras)} cameras -> {dataset_root}"
        )


if __name__ == "__main__":
    main()
