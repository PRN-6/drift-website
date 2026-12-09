r"""Main entry point to build, save, and render the Mountain Pass Tandem Drift Blender scene.

Usage from command line:
  blender.exe --background --python d:\projects\drift-website\blender_scene\build_scene.py -- --mode diag
  blender.exe --background --python d:\projects\drift-website\blender_scene\build_scene.py -- --mode all
"""

import argparse
import os
import sys
import bpy

# Ensure workspace root is on sys.path when invoked directly by Blender
THIS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(THIS_DIR)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from blender_scene import config
from blender_scene.road_math import RoadSampler
from blender_scene.terrain_road import build_environment
from blender_scene.car_rig import import_and_rig_car, animate_tandem_drift, build_drift_smoke_fx
from blender_scene.lighting_cameras import (
    setup_golden_hour_world_and_lights,
    setup_compositor_and_color,
    build_cinematic_cameras,
)


def configure_eevee(samples, res_x, res_y, motion_blur=True):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.eevee.taa_render_samples = samples
    scene.eevee.use_raytracing = True
    scene.eevee.use_volumetric_shadows = True
    scene.eevee.volumetric_start = 0.5
    scene.eevee.volumetric_end = 420.0
    scene.eevee.volumetric_tile_size = "4"
    scene.eevee.volumetric_samples = 48
    scene.render.use_motion_blur = motion_blur
    scene.render.motion_blur_shutter = 0.35


def configure_cycles_optix(samples, res_x, res_y):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100

    cycles_addon = bpy.context.preferences.addons.get("cycles")
    if cycles_addon is not None:
        cprefs = cycles_addon.preferences
        cprefs.compute_device_type = "OPTIX"
        cprefs.get_devices()
        for dev in cprefs.devices:
            dev.use = dev.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.volume_bounces = 2
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.30


def camera_for_frame(frame, cam_map):
    for f0, f1, cname in config.CAMERA_CUTS:
        if f0 <= frame <= f1:
            return cam_map[cname]
    return list(cam_map.values())[0]


def build_full_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.fps = config.FPS
    scene.frame_start = config.FRAME_START
    scene.frame_end = config.FRAME_END

    road = RoadSampler(
        config.ROAD_CONTROL_POINTS,
        num_samples=config.ROAD_SAMPLES,
        max_bank_deg=config.MAX_BANK_DEG,
    )

    build_environment(road)

    lead_rig = import_and_rig_car(
        config.LB_WORKS_GLB,
        name="Car_LBWorks_GTR",
        col_name="04_Car_LBWorks_GTR",
        is_lbworks=True,
    )
    chase_rig = import_and_rig_car(
        config.GT1_JRM_GLB,
        name="Car_GT1_JRM22",
        col_name="05_Car_GT1_JRM",
        is_lbworks=False,
    )

    rear_trails = animate_tandem_drift(road, lead_rig, chase_rig)
    n_puffs = build_drift_smoke_fx(rear_trails)
    print(f"[CAR] Rigged both GT-Rs & animated tandem drift ({n_puffs} volumetric tire smoke puffs).")

    setup_golden_hour_world_and_lights()
    setup_compositor_and_color()
    cam_map = build_cinematic_cameras(road, lead_rig, chase_rig)

    # Set clean default viewport camera & EEVEE preview configuration before saving .blend
    configure_eevee(config.EEVEE_VIDEO_SAMPLES, 1920, 1080, motion_blur=True)
    scene.frame_set(config.HERO_STILL_FRAMES["hero_02_chase_tandem.png"])
    scene.camera = camera_for_frame(scene.frame_current, cam_map)

    # Pack external GLB textures so .blend is completely self-contained
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=config.OUTPUT_BLEND)
    print(f"[SAVE] Saved portable Blender 5.3 scene to: {config.OUTPUT_BLEND}")
    return cam_map


def render_diagnostic_stills(cam_map, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    configure_eevee(samples=16, res_x=960, res_y=540, motion_blur=False)
    scene.render.image_settings.media_type = "IMAGE"
    scene.render.image_settings.file_format = "PNG"

    for fname, frame in config.HERO_STILL_FRAMES.items():
        scene.frame_set(frame)
        scene.camera = camera_for_frame(frame, cam_map)
        scene.render.filepath = os.path.join(out_dir, f"diag_{fname}")
        bpy.ops.render.render(write_still=True)


def render_eevee_video():
    os.makedirs(config.RENDERS_DIR, exist_ok=True)
    scene = bpy.context.scene
    res_x, res_y = config.EEVEE_VIDEO_RES
    configure_eevee(samples=config.EEVEE_VIDEO_SAMPLES, res_x=res_x, res_y=res_y, motion_blur=True)
    scene.render.image_settings.media_type = "VIDEO"
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.ffmpeg.ffmpeg_preset = "GOOD"
    scene.render.filepath = config.VIDEO_OUTPUT
    bpy.ops.render.render(animation=True)
    print(f"[RENDER] Rendered EEVEE cinematic video: {config.VIDEO_OUTPUT}")


def render_cycles_stills(cam_map):
    os.makedirs(config.RENDERS_DIR, exist_ok=True)
    scene = bpy.context.scene
    res_x, res_y = config.CYCLES_STILL_RES
    configure_cycles_optix(samples=config.CYCLES_STILL_SAMPLES, res_x=res_x, res_y=res_y)
    scene.render.image_settings.media_type = "IMAGE"
    scene.render.image_settings.file_format = "PNG"

    for fname, frame in config.HERO_STILL_FRAMES.items():
        scene.frame_set(frame)
        scene.camera = camera_for_frame(frame, cam_map)
        out_path = os.path.join(config.RENDERS_DIR, fname)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[RENDER] Saved Cycles hero still: {out_path}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["build_only", "diag", "video", "stills", "all"], default="diag")
    parser.add_argument(
        "--diag-dir",
        default=os.path.join(config.WORKSPACE_DIR, "renders", "_diag"),
    )
    args = parser.parse_args(argv)

    cam_map = build_full_scene()

    if args.mode == "diag":
        render_diagnostic_stills(cam_map, args.diag_dir)
    elif args.mode == "video":
        render_eevee_video()
    elif args.mode == "stills":
        render_cycles_stills(cam_map)
    elif args.mode == "all":
        render_eevee_video()
        render_cycles_stills(cam_map)


if __name__ == "__main__":
    main()
