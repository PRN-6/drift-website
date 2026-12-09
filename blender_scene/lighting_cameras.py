"""Golden hour lighting, valley mist, animated cinematic cameras, and Blender 5.3 compositor."""

import math
import bpy
import mathutils

from . import config
from .car_rig import evaluate_car_motion
from .road_math import smoothstep
from .terrain_road import get_or_create_collection


def setup_golden_hour_world_and_lights():
    """Create physical golden hour Nishita-style sky, matched directional Sun, and valley mist."""
    scene = bpy.context.scene
    col_light = get_or_create_collection("07_Lighting_Atmosphere")

    # Sun direction pointing TOWARD the sun (over the open +X, +Y valley)
    elev_rad = math.radians(config.SUN_ELEVATION_DEG)
    azim_rad = math.radians(config.SUN_AZIMUTH_DEG)
    sun_vec = mathutils.Vector((
        -math.sin(azim_rad) * math.cos(elev_rad),
        -math.cos(azim_rad) * math.cos(elev_rad),
        math.sin(elev_rad),
    )).normalized()

    # World shader with MULTIPLE_SCATTERING sky
    world = bpy.data.worlds.get("World_GoldenHour") or bpy.data.worlds.new("World_GoldenHour")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = config.WORLD_STRENGTH

    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = True
    sky.sun_size = math.radians(1.8)
    sky.sun_intensity = 0.75
    sky.sun_elevation = elev_rad
    sky.sun_rotation = azim_rad
    sky.altitude = 1200.0
    sky.air_density = 1.25
    sky.aerosol_density = 2.45  # Rich golden-amber horizon scattering
    sky.ozone_density = 1.35

    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Dedicated Sun lamp aligned precisely with sky sun disc for crisp shadows & volumetrics
    sun_data = bpy.data.lights.new("Sun_GoldenHour", type="SUN")
    sun_data.energy = 5.4
    sun_data.color = (1.0, 0.58, 0.27)
    sun_data.angle = math.radians(1.6)
    sun_obj = bpy.data.objects.new("Sun_GoldenHour", sun_data)
    col_light.objects.link(sun_obj)
    sun_obj.location = (0.0, 0.0, 80.0)
    sun_obj.rotation_euler = (-sun_vec).to_track_quat("-Z", "Y").to_euler()

    # Valley atmospheric mist volume strictly BELOW road elevation so cars & asphalt stay crisp
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(15.0, 20.0, -45.0))
    mist_obj = bpy.context.active_object
    mist_obj.name = "Valley_Mist_Volume"
    mist_obj.scale = (440.0, 440.0, 96.0)  # Top at Z = +3.0m
    for c in list(mist_obj.users_collection):
        c.objects.unlink(mist_obj)
    col_light.objects.link(mist_obj)

    mist_mat = bpy.data.materials.new("Mat_ValleyMist")
    if mist_mat.node_tree is None:
        mist_mat.use_nodes = True
    mnt = mist_mat.node_tree
    mnt.nodes.clear()
    mout = mnt.nodes.new("ShaderNodeOutputMaterial")
    mvol = mnt.nodes.new("ShaderNodeVolumePrincipled")
    mvol.inputs["Color"].default_value = (0.98, 0.72, 0.48, 1.0)
    mvol.inputs["Anisotropy"].default_value = 0.62
    mnt.links.new(mvol.outputs["Volume"], mout.inputs["Volume"])

    geom = mnt.nodes.new("ShaderNodeNewGeometry")
    sep_pos = mnt.nodes.new("ShaderNodeSeparateXYZ")
    mnt.links.new(geom.outputs["Position"], sep_pos.inputs["Vector"])

    # Height-based fog falloff: misty deep in valley (-50m), completely clear above Z=1.5m
    h_map = mnt.nodes.new("ShaderNodeMapRange")
    h_map.inputs["From Min"].default_value = -50.0
    h_map.inputs["From Max"].default_value = 1.5
    h_map.inputs["To Min"].default_value = 0.0045
    h_map.inputs["To Max"].default_value = 0.0
    h_map.interpolation_type = "SMOOTHERSTEP"
    mnt.links.new(sep_pos.outputs["Z"], h_map.inputs["Value"])

    # Subtle mist wisps
    m_noise = mnt.nodes.new("ShaderNodeTexNoise")
    m_noise.inputs["Scale"].default_value = 0.018
    m_noise.inputs["Detail"].default_value = 3.0
    mnt.links.new(geom.outputs["Position"], m_noise.inputs["Vector"])

    n_map = mnt.nodes.new("ShaderNodeMapRange")
    n_map.inputs["From Min"].default_value = 0.25
    n_map.inputs["From Max"].default_value = 0.80
    n_map.inputs["To Min"].default_value = 0.45
    n_map.inputs["To Max"].default_value = 1.35
    mnt.links.new(m_noise.outputs["Fac"], n_map.inputs["Value"])

    dens_mul = mnt.nodes.new("ShaderNodeMath")
    dens_mul.operation = "MULTIPLY"
    mnt.links.new(h_map.outputs["Result"], dens_mul.inputs[0])
    mnt.links.new(n_map.outputs["Result"], dens_mul.inputs[1])
    mnt.links.new(dens_mul.outputs["Value"], mvol.inputs["Density"])

    mist_obj.data.materials.append(mist_mat)
    # Keep mist volume non-intrusive in solid viewport
    mist_obj.display_type = "WIRE"

    return sun_obj, mist_obj


def setup_compositor_and_color():
    """Configure AgX filmic color management and Blender 5.3 compositor glow/lens polish."""
    scene = bpy.context.scene
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.0

    nt = bpy.data.node_groups.get("MainCompositor") or bpy.data.node_groups.new(
        "MainCompositor", "CompositorNodeTree"
    )
    nt.nodes.clear()
    # Ensure output socket exists on NodeGroupOutput
    has_img_out = any(s.name == "Image" and s.in_out == "OUTPUT" for s in nt.interface.items_tree)
    if not has_img_out:
        nt.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")

    scene.compositing_node_group = nt
    rl = nt.nodes.new("CompositorNodeRLayers")

    glare = nt.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = "Fog Glow"
    glare.inputs["Threshold"].default_value = 1.15
    glare.inputs["Strength"].default_value = 0.28
    glare.inputs["Size"].default_value = 0.65

    lens = nt.nodes.new("CompositorNodeLensdist")
    lens.inputs["Distortion"].default_value = -0.006
    lens.inputs["Dispersion"].default_value = 0.003

    out = nt.nodes.new("NodeGroupOutput")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], lens.inputs["Image"])
    nt.links.new(lens.outputs["Image"], out.inputs["Image"])


def _create_tracked_camera(name, col, lens_mm, fstop=None, dof_target=None):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens_mm
    cam_data.clip_start = 0.2
    cam_data.clip_end = 2500.0
    if fstop is not None:
        cam_data.dof.use_dof = True
        cam_data.dof.aperture_fstop = fstop
        if dof_target is not None:
            cam_data.dof.focus_object = dof_target

    cam_obj = bpy.data.objects.new(name, cam_data)
    col.objects.link(cam_obj)

    target = bpy.data.objects.new(f"{name}_Target", None)
    target.empty_display_type = "SPHERE"
    target.empty_display_size = 0.35
    col.objects.link(target)

    cns = cam_obj.constraints.new(type="TRACK_TO")
    cns.target = target
    cns.track_axis = "TRACK_NEGATIVE_Z"
    cns.up_axis = "UP_Y"
    return cam_obj, target


def build_cinematic_cameras(road, lead_rig, chase_rig):
    """Build 4 animated cinematic cameras with timeline marker cuts across the 8s sequence."""
    scene = bpy.context.scene
    col_cam = get_or_create_collection("08_Cameras")

    cam1, tgt1 = _create_tracked_camera("Cam_01_WideEstablishing", col_cam, lens_mm=28.0)
    cam2, tgt2 = _create_tracked_camera("Cam_02_LowChaseHero", col_cam, lens_mm=26.0)
    cam3, tgt3 = _create_tracked_camera(
        "Cam_03_ApexRoadsidePan", col_cam, lens_mm=34.0, fstop=3.5, dof_target=lead_rig["root"]
    )
    cam4, tgt4 = _create_tracked_camera(
        "Cam_04_FrontHeroExit", col_cam, lens_mm=35.0, fstop=4.0, dof_target=lead_rig["root"]
    )

    f_start = config.FRAME_START
    f_end = config.FRAME_END
    n_frames = f_end - f_start + 1

    # Elevated outer-berm apex jib overlooking both cars sweeping through the hairpin
    apex_info = road.sample(216.0)
    apex_cam_base = apex_info["pos"] + apex_info["right"] * 8.4 + apex_info["up"] * 3.35

    for frame in range(f_start, f_end + 1):
        t_norm = (frame - f_start) / float(max(1, n_frames - 1))
        d_lead, lat_lead, _, _, _, _, _ = evaluate_car_motion(t_norm, is_lead=True)
        d_chase, lat_chase, _, _, _, _, _ = evaluate_car_motion(t_norm, is_lead=False)

        info_lead = road.sample(d_lead)
        info_chase = road.sample(d_chase)
        p_lead = info_lead["pos"] + info_lead["right"] * lat_lead + info_lead["up"] * 0.65
        p_chase = info_chase["pos"] + info_chase["right"] * lat_chase + info_chase["up"] * 0.65
        p_mid = p_lead.lerp(p_chase, 0.48)

        # Shot 1 (Frames 1..48): Sweeping drone descent revealing pine-lined pass & sunlit valley
        t1 = smoothstep(0.0, 0.26, t_norm)
        drone_info = road.sample(d_chase - 13.0 + 4.5 * t1)
        cam1.location = (
            drone_info["pos"]
            + drone_info["right"] * (8.5 - 2.0 * t1)
            + drone_info["up"] * (16.5 - 6.0 * t1)
        )
        tgt1.location = p_lead.lerp(p_mid, 0.35) + mathutils.Vector((0.0, 0.0, 0.4))

        # Shot 2 (Frames 49..104): Offset chase cam clear of tire smoke framing BOTH drifting cars
        t2 = smoothstep(0.24, 0.56, t_norm)
        chase_cam_info = road.sample(d_chase - 5.9 + 0.4 * math.sin(t2 * math.pi))
        cam2.location = (
            chase_cam_info["pos"]
            + chase_cam_info["right"] * (lat_chase + 3.65 - 0.55 * t2)
            + chase_cam_info["up"] * (2.05 + 0.12 * math.sin(t2 * math.pi))
        )
        tgt2.location = p_chase.lerp(p_lead, 0.72) + mathutils.Vector((0.0, 0.0, 0.22))

        # Shot 3 (Frames 105..148): Elevated apex jib capturing both cars staggered around the bend
        t3 = smoothstep(0.54, 0.78, t_norm)
        cam3.location = apex_cam_base + apex_info["tangent"] * (-1.4 + 2.2 * t3)
        tgt3.location = p_mid + mathutils.Vector((0.0, 0.0, 0.2))

        # Shot 4 (Frames 149..192): Low front rolling rig ahead of pack looking back into golden valley
        t4 = smoothstep(0.76, 1.0, t_norm)
        front_info = road.sample(d_lead + 11.0 - 1.0 * t4)
        cam4.location = (
            front_info["pos"]
            + front_info["right"] * (-1.15 + 1.15 * t4)
            + front_info["up"] * (0.88 + 0.14 * t4)
        )
        tgt4.location = p_lead.lerp(p_chase, 0.42) + mathutils.Vector((0.0, 0.0, 0.25))

        for o in (cam1, tgt1, cam2, tgt2, cam3, tgt3, cam4, tgt4):
            o.keyframe_insert(data_path="location", frame=frame)

    # Timeline markers for automatic multi-camera editing
    scene.timeline_markers.clear()
    cam_map = {
        "Cam_01_WideEstablishing": cam1,
        "Cam_02_LowChaseHero": cam2,
        "Cam_03_ApexRoadsidePan": cam3,
        "Cam_04_FrontHeroExit": cam4,
    }
    for f_cut, _, cname in config.CAMERA_CUTS:
        m = scene.timeline_markers.new(f"Cut_{cname}", frame=f_cut)
        m.camera = cam_map[cname]

    scene.camera = cam1
    return cam_map
