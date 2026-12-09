r"""Export web-ready Three.js assets (mountain_pass_env.glb + scene_track.json) from mountain_drift_part1.blend.

Usage:
  blender.exe --background d:\projects\drift-website\mountain_drift_part1.blend --python d:\projects\drift-website\blender_scene\export_web.py
"""

import json
import math
import os
import shutil
import sys
import bpy
import mathutils

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(THIS_DIR)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from blender_scene import config
from blender_scene.car_rig import evaluate_car_motion
from blender_scene.road_math import RoadSampler, fbm_2d, ridged_fbm_2d, smoothstep


def _to_gltf(v):
    """Convert Blender Z-up vector (x, y, z) to GLTF/Three.js Y-up [x, z, -y]."""
    return [round(float(v.x), 5), round(float(v.z), 5), round(float(-v.y), 5)]


def _set_vertex_color_material(mat_name, roughness=0.88, metallic=0.0, specular=0.25, emissive=None, emissive_strength=0.0):
    """Create/overwrite a GLTF-friendly Principled BSDF reading vertex color attribute 'Col'."""
    mat = bpy.data.materials.get(mat_name) or bpy.data.materials.new(mat_name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Specular IOR Level"].default_value = specular
    if emissive is not None and emissive_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emissive
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _ensure_color_attr(mesh, name="Col"):
    if name in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[name])
    attr = mesh.color_attributes.new(name=name, type="BYTE_COLOR", domain="CORNER")
    mesh.color_attributes.active_color = attr
    return attr


def _bake_terrain_vertex_colors():
    """Bake slope + ridged granite rock vs alpine moss/grass colors onto terrain meshes."""
    mat = _set_vertex_color_material("Mat_AlpineTerrain", roughness=0.92, metallic=0.0, specular=0.18)
    for obj_name in ("Terrain_MountainPass", "Terrain_DistantAlpinePeaks"):
        obj = bpy.data.objects.get(obj_name)
        if not obj or obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.materials.clear()
        mesh.materials.append(mat)

        # Ensure vertex normals are up-to-date
        verts = mesh.vertices
        attr = _ensure_color_attr(mesh, "Col")
        # Compute per-vertex RGBA once then copy to face loop corners
        v_colors = [None] * len(verts)
        for i, v in enumerate(verts):
            co = obj.matrix_world @ v.co
            nz = v.normal.z
            n_macro = fbm_2d(co.x * 0.075, co.y * 0.075, octaves=4) * 0.5 + 0.5
            n_mid = fbm_2d(co.x * 0.35 + 4.1, co.y * 0.35 - 2.2, octaves=3) * 0.5 + 0.5
            r_vor = ridged_fbm_2d(co.x * 0.16, co.y * 0.16, octaves=3)

            perturb = nz + (n_macro - 0.5) * 0.24
            grass_t = smoothstep(0.76, 0.94, perturb)

            # Rock color (dark granite to warm weathered slate)
            rk_t = max(0.0, min(1.0, n_mid * 0.7 + r_vor * 0.3))
            rk_r = 0.055 + rk_t * 0.125
            rk_g = 0.051 + rk_t * 0.110
            rk_b = 0.048 + rk_t * 0.095

            # Alpine pine-floor moss & golden autumn scrub
            gr_t = max(0.0, min(1.0, n_mid))
            gr_r = 0.032 + gr_t * 0.078
            gr_g = 0.048 + gr_t * 0.056
            gr_b = 0.018 + gr_t * 0.024

            r = rk_r * (1.0 - grass_t) + gr_r * grass_t
            g = rk_g * (1.0 - grass_t) + gr_g * grass_t
            b = rk_b * (1.0 - grass_t) + gr_b * grass_t
            # Subtle altitude brightness for high sunlit peaks
            alt_boost = 1.0 + 0.22 * smoothstep(25.0, 220.0, co.z)
            v_colors[i] = (min(1.0, r * alt_boost), min(1.0, g * alt_boost), min(1.0, b * alt_boost), 1.0)

        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                attr.data[li].color = v_colors[vi]


def _bake_road_and_props():
    """Simplify road asphalt shader for GLTF and bake drift skid marks + shoulder/marking/pine/rock colors."""
    # 1. Asphalt with 2K textures + baked drift skid marks in vertex color
    road_obj = bpy.data.objects.get("Road_MountainAsphalt")
    if road_obj and road_obj.type == "MESH":
        mesh = road_obj.data
        uv_layer = mesh.uv_layers.active.data if mesh.uv_layers.active else None
        attr = _ensure_color_attr(mesh, "Col")
        for poly in mesh.polygons:
            is_asphalt = poly.material_index == 0
            for li in poly.loop_indices:
                if not is_asphalt:
                    # Gravel shoulder tone
                    vco = mesh.vertices[mesh.loops[li].vertex_index].co
                    nv = fbm_2d(vco.x * 1.8, vco.y * 1.8, octaves=3) * 0.5 + 0.5
                    g_val = 0.14 + 0.12 * nv
                    attr.data[li].color = (g_val * 1.08, g_val * 0.96, g_val * 0.80, 1.0)
                else:
                    u, v = uv_layer[li].uv if uv_layer else (0.0, 0.0)
                    # Same drift track centerline wave as Blender shader
                    v_mask = smoothstep(132.0, 152.0, v) * (1.0 - smoothstep(242.0, 264.0, v))
                    drift_center = 1.65 * math.sin(v * 0.052) - 0.35
                    rel_u = u - drift_center
                    d_left = abs(rel_u + 0.92)
                    d_right = abs(rel_u - 0.92)
                    t_pair = max(1.0 - smoothstep(0.10, 0.35, d_left), 1.0 - smoothstep(0.10, 0.35, d_right))
                    skid = 0.72 * t_pair * v_mask
                    tint = 0.44 * (1.0 - skid) + 0.12 * skid
                    attr.data[li].color = (tint * 0.96, tint * 0.98, tint * 1.04, 1.0)

        # Clean Mat_MountainAsphalt for GLTF: direct Image -> BaseColor (GLTF multiplies with Col!)
        mat_asph = bpy.data.materials.get("Mat_MountainAsphalt")
        if mat_asph and mat_asph.node_tree:
            nt = mat_asph.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

            if os.path.exists(config.ASPHALT_DIFF_TEX):
                tc = nt.nodes.new("ShaderNodeTexCoord")
                mp = nt.nodes.new("ShaderNodeMapping")
                mp.inputs["Scale"].default_value = (0.22, 0.22, 1.0)
                nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

                img_d = bpy.data.images.load(config.ASPHALT_DIFF_TEX, check_existing=True)
                if img_d.size[0] > 1024:
                    img_d.scale(1024, 1024)
                td = nt.nodes.new("ShaderNodeTexImage")
                td.image = img_d
                nt.links.new(mp.outputs["Vector"], td.inputs["Vector"])

                vcol = nt.nodes.new("ShaderNodeVertexColor")
                vcol.layer_name = "Col"
                mix_vc = nt.nodes.new("ShaderNodeMix")
                mix_vc.data_type = "RGBA"
                mix_vc.blend_type = "MULTIPLY"
                mix_vc.inputs["Factor"].default_value = 1.0
                nt.links.new(td.outputs["Color"], mix_vc.inputs[6])
                nt.links.new(vcol.outputs["Color"], mix_vc.inputs[7])
                nt.links.new(mix_vc.outputs[2], bsdf.inputs["Base Color"])

                if os.path.exists(config.ASPHALT_ROUGH_TEX):
                    img_r = bpy.data.images.load(config.ASPHALT_ROUGH_TEX, check_existing=True)
                    img_r.colorspace_settings.name = "Non-Color"
                    if img_r.size[0] > 1024:
                        img_r.scale(1024, 1024)
                    tr = nt.nodes.new("ShaderNodeTexImage")
                    tr.image = img_r
                    nt.links.new(mp.outputs["Vector"], tr.inputs["Vector"])
                    nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
                else:
                    bsdf.inputs["Roughness"].default_value = 0.55

                if os.path.exists(config.ASPHALT_NOR_TEX):
                    img_n = bpy.data.images.load(config.ASPHALT_NOR_TEX, check_existing=True)
                    img_n.colorspace_settings.name = "Non-Color"
                    if img_n.size[0] > 1024:
                        img_n.scale(1024, 1024)
                    tn = nt.nodes.new("ShaderNodeTexImage")
                    tn.image = img_n
                    nt.links.new(mp.outputs["Vector"], tn.inputs["Vector"])
                    nm = nt.nodes.new("ShaderNodeNormalMap")
                    nm.inputs["Strength"].default_value = 0.80
                    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
                    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
            else:
                vcol = nt.nodes.new("ShaderNodeVertexColor")
                vcol.layer_name = "Col"
                nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
                bsdf.inputs["Roughness"].default_value = 0.55

        # Clean shoulder material
        mat_sh = _set_vertex_color_material("Mat_GravelShoulder", roughness=0.90, specular=0.15)
        if len(mesh.materials) >= 2:
            mesh.materials[1] = mat_sh

    # 2. Road Markings
    mark_obj = bpy.data.objects.get("Road_Markings")
    if mark_obj and mark_obj.type == "MESH":
        mesh = mark_obj.data
        attr = _ensure_color_attr(mesh, "Col")
        for poly in mesh.polygons:
            col = (0.82, 0.52, 0.06, 1.0) if poly.material_index == 0 else (0.78, 0.78, 0.76, 1.0)
            for li in poly.loop_indices:
                attr.data[li].color = col
        mat_y = _set_vertex_color_material("Mat_RoadLineYellow", roughness=0.55, specular=0.25)
        mat_w = _set_vertex_color_material("Mat_RoadLineWhite", roughness=0.55, specular=0.25)
        if len(mesh.materials) >= 2:
            mesh.materials[0] = mat_y
            mesh.materials[1] = mat_w

    # 3. Guardrail steel & amber reflectors
    mat_steel = _set_vertex_color_material("Mat_GuardrailSteel", roughness=0.38, metallic=0.82, specular=0.5)
    for gname in ("Guardrail_WBeam", "Guardrail_Posts"):
        gobj = bpy.data.objects.get(gname)
        if gobj and gobj.type == "MESH":
            attr = _ensure_color_attr(gobj.data, "Col")
            for li in range(len(gobj.data.loops)):
                attr.data[li].color = (0.48, 0.50, 0.53, 1.0)
            gobj.data.materials.clear()
            gobj.data.materials.append(mat_steel)

    refl_obj = bpy.data.objects.get("Guardrail_Reflectors")
    if refl_obj and refl_obj.type == "MESH":
        mat_refl = _set_vertex_color_material(
            "Mat_AmberReflector",
            roughness=0.15,
            specular=0.8,
            emissive=(1.0, 0.38, 0.03, 1.0),
            emissive_strength=1.8,
        )
        attr = _ensure_color_attr(refl_obj.data, "Col")
        for li in range(len(refl_obj.data.loops)):
            attr.data[li].color = (1.0, 0.36, 0.02, 1.0)
        refl_obj.data.materials.clear()
        refl_obj.data.materials.append(mat_refl)

    # 4. Pine Tree & Boulder prototypes
    mat_bark = _set_vertex_color_material("Mat_PineBark", roughness=0.92, specular=0.1)
    mat_needles = _set_vertex_color_material("Mat_PineNeedles", roughness=0.78, specular=0.18)
    for mesh in bpy.data.meshes:
        if mesh.name.startswith("PineTree_Proto_"):
            attr = _ensure_color_attr(mesh, "Col")
            for poly in mesh.polygons:
                is_bark = poly.material_index == 0
                for li in poly.loop_indices:
                    vco = mesh.vertices[mesh.loops[li].vertex_index].co
                    if is_bark:
                        attr.data[li].color = (0.10, 0.068, 0.044, 1.0)
                    else:
                        h_t = max(0.0, min(1.0, vco.z / 11.0))
                        r_xy = math.hypot(vco.x, vco.y)
                        tip_t = max(0.0, min(1.0, r_xy / 2.2))
                        shade = 0.72 + 0.38 * h_t + 0.20 * tip_t
                        attr.data[li].color = (
                            min(1.0, 0.028 * shade),
                            min(1.0, 0.072 * shade),
                            min(1.0, 0.024 * shade),
                            1.0,
                        )
            if len(mesh.materials) >= 2:
                mesh.materials[0] = mat_bark
                mesh.materials[1] = mat_needles

    mat_boulder = _set_vertex_color_material("Mat_GraniteBoulder", roughness=0.88, specular=0.2)
    for mesh in bpy.data.meshes:
        if mesh.name.startswith("Boulder_Proto_"):
            attr = _ensure_color_attr(mesh, "Col")
            for poly in mesh.polygons:
                nz = poly.normal.z
                moss_t = smoothstep(0.55, 0.90, nz)
                for li in poly.loop_indices:
                    vco = mesh.vertices[mesh.loops[li].vertex_index].co
                    nv = fbm_2d(vco.x * 2.1, vco.y * 2.1 + vco.z, octaves=3) * 0.5 + 0.5
                    base_g = 0.075 + 0.09 * nv
                    r = base_g * (1.0 - 0.35 * moss_t) + 0.045 * moss_t
                    g = base_g * (1.0 - 0.25 * moss_t) + 0.072 * moss_t
                    b = base_g * (1.0 - 0.45 * moss_t) + 0.028 * moss_t
                    attr.data[li].color = (r, g, b, 1.0)
            mesh.materials.clear()
            mesh.materials.append(mat_boulder)


def export_environment_glb(out_glb_path):
    """Prepare and export 01_Terrain_Mountain + 02_Road_And_Props + 03_Foliage_Rocks as a single GLB."""
    _bake_terrain_vertex_colors()
    _bake_road_and_props()

    bpy.ops.object.select_all(action="DESELECT")
    keep_cols = {"01_Terrain_Mountain", "02_Road_And_Props", "03_Foliage_Rocks"}
    count = 0
    for cname in keep_cols:
        col = bpy.data.collections.get(cname)
        if not col:
            continue
        for obj in col.all_objects:
            if obj.type == "MESH":
                obj.select_set(True)
                count += 1

    os.makedirs(os.path.dirname(out_glb_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
        export_image_format="JPEG",
        export_image_quality=85,
        export_cameras=False,
        export_lights=False,
    )
    size_mb = os.path.getsize(out_glb_path) / (1024 * 1024)
    print(f"[WEB EXPORT] Exported {count} environment meshes to {out_glb_path} ({size_mb:.2f} MB)")


def export_track_json(out_json_path):
    """Export road spline, tandem drift telemetry frames, and 4 cinematic cameras in Three.js Y-up space."""
    road = RoadSampler(
        config.ROAD_CONTROL_POINTS,
        num_samples=config.ROAD_SAMPLES,
        max_bank_deg=config.MAX_BANK_DEG,
    )

    road_samples = []
    n_road_export = 180
    for i in range(n_road_export):
        d = (i / float(n_road_export - 1)) * road.total_length
        info = road.sample(d)
        road_samples.append({
            "dist": round(d, 3),
            "pos": _to_gltf(info["pos"]),
            "tangent": _to_gltf(info["tangent"]),
            "right": _to_gltf(info["right"]),
            "up": _to_gltf(info["up"]),
        })

    # Export every frame (1..192) for smooth 60fps+ client interpolation
    f_start = config.FRAME_START
    f_end = config.FRAME_END
    n_frames = f_end - f_start + 1

    apex_info = road.sample(216.0)
    apex_cam_base = apex_info["pos"] + apex_info["right"] * 8.4 + apex_info["up"] * 3.35

    frames = []
    spin_dist = {"lead": 0.0, "chase": 0.0}
    prev_pos = {"lead": None, "chase": None}

    for frame in range(f_start, f_end + 1):
        t_norm = (frame - f_start) / float(max(1, n_frames - 1))

        def eval_car(is_lead):
            key = "lead" if is_lead else "chase"
            dist_m, lat_m, drift_yaw, steer_rad, roll, pitch, smoke = evaluate_car_motion(t_norm, is_lead)
            info = road.sample(dist_m)
            crown = 0.025 * max(0.0, 1.0 - abs(lat_m) / (config.ROAD_WIDTH * 0.5))
            pos_bl = info["pos"] + info["right"] * lat_m + info["up"] * crown
            if prev_pos[key] is not None:
                step_d = (pos_bl - prev_pos[key]).length
                spin_dist[key] += step_d * (1.0 + 0.55 * smoke)
            prev_pos[key] = pos_bl.copy()

            # Compute Three.js Y-up basis vectors for car:
            # car local +X = left, +Y = up, +Z = front
            # With zero drift_yaw: front = +tangent, up = +up, left = -right
            t_gl = mathutils.Vector(_to_gltf(info["tangent"])).normalized()
            r_gl = mathutils.Vector(_to_gltf(info["right"])).normalized()
            u_gl = mathutils.Vector(_to_gltf(info["up"])).normalized()

            # Base rotation matrix (columns: X_left, Y_up, Z_front)
            base_rot3 = mathutils.Matrix((-r_gl, u_gl, t_gl)).transposed()
            # Left drift (+drift_yaw around local +Y) turns +Z toward +X (-right)
            yaw_mat = mathutils.Matrix.Rotation(drift_yaw, 3, "Y")
            # Body roll around Z (front), pitch around X (left) -> stored separately for BodySuspension
            q = (base_rot3 @ yaw_mat).to_quaternion()

            return {
                "dist": round(dist_m, 3),
                "pos": [round(pos_bl.x, 4), round(pos_bl.z, 4), round(-pos_bl.y, 4)],
                "quat": [round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5)],  # Three.js Quaternion(x,y,z,w)
                "yawDeg": round(math.degrees(drift_yaw), 2),
                "steerRad": round(steer_rad, 4),
                "spinDist": round(spin_dist[key], 3),
                "rollRad": round(roll, 4),
                "pitchRad": round(pitch, 4),
                "smoke": round(smoke, 3),
            }

        lead_data = eval_car(True)
        chase_data = eval_car(False)

        # Camera locations matching lighting_cameras.py
        d_lead, lat_lead, *_ = evaluate_car_motion(t_norm, is_lead=True)
        d_chase, lat_chase, *_ = evaluate_car_motion(t_norm, is_lead=False)
        info_lead = road.sample(d_lead)
        info_chase = road.sample(d_chase)
        p_lead = info_lead["pos"] + info_lead["right"] * lat_lead + info_lead["up"] * 0.65
        p_chase = info_chase["pos"] + info_chase["right"] * lat_chase + info_chase["up"] * 0.65
        p_mid = p_lead.lerp(p_chase, 0.48)

        t1 = smoothstep(0.0, 0.26, t_norm)
        drone_info = road.sample(d_chase - 13.0 + 4.5 * t1)
        c1_pos = drone_info["pos"] + drone_info["right"] * (8.5 - 2.0 * t1) + drone_info["up"] * (16.5 - 6.0 * t1)
        c1_tgt = p_lead.lerp(p_mid, 0.35) + mathutils.Vector((0.0, 0.0, 0.4))

        t2 = smoothstep(0.24, 0.56, t_norm)
        chase_cam_info = road.sample(d_chase - 5.9 + 0.4 * math.sin(t2 * math.pi))
        c2_pos = chase_cam_info["pos"] + chase_cam_info["right"] * (lat_chase + 3.65 - 0.55 * t2) + chase_cam_info["up"] * (2.05 + 0.12 * math.sin(t2 * math.pi))
        c2_tgt = p_chase.lerp(p_lead, 0.72) + mathutils.Vector((0.0, 0.0, 0.22))

        t3 = smoothstep(0.54, 0.78, t_norm)
        c3_pos = apex_cam_base + apex_info["tangent"] * (-1.4 + 2.2 * t3)
        c3_tgt = p_mid + mathutils.Vector((0.0, 0.0, 0.2))

        t4 = smoothstep(0.76, 1.0, t_norm)
        front_info = road.sample(d_lead + 11.0 - 1.0 * t4)
        c4_pos = front_info["pos"] + front_info["right"] * (-1.15 + 1.15 * t4) + front_info["up"] * (0.88 + 0.14 * t4)
        c4_tgt = p_lead.lerp(p_chase, 0.42) + mathutils.Vector((0.0, 0.0, 0.25))

        frames.append({
            "frame": frame,
            "tNorm": round(t_norm, 5),
            "lead": lead_data,
            "chase": chase_data,
            "cams": {
                "drone": {"pos": _to_gltf(c1_pos), "tgt": _to_gltf(c1_tgt), "fov": 38},
                "chase": {"pos": _to_gltf(c2_pos), "tgt": _to_gltf(c2_tgt), "fov": 42},
                "apex": {"pos": _to_gltf(c3_pos), "tgt": _to_gltf(c3_tgt), "fov": 34},
                "exit": {"pos": _to_gltf(c4_pos), "tgt": _to_gltf(c4_tgt), "fov": 35},
            },
        })

    # Sun direction vector pointing TOWARD sun in Three.js Y-up
    elev_rad = math.radians(config.SUN_ELEVATION_DEG)
    azim_rad = math.radians(config.SUN_AZIMUTH_DEG)
    sun_bl = mathutils.Vector((
        -math.sin(azim_rad) * math.cos(elev_rad),
        -math.cos(azim_rad) * math.cos(elev_rad),
        math.sin(elev_rad),
    )).normalized()

    payload = {
        "fps": config.FPS,
        "frameStart": config.FRAME_START,
        "frameEnd": config.FRAME_END,
        "durationSec": round((config.FRAME_END - config.FRAME_START + 1) / float(config.FPS), 2),
        "sunDir": _to_gltf(sun_bl),
        "cuts": [
            {"id": "drone", "label": "Drone Establishing", "startFrame": 1, "endFrame": 48},
            {"id": "chase", "label": "Low Chase Cam", "startFrame": 49, "endFrame": 104},
            {"id": "apex", "label": "Apex Tripod", "startFrame": 105, "endFrame": 148},
            {"id": "exit", "label": "Sunset Exit", "startFrame": 149, "endFrame": 192},
        ],
        "roadSamples": road_samples,
        "frames": frames,
    }

    os.makedirs(os.path.dirname(out_json_path), exist_ok=True)
    with open(out_json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    size_kb = os.path.getsize(out_json_path) / 1024
    print(f"[WEB EXPORT] Wrote track telemetry JSON to {out_json_path} ({size_kb:.1f} KB)")


def copy_public_assets():
    """Copy existing GLB car models and preview video into public/ for Vite serving & builds."""
    models_dir = os.path.join(ROOT_DIR, "public", "models")
    videos_dir = os.path.join(ROOT_DIR, "public", "videos")
    os.makedirs(models_dir, exist_ok=True)
    os.makedirs(videos_dir, exist_ok=True)

    copies = [
        (config.LB_WORKS_GLB, os.path.join(models_dir, "lbworks_gtr.glb")),
        (config.GT1_JRM_GLB, os.path.join(models_dir, "gt1_jrm22.glb")),
    ]
    if os.path.exists(config.VIDEO_OUTPUT):
        copies.append((config.VIDEO_OUTPUT, os.path.join(videos_dir, "mountain_drift_preview.mp4")))

    for src, dst in copies:
        if os.path.exists(src):
            shutil.copy2(src, dst)
            print(f"[WEB EXPORT] Copied {os.path.basename(src)} -> {dst}")


def main():
    out_glb = os.path.join(ROOT_DIR, "public", "models", "mountain_pass_env.glb")
    out_json = os.path.join(ROOT_DIR, "public", "data", "scene_track.json")
    export_environment_glb(out_glb)
    export_track_json(out_json)
    copy_public_assets()


if __name__ == "__main__":
    main()
