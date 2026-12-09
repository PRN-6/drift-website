"""Car import, scale normalization, wheel/steer rigging, shader upgrades, tandem drift & tire smoke."""

import math
import random
import bpy
import mathutils

from . import config
from .road_math import smoothstep
from .terrain_road import get_or_create_collection


def _move_hierarchy_to_collection(objs, target_col):
    for o in objs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        if o.name not in target_col.objects:
            target_col.objects.link(o)


def _enhance_lbworks_materials(materials):
    """Upgrade 2017 LB-Works GT-R materials for rich automotive clearcoat, glass, and glowing lights."""
    for mat in materials:
        if mat.node_tree is None:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        n = mat.name

        if "PaintA" in n or "Coloured_Material" in n:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.035
            bsdf.inputs["Coat IOR"].default_value = 1.55
            bsdf.inputs["Roughness"].default_value = 0.20
            bsdf.inputs["Metallic"].default_value = 0.35
        elif "Carbon1" in n:
            bsdf.inputs["Coat Weight"].default_value = 0.75
            bsdf.inputs["Coat Roughness"].default_value = 0.07
        elif "red_galass" in n:
            bsdf.inputs["Base Color"].default_value = (0.75, 0.015, 0.015, 1.0)
            bsdf.inputs["Emission Color"].default_value = (1.0, 0.035, 0.02, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 6.5
            bsdf.inputs["Roughness"].default_value = 0.08
            bsdf.inputs["Alpha"].default_value = 0.88
            bsdf.inputs["Transmission Weight"].default_value = 0.25
        elif "LightC" in n:
            bsdf.inputs["Emission Strength"].default_value = 7.5
        elif "WindowA" in n:
            bsdf.inputs["Roughness"].default_value = 0.04
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.02
            bsdf.inputs["IOR"].default_value = 1.52
            bsdf.inputs["Transmission Weight"].default_value = 0.45
            if not bsdf.inputs["Alpha"].is_linked:
                bsdf.inputs["Alpha"].default_value = 0.55
        elif "Light_glass" in n:
            bsdf.inputs["Roughness"].default_value = 0.03
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Transmission Weight"].default_value = 0.85
            bsdf.inputs["Alpha"].default_value = 0.35


def _enhance_gt1_materials(materials):
    """Upgrade 2011 GT-R GT1 #22 materials for realistic satin race livery, glass, and glowing lights."""
    for mat in materials:
        if mat.node_tree is None:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        n = mat.name

        if "mm_ext1" in n:
            bsdf.inputs["Coat Weight"].default_value = 0.85
            bsdf.inputs["Coat Roughness"].default_value = 0.08
            bsdf.inputs["Roughness"].default_value = 0.28
        elif "carbon" in n.lower():
            bsdf.inputs["Coat Weight"].default_value = 0.65
            bsdf.inputs["Coat Roughness"].default_value = 0.09
        elif "Emiss_G" in n or "material_23" in n:
            bsdf.inputs["Emission Strength"].default_value = 7.5
        elif "mm_windows1" in n:
            bsdf.inputs["Base Color"].default_value = (0.04, 0.045, 0.05, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.04
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.02
            bsdf.inputs["Alpha"].default_value = 0.52
            bsdf.inputs["Transmission Weight"].default_value = 0.55
        elif "Light_glass1" in n:
            bsdf.inputs["Base Color"].default_value = (0.70, 0.02, 0.02, 1.0)
            bsdf.inputs["Emission Color"].default_value = (1.0, 0.03, 0.02, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 5.0
            bsdf.inputs["Roughness"].default_value = 0.08
        elif "Light_glass" in n:
            bsdf.inputs["Roughness"].default_value = 0.03
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Alpha"].default_value = 0.30


def _reparent_keep_world(obj, new_parent):
    mw = obj.matrix_world.copy()
    obj.parent = new_parent
    obj.matrix_parent_inverse = new_parent.matrix_world.inverted()
    obj.matrix_world = mw


def _add_car_lights(body_pivot, col, prefix):
    """Attach subtle headlights and red rear glow bounce lights to a car body."""
    lights = []
    # Dual warm-white Xenon headlights (facing -Y, angled slightly down)
    for side_lbl, x_off in [("L", 0.68), ("R", -0.68)]:
        ldata = bpy.data.lights.new(f"{prefix}_Headlight_{side_lbl}", type="SPOT")
        ldata.energy = 650.0
        ldata.color = (1.0, 0.95, 0.86)
        ldata.spot_size = math.radians(34.0)
        ldata.spot_blend = 0.50
        ldata.shadow_soft_size = 0.08
        lobj = bpy.data.objects.new(f"{prefix}_Headlight_{side_lbl}", ldata)
        col.objects.link(lobj)
        lobj.parent = body_pivot
        lobj.location = (x_off, -2.18, 0.66)
        # Aim forward (-Y) with gentle 3.5 deg low-beam dip so tires keep grounded contact shadow
        lobj.rotation_euler = (math.radians(86.5), 0.0, 0.0)
        lights.append(lobj)

    # Rear taillight red rim bounce
    tdata = bpy.data.lights.new(f"{prefix}_TaillightGlow", type="AREA")
    tdata.energy = 45.0
    tdata.color = (1.0, 0.05, 0.03)
    tdata.shape = "RECTANGLE"
    tdata.size = 1.35
    tdata.size_y = 0.18
    tobj = bpy.data.objects.new(f"{prefix}_TaillightGlow", tdata)
    col.objects.link(tobj)
    tobj.parent = body_pivot
    tobj.location = (0.0, 2.38, 0.78)
    tobj.rotation_euler = (math.radians(-78.0), 0.0, 0.0)
    lights.append(tobj)
    return lights


def _build_wheel_rig(car_root, body_pivot, col, wheel_specs, prefix):
    """Create Steer_Pivot + Spin_Pivot empties so wheels spin true without wobble and calipers steer cleanly.

    wheel_specs: dict of corner -> {
        "spin_objs": [object_names],
        "caliper_objs": [object_names],
        "steerable": bool,
        "center_override": optional Vector (in car_root space)
    }
    """
    rig_wheels = {}
    car_inv = car_root.matrix_world.inverted()

    for corner, spec in wheel_specs.items():
        spin_targets = [bpy.data.objects[n] for n in spec["spin_objs"] if n in bpy.data.objects]
        caliper_targets = [bpy.data.objects[n] for n in spec["caliper_objs"] if n in bpy.data.objects]
        if not spin_targets:
            continue

        # Compute true geometric wheel center in car_root local space from mesh bounding boxes
        bmin = mathutils.Vector((1e9, 1e9, 1e9))
        bmax = mathutils.Vector((-1e9, -1e9, -1e9))
        for st in spin_targets:
            for obj in [st] + list(st.children_recursive):
                if obj.type == "MESH":
                    for c in obj.bound_box:
                        wc = car_inv @ (obj.matrix_world @ mathutils.Vector(c))
                        for k in range(3):
                            bmin[k] = min(bmin[k], wc[k])
                            bmax[k] = max(bmax[k], wc[k])
        center_local = (bmin + bmax) * 0.5
        radius_m = (bmax.z - bmin.z) * 0.5

        # Steer pivot aligned cleanly with car_root (+X left, +Y rear, +Z up)
        steer_pivot = bpy.data.objects.new(f"{prefix}_Steer_{corner}", None)
        steer_pivot.empty_display_type = "ARROWS"
        steer_pivot.empty_display_size = 0.25
        col.objects.link(steer_pivot)
        steer_pivot.parent = car_root
        steer_pivot.location = center_local
        steer_pivot.rotation_mode = "XYZ"
        steer_pivot.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()

        # Parent calipers directly under steer_pivot (they steer, never spin)
        for cal in caliper_targets:
            _reparent_keep_world(cal, steer_pivot)

        # Spin pivot matches first spin target's world orientation so cambered wheels spin with zero wobble
        spin_ref = spin_targets[0]
        spin_pivot = bpy.data.objects.new(f"{prefix}_Spin_{corner}", None)
        spin_pivot.empty_display_type = "CIRCLE"
        spin_pivot.empty_display_size = 0.22
        col.objects.link(spin_pivot)

        # Place spin_pivot at steer_pivot location, preserving spin_ref's axle orientation
        ref_rot_local = (steer_pivot.matrix_world.inverted() @ spin_ref.matrix_world).to_quaternion()
        spin_pivot.parent = steer_pivot
        spin_pivot.location = (0.0, 0.0, 0.0)
        spin_pivot.rotation_mode = "XYZ"
        # Insert an intermediate camber holder if spin_ref is cambered/flipped so Spin_Pivot spins cleanly around X
        camber_pivot = bpy.data.objects.new(f"{prefix}_AxleAlign_{corner}", None)
        col.objects.link(camber_pivot)
        camber_pivot.parent = steer_pivot
        camber_pivot.location = (0.0, 0.0, 0.0)
        camber_pivot.rotation_mode = "QUATERNION"
        camber_pivot.rotation_quaternion = ref_rot_local
        bpy.context.view_layer.update()

        spin_pivot.parent = camber_pivot
        spin_pivot.location = (0.0, 0.0, 0.0)
        spin_pivot.rotation_mode = "XYZ"
        spin_pivot.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()

        # Check spin sign: does spin_pivot local +X align with car_root +X (left)?
        sp_x_in_car = (car_inv.to_3x3() @ spin_pivot.matrix_world.to_3x3() @ mathutils.Vector((1.0, 0.0, 0.0))).normalized()
        spin_sign = 1.0 if sp_x_in_car.x >= 0.0 else -1.0

        for st in spin_targets:
            _reparent_keep_world(st, spin_pivot)

        rig_wheels[corner] = {
            "steer_pivot": steer_pivot,
            "spin_pivot": spin_pivot,
            "steerable": spec["steerable"],
            "radius": radius_m,
            "spin_sign": spin_sign,
            "rear_pos_local": center_local.copy(),
        }

    return rig_wheels


def import_and_rig_car(glb_path, name, col_name, is_lbworks=True):
    """Import GLB car, normalize to 1:1 meters flush on Z=0, enhance materials, and build steering/spin rig."""
    col = get_or_create_collection(col_name)
    before_objs = set(bpy.data.objects)
    before_mats = set(bpy.data.materials)

    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported_objs = [o for o in bpy.data.objects if o not in before_objs]
    imported_mats = [m for m in bpy.data.materials if m not in before_mats]
    _move_hierarchy_to_collection(imported_objs, col)

    if is_lbworks:
        _enhance_lbworks_materials(imported_mats)
    else:
        _enhance_gt1_materials(imported_mats)

    # Create clean Car Root (car sits at Z=0 ground plane, facing -Y)
    car_root = bpy.data.objects.new(f"{name}_Root", None)
    car_root.empty_display_type = "PLAIN_AXES"
    car_root.empty_display_size = 1.2
    col.objects.link(car_root)

    body_pivot = bpy.data.objects.new(f"{name}_BodySuspension", None)
    col.objects.link(body_pivot)
    body_pivot.parent = car_root
    body_pivot.rotation_mode = "XYZ"

    # Temporary scale holder at 100x to ground car precisely
    top_roots = [o for o in imported_objs if o.parent is None]
    for r in top_roots:
        r.parent = body_pivot
        r.scale = (r.scale[0] * 100.0, r.scale[1] * 100.0, r.scale[2] * 100.0)
    bpy.context.view_layer.update()

    # Measure bottom-most vertex Z across all wheel/tyre meshes to flush tires to Z=0
    min_z = 1e9
    for o in imported_objs:
        if o.type == "MESH":
            for c in o.bound_box:
                wc = o.matrix_world @ mathutils.Vector(c)
                min_z = min(min_z, wc.z)

    # Shift imported roots inside body_pivot so tire bottoms press cleanly into asphalt
    for r in top_roots:
        r.location.z -= (min_z + 0.012)
    bpy.context.view_layer.update()

    if is_lbworks:
        wheel_specs = {
            "FL": {"spin_objs": ["3DWheel Front L"], "caliper_objs": ["Calliper Front L"], "steerable": True},
            "FR": {"spin_objs": ["3DWheel Front R"], "caliper_objs": ["Calliper Front R"], "steerable": True},
            "RL": {"spin_objs": ["3DWheel Rear L"], "caliper_objs": ["Calliper Rear L"], "steerable": False},
            "RR": {"spin_objs": ["3DWheel Rear R"], "caliper_objs": ["Calliper Rear R"], "steerable": False},
        }
    else:
        wheel_specs = {
            "FL": {
                "spin_objs": [
                    "SUMO:LOD_A_WHEEL_mm_wheel_Mesh_324_VehicleExterior_mm_wheel_008",
                    "SUMO:LOD_A_TYRE_mm_tyre_Mesh_321_VehicleExterior_mm_tyre_008",
                    "SUMO:LOD_A_ROTOR_mm_rotor_Mesh_320_VehicleExterior_mm_rotor_008",
                ],
                "caliper_objs": ["SUMO:LOD_A_BRAKE_CALIPER_FRONT_LEFT_mm_misc_Mesh_310_VehicleExterior_mm_misc_008"],
                "steerable": True,
            },
            "FR": {
                "spin_objs": [
                    "LOD_A_WHEEL_mm_wheel_Mesh_324_VehicleExterior_mm_wheel_008",
                    "LOD_A_TYRE_mm_tyre_Mesh_321_VehicleExterior_mm_tyre_008______",
                    "LOD_A_ROTOR_mm_rotor_Mesh_320_VehicleExterior_mm_rotor_008",
                ],
                "caliper_objs": ["SUMO:LOD_A_BRAKE_CALIPER_FRONT_RIGHT_mm_misc_Mesh_311_VehicleExterior_mm_misc_008"],
                "steerable": True,
            },
            "RL": {
                "spin_objs": [
                    "LOD_A_WHEEL_mm_wheel_Mesh_324_VehicleExterior_mm_wheel_009",
                    "LOD_A_TYRE_mm_tyre_Mesh_321_VehicleExterior_mm_tyre_008",
                    "LOD_A_ROTOR_mm_rotor_Mesh_320_VehicleExterior_mm_rotor_009",
                ],
                "caliper_objs": ["SUMO:LOD_A_BRAKE_CALIPER_REAR_LEFT_mm_misc_Mesh_312_VehicleExterior_mm_misc_008"],
                "steerable": False,
            },
            "RR": {
                "spin_objs": [
                    "LOD_A_WHEEL_mm_wheel_Mesh_324_VehicleExterior_mm_wheel_010",
                    "LOD_A_TYRE_mm_tyre_Mesh_321_VehicleExterior_mm_tyre_008______1",
                    "LOD_A_ROTOR_mm_rotor_Mesh_320_VehicleExterior_mm_rotor_010",
                ],
                "caliper_objs": ["SUMO:LOD_A_BRAKE_CALIPER_REAR_RIGHT_mm_misc_Mesh_313_VehicleExterior_mm_misc_008"],
                "steerable": False,
            },
        }

    rig_wheels = _build_wheel_rig(car_root, body_pivot, col, wheel_specs, name)
    _add_car_lights(body_pivot, col, name)

    return {
        "name": name,
        "collection": col,
        "root": car_root,
        "body": body_pivot,
        "wheels": rig_wheels,
    }


# ---------------------------------------------------------------------------
# Tandem Drift Choreography & Volumetric Tire Smoke
# ---------------------------------------------------------------------------

def evaluate_car_motion(t_norm, is_lead=True):
    """Return (dist_m, lateral_m, drift_yaw_rad, steer_rad, body_roll_rad, body_pitch_rad, smoke_intensity).

    Choreography over 8 seconds (t_norm in [0, 1]):
      0.00..0.22: High-speed S-entry setup, slight right-to-left weight transfer
      0.22..0.78: Deep tandem left-hand drift around alpine hairpin switchback
      0.78..1.00: Powering out of hairpin in tight staggered tandem toward sunset
    """
    # Slightly varied speed curve (braking slightly into hairpin, accelerating hard out)
    dist_span = config.LEAD_END_DIST - config.LEAD_START_DIST
    s_curve = t_norm + 0.028 * math.sin(t_norm * math.pi * 2.0)
    base_dist = config.LEAD_START_DIST + dist_span * s_curve

    if is_lead:
        dist_m = base_dist
        # Lateral racing line: outside right -> clip left apex -> swing wide on exit
        lat_entry = 1.45 * math.cos(t_norm * math.pi * 1.1)
        lat_apex = -2.25 * math.exp(-((t_norm - 0.52) ** 2) / 0.045)
        lat_exit = 0.85 * smoothstep(0.68, 0.98, t_norm)
        lat_m = lat_entry + lat_apex + lat_exit

        # Drift slip angle (positive = nose angled left into hairpin, tail out right)
        initiate = smoothstep(0.14, 0.30, t_norm)
        release = 1.0 - 0.86 * smoothstep(0.76, 0.97, t_norm)
        # Subtle right flick at start (Scandinavian flick) before snapping left!
        flick = -0.10 * math.exp(-((t_norm - 0.12) ** 2) / 0.004)
        drift_yaw = flick + math.radians(33.5) * initiate * release
        smoke = initiate * (1.0 - 0.65 * smoothstep(0.80, 0.98, t_norm))
    else:
        # Chase car (2011 GT1) closes the gap mid-corner and runs side-by-side at exit!
        gap = config.CHASE_GAP_METERS - 2.6 * smoothstep(0.45, 0.95, t_norm)
        dist_m = base_dist - gap
        # Chase car tracks slightly wider / outside door-to-door line
        lat_entry = 0.65 * math.cos(t_norm * math.pi * 1.1)
        lat_apex = -0.35 * math.exp(-((t_norm - 0.56) ** 2) / 0.055)
        lat_exit = -1.65 * smoothstep(0.68, 0.98, t_norm)
        lat_m = lat_entry + lat_apex + lat_exit

        initiate = smoothstep(0.18, 0.34, t_norm)
        release = 1.0 - 0.88 * smoothstep(0.78, 0.98, t_norm)
        flick = -0.08 * math.exp(-((t_norm - 0.15) ** 2) / 0.004)
        drift_yaw = flick + math.radians(30.5) * initiate * release
        smoke = initiate * (1.0 - 0.70 * smoothstep(0.82, 0.99, t_norm))

    # Opposite-lock counter-steer (negative Z rotation steers front wheels right)
    steer_rad = -0.78 * drift_yaw
    # Body roll outward (positive Y local roll leans right side down during left drift)
    body_roll = 0.085 * drift_yaw
    # Slight nose dive at initiation, rear squat on exit acceleration
    body_pitch = -0.012 * math.exp(-((t_norm - 0.22) ** 2) / 0.008) + 0.018 * smoothstep(0.65, 0.95, t_norm)
    return dist_m, lat_m, drift_yaw, steer_rad, body_roll, body_pitch, smoke


def _car_world_matrix(road, dist_m, lat_m, drift_yaw_rad):
    """Compute world 4x4 transform matrix for a car resting flush on banked road surface."""
    info = road.sample(dist_m)
    crown = 0.025 * max(0.0, 1.0 - abs(lat_m) / (config.ROAD_WIDTH * 0.5))
    pos = info["pos"] + info["right"] * lat_m + info["up"] * crown

    # Base alignment: car -Y = tangent, +X = -right, +Z = up
    base_rot3 = mathutils.Matrix((-info["right"], -info["tangent"], info["up"])).transposed()
    yaw_mat = mathutils.Matrix.Rotation(drift_yaw_rad, 3, "Z")
    mat4 = (base_rot3 @ yaw_mat).to_4x4()
    mat4.translation = pos
    return mat4


def animate_tandem_drift(road, lead_rig, chase_rig):
    """Bake smooth keyframe animation for both cars, wheels, counter-steering, and suspension."""
    f_start = config.FRAME_START
    f_end = config.FRAME_END
    n_frames = f_end - f_start + 1

    # Track cumulative distance for physically accurate wheel spin
    prev_pos = {lead_rig["name"]: None, chase_rig["name"]: None}
    spin_dist = {lead_rig["name"]: 0.0, chase_rig["name"]: 0.0}
    rear_tire_trails = []  # Store (frame, world_pos, smoke_intensity) for tire smoke

    for frame in range(f_start, f_end + 1):
        t_norm = (frame - f_start) / float(max(1, n_frames - 1))
        for rig, is_lead in [(lead_rig, True), (chase_rig, False)]:
            dist_m, lat_m, drift_yaw, steer_rad, roll, pitch, smoke = evaluate_car_motion(t_norm, is_lead)
            car_mat = _car_world_matrix(road, dist_m, lat_m, drift_yaw)
            car_pos = car_mat.translation.copy()

            if prev_pos[rig["name"]] is not None:
                step_d = (car_pos - prev_pos[rig["name"]]).length
                # Rear wheels spin faster (wheelspin!) during drift
                wheelspin_mult = 1.0 + 0.55 * smoke
                spin_dist[rig["name"]] += step_d * wheelspin_mult
            prev_pos[rig["name"]] = car_pos

            root = rig["root"]
            root.rotation_mode = "XYZ"
            root.location = car_pos
            root.rotation_euler = car_mat.to_euler("XYZ")
            root.keyframe_insert(data_path="location", frame=frame)
            root.keyframe_insert(data_path="rotation_euler", frame=frame)

            body = rig["body"]
            body.rotation_euler = (pitch, roll, 0.0)
            body.keyframe_insert(data_path="rotation_euler", frame=frame)

            for corner, wdata in rig["wheels"].items():
                sp = wdata["steer_pivot"]
                if wdata["steerable"]:
                    sp.rotation_euler = (0.0, 0.0, steer_rad)
                    sp.keyframe_insert(data_path="rotation_euler", frame=frame)

                spin_p = wdata["spin_pivot"]
                theta = (spin_dist[rig["name"]] / max(0.25, wdata["radius"])) * wdata["spin_sign"]
                spin_p.rotation_euler = (theta, 0.0, 0.0)
                spin_p.keyframe_insert(data_path="rotation_euler", frame=frame)

                # Record rear tire world locations every 3 frames for smoke puffs
                if corner in ("RL", "RR") and frame % 3 == 1 and smoke > 0.08:
                    wpos = car_mat @ mathutils.Vector((
                        wdata["rear_pos_local"].x,
                        wdata["rear_pos_local"].y + 0.25,
                        0.28,
                    ))
                    rear_tire_trails.append((frame, wpos, smoke))

    return rear_tire_trails


def _create_drift_smoke_material():
    """Soft volumetric tire smoke shader with spherical falloff and wispy 3D noise."""
    mat = bpy.data.materials.get("Mat_DriftTireSmoke")
    if mat is None:
        mat = bpy.data.materials.new("Mat_DriftTireSmoke")
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Color"].default_value = (0.88, 0.85, 0.82, 1.0)
    vol.inputs["Anisotropy"].default_value = 0.35
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])

    # Object coords (-1..+1 inside unit sphere)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vlen = nt.nodes.new("ShaderNodeVectorMath")
    vlen.operation = "LENGTH"
    nt.links.new(tc.outputs["Object"], vlen.inputs[0])

    # Smooth radial falloff: 1 at center, 0 at r >= 0.95
    falloff = nt.nodes.new("ShaderNodeMapRange")
    falloff.inputs["From Min"].default_value = 0.15
    falloff.inputs["From Max"].default_value = 0.95
    falloff.inputs["To Min"].default_value = 1.0
    falloff.inputs["To Max"].default_value = 0.0
    falloff.interpolation_type = "SMOOTHERSTEP"
    nt.links.new(vlen.outputs["Value"], falloff.inputs["Value"])

    # Wispy 3D turbulent noise
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.6
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    noise_ramp = nt.nodes.new("ShaderNodeMapRange")
    noise_ramp.inputs["From Min"].default_value = 0.36
    noise_ramp.inputs["From Max"].default_value = 0.78
    noise_ramp.inputs["To Min"].default_value = 0.0
    noise_ramp.inputs["To Max"].default_value = 1.0
    nt.links.new(noise.outputs["Fac"], noise_ramp.inputs["Value"])

    mul_dens = nt.nodes.new("ShaderNodeMath")
    mul_dens.operation = "MULTIPLY"
    nt.links.new(falloff.outputs["Result"], mul_dens.inputs[0])
    nt.links.new(noise_ramp.outputs["Result"], mul_dens.inputs[1])

    # Read object custom property 'smoke_opacity' via Attribute node if desired, or scale softly
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_type = "OBJECT"
    attr.attribute_name = "smoke_density"

    final_dens = nt.nodes.new("ShaderNodeMath")
    final_dens.operation = "MULTIPLY"
    nt.links.new(mul_dens.outputs["Value"], final_dens.inputs[0])
    nt.links.new(attr.outputs["Fac"], final_dens.inputs[1])
    nt.links.new(final_dens.outputs["Value"], vol.inputs["Density"])

    return mat


def build_drift_smoke_fx(rear_tire_trails):
    """Create animated expanding volumetric smoke puffs along rear tire drift trajectories."""
    col_fx = get_or_create_collection("06_Drift_Smoke_FX")
    mat_smoke = _create_drift_smoke_material()

    # Shared low-poly icosphere mesh (unit radius = 1.0) for fast volumetric bounds
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=(0, 0, 0))
    proto_obj = bpy.context.active_object
    smoke_mesh = proto_obj.data
    smoke_mesh.name = "Mesh_DriftSmokePuff"
    smoke_mesh.materials.append(mat_smoke)
    bpy.data.objects.remove(proto_obj, do_unlink=True)

    rng = random.Random(777)
    life_frames = 34
    for idx, (spawn_f, pos, intensity) in enumerate(rear_tire_trails):
        obj = bpy.data.objects.new(f"SmokePuff_{idx:03d}", smoke_mesh)
        col_fx.objects.link(obj)
        obj.rotation_euler = (rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28))

        # Subtle upward & cross-valley drift over puff lifetime
        drift_vec = mathutils.Vector((rng.uniform(0.2, 0.8), rng.uniform(-0.3, 0.3), rng.uniform(0.75, 1.35)))
        base_scale = rng.uniform(0.32, 0.48)
        end_scale = rng.uniform(1.45, 2.15)
        peak_dens = 1.95 * intensity * rng.uniform(0.85, 1.2)

        # Hide before spawn, expand & fade smoothly over life_frames
        obj["smoke_density"] = 0.0
        if spawn_f > config.FRAME_START:
            obj.scale = (0.01, 0.01, 0.01)
            obj.location = pos
            obj.keyframe_insert(data_path="scale", frame=max(config.FRAME_START, spawn_f - 1))
            obj.keyframe_insert(data_path="location", frame=max(config.FRAME_START, spawn_f - 1))
            obj.keyframe_insert(data_path='["smoke_density"]', frame=max(config.FRAME_START, spawn_f - 1))

        obj.location = pos
        obj.scale = (base_scale, base_scale, base_scale)
        obj["smoke_density"] = peak_dens * 0.65
        obj.keyframe_insert(data_path="location", frame=spawn_f)
        obj.keyframe_insert(data_path="scale", frame=spawn_f)
        obj.keyframe_insert(data_path='["smoke_density"]', frame=spawn_f)

        f_mid = spawn_f + 6
        obj.location = pos + drift_vec * 0.25
        obj.scale = (base_scale * 1.65, base_scale * 1.65, base_scale * 1.55)
        obj["smoke_density"] = peak_dens
        obj.keyframe_insert(data_path="location", frame=f_mid)
        obj.keyframe_insert(data_path="scale", frame=f_mid)
        obj.keyframe_insert(data_path='["smoke_density"]', frame=f_mid)

        f_end = spawn_f + life_frames
        obj.location = pos + drift_vec
        obj.scale = (end_scale, end_scale, end_scale * 0.88)
        obj["smoke_density"] = 0.0
        obj.keyframe_insert(data_path="location", frame=f_end)
        obj.keyframe_insert(data_path="scale", frame=f_end)
        obj.keyframe_insert(data_path='["smoke_density"]', frame=f_end)

    return len(rear_tire_trails)
