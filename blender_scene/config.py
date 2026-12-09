"""Central configuration for the Mountain Pass Tandem Drift Blender scene.

All paths, road spline control points, animation timing, lighting mood,
and render presets live here so this scene can easily be customized or
integrated into a larger multi-part Blender project.
"""

import math
import os

# Paths
WORKSPACE_DIR = r"d:\projects\drift-website"
LB_WORKS_GLB = os.path.join(WORKSPACE_DIR, "2017_lbworks_nissan_gt-r_r35_type_2.glb")
GT1_JRM_GLB = os.path.join(WORKSPACE_DIR, "2011_nissan_gt-r_gt1_jr_motorsports_22.glb")

DRIFT_TRACK_DIR = os.path.join(WORKSPACE_DIR, "assets", "drift_track")
DRIFT_TRACK_BLEND = os.path.join(DRIFT_TRACK_DIR, "source", "DriftTrack3.blend")
ASPHALT_DIFF_TEX = os.path.join(DRIFT_TRACK_DIR, "textures", "aerial_asphalt_01_diff_2k.jpeg")
ASPHALT_NOR_TEX = os.path.join(DRIFT_TRACK_DIR, "textures", "aerial_asphalt_01_nor_gl_2k.png")
ASPHALT_ROUGH_TEX = os.path.join(DRIFT_TRACK_DIR, "textures", "aerial_asphalt_01_rough_2k@channels=G.png")

OUTPUT_BLEND = os.path.join(WORKSPACE_DIR, "mountain_drift_part1.blend")
RENDERS_DIR = os.path.join(WORKSPACE_DIR, "renders")
VIDEO_OUTPUT = os.path.join(RENDERS_DIR, "mountain_drift_preview.mp4")

# Timeline & FPS
FPS = 24
FRAME_START = 1
FRAME_END = 192  # 8.0 seconds at 24 fps

# Camera shot cut frames: (start_frame, end_frame, camera_name)
CAMERA_CUTS = [
    (1, 48, "Cam_01_WideEstablishing"),
    (49, 104, "Cam_02_LowChaseHero"),
    (105, 148, "Cam_03_ApexRoadsidePan"),
    (149, 192, "Cam_04_FrontHeroExit"),
]

# Road geometry (metric: 1 Blender unit = 1 meter)
# Sweeping S-entry into a dramatic alpine hairpin switchback descending gently
# so the valley drop-off opens toward +X / -Y (into golden sunset light).
ROAD_CONTROL_POINTS = [
    (-95.0, -110.0, 16.5),
    (-72.0, -82.0, 14.5),
    (-48.0, -52.0, 12.6),
    (-22.0, -26.0, 10.8),
    (8.0, -10.0, 9.2),
    (36.0, 6.0, 7.8),
    (46.0, 32.0, 6.5),   # Hairpin apex region
    (24.0, 56.0, 5.2),
    (-12.0, 68.0, 3.8),
    (-52.0, 78.0, 2.4),
    (-92.0, 96.0, 1.0),
    (-128.0, 124.0, -0.4),
]

ROAD_WIDTH = 9.2          # Paved asphalt width (m)
SHOULDER_WIDTH = 1.35     # Gravel verge on each side (m)
ROAD_SAMPLES = 360        # Dense spline samples along road
MAX_BANK_DEG = 5.5        # Superelevation / banking into corners

# Environment & foliage
RANDOM_SEED = 42
PINE_COUNT = 580
BOULDER_COUNT = 160

# Car animation parameters (distances along the road spline in meters)
# Total spline length is ~360-380m. Cars drift across the S-entry -> Hairpin -> Exit (~125m to ~265m)
LEAD_START_DIST = 112.0
LEAD_END_DIST = 264.0
CHASE_GAP_METERS = 8.8    # Bumper-to-bumper / tandem spacing

# Golden Hour Lighting
SUN_ELEVATION_DEG = 4.2
SUN_AZIMUTH_DEG = 236.0   # Low sunset over open valley (+X, +Y)
WORLD_STRENGTH = 0.45

# Render settings
EEVEE_VIDEO_RES = (1280, 720)       # Fast smooth HD preview render
EEVEE_VIDEO_SAMPLES = 16
CYCLES_STILL_RES = (1920, 1080)     # Full HD photoreal hero stills
CYCLES_STILL_SAMPLES = 64
HERO_STILL_FRAMES = {
    "hero_01_establishing.png": 24,
    "hero_02_chase_tandem.png": 78,
    "hero_03_apex_drift.png": 124,
    "hero_04_sunset_exit.png": 172,
}
