"""Procedural alpine mountain terrain, banked winding road, guardrails, and foliage."""

import math
import os
import random
import bpy
import bmesh
import mathutils

from . import config
from .road_math import fbm_2d, ridged_fbm_2d, smoothstep


def get_or_create_collection(name, parent=None):
    """Return existing collection or create and link a new one."""
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        target = parent if parent is not None else bpy.context.scene.collection
        target.children.link(col)
    return col


def _new_material(name):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf, out


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------

def create_asphalt_material():
    """2K PBR mountain asphalt blended with procedural dual drift tire skid marks."""
    mat, nt, bsdf, _ = _new_material("Mat_MountainAsphalt")

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep_uv = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tex_coord.outputs["UV"], sep_uv.inputs["Vector"])

    # UV.x = lateral distance in meters (0 at centerline), UV.y = distance along road in meters
    has_pbr = (
        os.path.exists(config.ASPHALT_DIFF_TEX)
        and os.path.exists(config.ASPHALT_NOR_TEX)
        and os.path.exists(config.ASPHALT_ROUGH_TEX)
    )

    if has_pbr:
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (0.22, 0.22, 1.0)
        nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

        tex_diff = nt.nodes.new("ShaderNodeTexImage")
        tex_diff.image = bpy.data.images.load(config.ASPHALT_DIFF_TEX, check_existing=True)
        nt.links.new(mapping.outputs["Vector"], tex_diff.inputs["Vector"])

        tex_rough = nt.nodes.new("ShaderNodeTexImage")
        img_rough = bpy.data.images.load(config.ASPHALT_ROUGH_TEX, check_existing=True)
        img_rough.colorspace_settings.name = "Non-Color"
        tex_rough.image = img_rough
        nt.links.new(mapping.outputs["Vector"], tex_rough.inputs["Vector"])

        tex_nor = nt.nodes.new("ShaderNodeTexImage")
        img_nor = bpy.data.images.load(config.ASPHALT_NOR_TEX, check_existing=True)
        img_nor.colorspace_settings.name = "Non-Color"
        tex_nor.image = img_nor
        nt.links.new(mapping.outputs["Vector"], tex_nor.inputs["Vector"])

        # Grade 2K diffuse into rich weathered mountain tarmac
        mix_grade = nt.nodes.new("ShaderNodeMix")
        mix_grade.data_type = "RGBA"
        mix_grade.blend_type = "MULTIPLY"
        mix_grade.inputs["Factor"].default_value = 1.0
        mix_grade.inputs[7].default_value = (0.46, 0.47, 0.50, 1.0)
        nt.links.new(tex_diff.outputs["Color"], mix_grade.inputs[6])
        base_col_socket = mix_grade.outputs[2]

        # Remap 2K roughness slightly so sunset glints cleanly on road grain
        rough_map = nt.nodes.new("ShaderNodeMapRange")
        rough_map.inputs["From Min"].default_value = 0.0
        rough_map.inputs["From Max"].default_value = 1.0
        rough_map.inputs["To Min"].default_value = 0.30
        rough_map.inputs["To Max"].default_value = 0.72
        nt.links.new(tex_rough.outputs["Color"], rough_map.inputs["Value"])
        base_rough_socket = rough_map.outputs["Result"]

        nor_map = nt.nodes.new("ShaderNodeNormalMap")
        nor_map.inputs["Strength"].default_value = 0.85
        nt.links.new(tex_nor.outputs["Color"], nor_map.inputs["Color"])
        nt.links.new(nor_map.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        noise_fine = nt.nodes.new("ShaderNodeTexNoise")
        noise_fine.inputs["Scale"].default_value = 38.0
        noise_fine.inputs["Detail"].default_value = 12.0
        noise_fine.inputs["Roughness"].default_value = 0.78
        nt.links.new(tex_coord.outputs["UV"], noise_fine.inputs["Vector"])

        noise_macro = nt.nodes.new("ShaderNodeTexNoise")
        noise_macro.inputs["Scale"].default_value = 0.28
        noise_macro.inputs["Detail"].default_value = 6.0
        noise_macro.inputs["Roughness"].default_value = 0.62
        nt.links.new(tex_coord.outputs["UV"], noise_macro.inputs["Vector"])

        ramp_col = nt.nodes.new("ShaderNodeValToRGB")
        ramp_col.color_ramp.elements[0].position = 0.28
        ramp_col.color_ramp.elements[0].color = (0.016, 0.017, 0.019, 1.0)
        ramp_col.color_ramp.elements[1].position = 0.74
        ramp_col.color_ramp.elements[1].color = (0.042, 0.044, 0.048, 1.0)
        nt.links.new(noise_macro.outputs["Fac"], ramp_col.inputs["Fac"])
        base_col_socket = ramp_col.outputs["Color"]

        ramp_rough = nt.nodes.new("ShaderNodeMapRange")
        ramp_rough.inputs["From Min"].default_value = 0.2
        ramp_rough.inputs["From Max"].default_value = 0.8
        ramp_rough.inputs["To Min"].default_value = 0.30
        ramp_rough.inputs["To Max"].default_value = 0.58
        nt.links.new(noise_macro.outputs["Fac"], ramp_rough.inputs["Value"])
        base_rough_socket = ramp_rough.outputs["Result"]

        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.32
        bump.inputs["Distance"].default_value = 0.018
        nt.links.new(noise_fine.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    # Procedural drift skid marks curving through the hairpin (V in [135m, 255m])
    map_v1 = nt.nodes.new("ShaderNodeMapRange")
    map_v1.inputs["From Min"].default_value = 132.0
    map_v1.inputs["From Max"].default_value = 152.0
    nt.links.new(sep_uv.outputs["Y"], map_v1.inputs["Value"])

    map_v2 = nt.nodes.new("ShaderNodeMapRange")
    map_v2.inputs["From Min"].default_value = 242.0
    map_v2.inputs["From Max"].default_value = 264.0
    map_v2.inputs["To Min"].default_value = 1.0
    map_v2.inputs["To Max"].default_value = 0.0
    nt.links.new(sep_uv.outputs["Y"], map_v2.inputs["Value"])

    v_mask = nt.nodes.new("ShaderNodeMath")
    v_mask.operation = "MULTIPLY"
    nt.links.new(map_v1.outputs["Result"], v_mask.inputs[0])
    nt.links.new(map_v2.outputs["Result"], v_mask.inputs[1])

    wave_u = nt.nodes.new("ShaderNodeMath")
    wave_u.operation = "MULTIPLY"
    wave_u.inputs[1].default_value = 0.052
    nt.links.new(sep_uv.outputs["Y"], wave_u.inputs[0])

    sin_u = nt.nodes.new("ShaderNodeMath")
    sin_u.operation = "SINE"
    nt.links.new(wave_u.outputs["Value"], sin_u.inputs[0])

    drift_center = nt.nodes.new("ShaderNodeMath")
    drift_center.operation = "MULTIPLY_ADD"
    drift_center.inputs[1].default_value = 1.65
    drift_center.inputs[2].default_value = -0.35
    nt.links.new(sin_u.outputs["Value"], drift_center.inputs[0])

    rel_u = nt.nodes.new("ShaderNodeMath")
    rel_u.operation = "SUBTRACT"
    nt.links.new(sep_uv.outputs["X"], rel_u.inputs[0])
    nt.links.new(drift_center.outputs["Value"], rel_u.inputs[1])

    def make_track_mask(offset_x):
        sub = nt.nodes.new("ShaderNodeMath")
        sub.operation = "SUBTRACT"
        sub.inputs[1].default_value = offset_x
        nt.links.new(rel_u.outputs["Value"], sub.inputs[0])
        ab = nt.nodes.new("ShaderNodeMath")
        ab.operation = "ABSOLUTE"
        nt.links.new(sub.outputs["Value"], ab.inputs[0])
        rng = nt.nodes.new("ShaderNodeMapRange")
        rng.inputs["From Min"].default_value = 0.08
        rng.inputs["From Max"].default_value = 0.24
        rng.inputs["To Min"].default_value = 1.0
        rng.inputs["To Max"].default_value = 0.0
        nt.links.new(ab.outputs["Value"], rng.inputs["Value"])
        return rng.outputs["Result"]

    t_left = make_track_mask(-0.92)
    t_right = make_track_mask(0.92)
    t_pair = nt.nodes.new("ShaderNodeMath")
    t_pair.operation = "MAXIMUM"
    nt.links.new(t_left, t_pair.inputs[0])
    nt.links.new(t_right, t_pair.inputs[1])

    skid_mask = nt.nodes.new("ShaderNodeMath")
    skid_mask.operation = "MULTIPLY"
    nt.links.new(t_pair.outputs["Value"], skid_mask.inputs[0])
    nt.links.new(v_mask.outputs["Value"], skid_mask.inputs[1])

    skid_strength = nt.nodes.new("ShaderNodeMath")
    skid_strength.operation = "MULTIPLY"
    skid_strength.inputs[1].default_value = 0.85
    nt.links.new(skid_mask.outputs["Value"], skid_strength.inputs[0])

    mix_skid = nt.nodes.new("ShaderNodeMix")
    mix_skid.data_type = "RGBA"
    mix_skid.inputs[7].default_value = (0.005, 0.005, 0.006, 1.0)
    nt.links.new(skid_strength.outputs["Value"], mix_skid.inputs["Factor"])
    nt.links.new(base_col_socket, mix_skid.inputs[6])
    nt.links.new(mix_skid.outputs[2], bsdf.inputs["Base Color"])

    mix_rough = nt.nodes.new("ShaderNodeMath")
    mix_rough.operation = "MULTIPLY_ADD"
    mix_rough.inputs[1].default_value = -0.15
    nt.links.new(skid_strength.outputs["Value"], mix_rough.inputs[0])
    nt.links.new(base_rough_socket, mix_rough.inputs[2])
    nt.links.new(mix_rough.outputs["Value"], bsdf.inputs["Roughness"])

    return mat


def create_shoulder_material():
    """Gravel / crushed stone roadside shoulder."""
    mat, nt, bsdf, _ = _new_material("Mat_GravelShoulder")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 14.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (0.095, 0.085, 0.072, 1.0)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.20, 0.18, 0.15, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.03
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def create_road_marking_material(name, base_rgba):
    """Slightly weathered highway paint with subtle grit."""
    mat, nt, bsdf, _ = _new_material(name)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.5
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.32
    ramp.color_ramp.elements[0].color = (base_rgba[0] * 0.65, base_rgba[1] * 0.65, base_rgba[2] * 0.65, 1.0)
    ramp.color_ramp.elements[1].position = 0.68
    ramp.color_ramp.elements[1].color = base_rgba
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.55
    return mat


def create_guardrail_material():
    """Galvanized weathered steel guardrail."""
    mat, nt, bsdf, _ = _new_material("Mat_GuardrailSteel")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.5
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.34, 0.35, 0.37, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.58, 0.59, 0.60, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.85

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.28
    r_map.inputs["To Max"].default_value = 0.52
    nt.links.new(noise.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    return mat


def create_reflector_material():
    """Amber roadside delineator reflector."""
    mat, nt, bsdf, _ = _new_material("Mat_AmberReflector")
    bsdf.inputs["Base Color"].default_value = (1.0, 0.35, 0.02, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.12
    bsdf.inputs["Coat Weight"].default_value = 1.0
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.38, 0.03, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 1.6
    return mat


def create_mountain_terrain_material():
    """Slope-and-height blended alpine granite cliffs and rugged forest floor."""
    mat, nt, bsdf, _ = _new_material("Mat_AlpineTerrain")

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_norm = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_norm.inputs["Vector"])

    # Multi-scale world-space rock & forest-floor noise
    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.inputs["Scale"].default_value = 0.075
    noise_macro.inputs["Detail"].default_value = 10.0
    noise_macro.inputs["Roughness"].default_value = 0.68
    nt.links.new(geom.outputs["Position"], noise_macro.inputs["Vector"])

    noise_mid = nt.nodes.new("ShaderNodeTexNoise")
    noise_mid.inputs["Scale"].default_value = 0.45
    noise_mid.inputs["Detail"].default_value = 10.0
    noise_mid.inputs["Roughness"].default_value = 0.72
    nt.links.new(geom.outputs["Position"], noise_mid.inputs["Vector"])

    noise_micro = nt.nodes.new("ShaderNodeTexNoise")
    noise_micro.inputs["Scale"].default_value = 2.8
    noise_micro.inputs["Detail"].default_value = 12.0
    noise_micro.inputs["Roughness"].default_value = 0.78
    nt.links.new(geom.outputs["Position"], noise_micro.inputs["Vector"])

    voronoi_rock = nt.nodes.new("ShaderNodeTexVoronoi")
    voronoi_rock.feature = "DISTANCE_TO_EDGE"
    voronoi_rock.inputs["Scale"].default_value = 0.48
    nt.links.new(geom.outputs["Position"], voronoi_rock.inputs["Vector"])

    # Perturbed slope factor: steep slopes & cliffs expose granite rock
    perturb = nt.nodes.new("ShaderNodeMath")
    perturb.operation = "MULTIPLY_ADD"
    perturb.inputs[1].default_value = 0.22
    nt.links.new(noise_macro.outputs["Fac"], perturb.inputs[0])
    nt.links.new(sep_norm.outputs["Z"], perturb.inputs[2])

    slope_mask = nt.nodes.new("ShaderNodeMapRange")
    slope_mask.inputs["From Min"].default_value = 0.82
    slope_mask.inputs["From Max"].default_value = 0.96
    nt.links.new(perturb.outputs["Value"], slope_mask.inputs["Value"])

    # Granite / dark alpine cliff rock palette
    ramp_rock = nt.nodes.new("ShaderNodeValToRGB")
    ramp_rock.color_ramp.elements[0].position = 0.18
    ramp_rock.color_ramp.elements[0].color = (0.042, 0.039, 0.036, 1.0)
    ramp_rock.color_ramp.elements[1].position = 0.78
    ramp_rock.color_ramp.elements[1].color = (0.145, 0.128, 0.112, 1.0)
    nt.links.new(noise_mid.outputs["Fac"], ramp_rock.inputs["Fac"])

    # Dark pine-floor earth, moss & autumn alpine scrub
    ramp_grass = nt.nodes.new("ShaderNodeValToRGB")
    ramp_grass.color_ramp.elements[0].position = 0.25
    ramp_grass.color_ramp.elements[0].color = (0.024, 0.036, 0.014, 1.0)
    ramp_grass.color_ramp.elements[1].position = 0.74
    ramp_grass.color_ramp.elements[1].color = (0.088, 0.075, 0.032, 1.0)
    nt.links.new(noise_mid.outputs["Fac"], ramp_grass.inputs["Fac"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    nt.links.new(slope_mask.outputs["Result"], mix_col.inputs["Factor"])
    nt.links.new(ramp_rock.outputs["Color"], mix_col.inputs[6])
    nt.links.new(ramp_grass.outputs["Color"], mix_col.inputs[7])
    nt.links.new(mix_col.outputs[2], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.92

    # Strong multi-scale craggy rock bump
    mix_bump_1 = nt.nodes.new("ShaderNodeMath")
    mix_bump_1.operation = "MULTIPLY_ADD"
    mix_bump_1.inputs[1].default_value = 0.75
    nt.links.new(voronoi_rock.outputs["Distance"], mix_bump_1.inputs[0])
    nt.links.new(noise_micro.outputs["Fac"], mix_bump_1.inputs[2])

    mix_bump_2 = nt.nodes.new("ShaderNodeMath")
    mix_bump_2.operation = "MULTIPLY_ADD"
    mix_bump_2.inputs[1].default_value = 0.55
    nt.links.new(noise_mid.outputs["Fac"], mix_bump_2.inputs[0])
    nt.links.new(mix_bump_1.outputs["Value"], mix_bump_2.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.85
    bump.inputs["Distance"].default_value = 0.35
    nt.links.new(mix_bump_2.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def create_boulder_material():
    """Craggy weathered alpine granite boulder shader."""
    mat, nt, bsdf, _ = _new_material("Mat_GraniteBoulder")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.2
    noise.inputs["Detail"].default_value = 10.0
    noise.inputs["Roughness"].default_value = 0.75
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 2.4
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.048, 0.046, 0.045, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.145, 0.135, 0.122, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88

    mix_b = nt.nodes.new("ShaderNodeMath")
    mix_b.operation = "MULTIPLY_ADD"
    mix_b.inputs[1].default_value = 0.65
    nt.links.new(vor.outputs["Distance"], mix_b.inputs[0])
    nt.links.new(noise.outputs["Fac"], mix_b.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.75
    bump.inputs["Distance"].default_value = 0.12
    nt.links.new(mix_b.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def create_pine_materials():
    """Bark and conifer needle materials for alpine pine trees."""
    mat_bark, nt_b, bsdf_b, _ = _new_material("Mat_PineBark")
    tc_b = nt_b.nodes.new("ShaderNodeTexCoord")
    noise_b = nt_b.nodes.new("ShaderNodeTexNoise")
    noise_b.inputs["Scale"].default_value = 6.0
    nt_b.links.new(tc_b.outputs["Object"], noise_b.inputs["Vector"])
    ramp_b = nt_b.nodes.new("ShaderNodeValToRGB")
    ramp_b.color_ramp.elements[0].color = (0.06, 0.042, 0.028, 1.0)
    ramp_b.color_ramp.elements[1].color = (0.14, 0.095, 0.065, 1.0)
    nt_b.links.new(noise_b.outputs["Fac"], ramp_b.inputs["Fac"])
    nt_b.links.new(ramp_b.outputs["Color"], bsdf_b.inputs["Base Color"])
    bsdf_b.inputs["Roughness"].default_value = 0.90

    mat_needles, nt_n, bsdf_n, _ = _new_material("Mat_PineNeedles")
    geom_n = nt_n.nodes.new("ShaderNodeNewGeometry")
    noise_n = nt_n.nodes.new("ShaderNodeTexNoise")
    noise_n.inputs["Scale"].default_value = 1.8
    noise_n.inputs["Detail"].default_value = 6.0
    nt_n.links.new(geom_n.outputs["Position"], noise_n.inputs["Vector"])

    ramp_n = nt_n.nodes.new("ShaderNodeValToRGB")
    ramp_n.color_ramp.elements[0].position = 0.25
    ramp_n.color_ramp.elements[0].color = (0.018, 0.045, 0.018, 1.0)
    ramp_n.color_ramp.elements[1].position = 0.78
    ramp_n.color_ramp.elements[1].color = (0.055, 0.095, 0.032, 1.0)
    nt_n.links.new(noise_n.outputs["Fac"], ramp_n.inputs["Fac"])
    nt_n.links.new(ramp_n.outputs["Color"], bsdf_n.inputs["Base Color"])
    bsdf_n.inputs["Roughness"].default_value = 0.76
    bsdf_n.inputs["Subsurface Weight"].default_value = 0.12
    bsdf_n.inputs["Subsurface Scale"].default_value = 0.05
    return mat_bark, mat_needles


# ---------------------------------------------------------------------------
# Terrain & Road Geometry Builders
# ---------------------------------------------------------------------------

def evaluate_terrain_z(x, y, road):
    """Compute realistic mountain cliff (left) + deep valley (right) height around road."""
    dist_along, lat, road_z = road.closest_point(x, y)
    info = road.sample(dist_along)
    road_surface_z = road_z + lat * info["right"].z

    half_clear = (config.ROAD_WIDTH * 0.5) + config.SHOULDER_WIDTH
    abs_lat = abs(lat)
    if abs_lat <= half_clear:
        return road_surface_z - 0.28

    d_out = abs_lat - half_clear
    blend = smoothstep(0.0, 12.0, d_out)

    # Multi-scale alpine topography
    ridge = ridged_fbm_2d(x * 0.014 + 3.1, y * 0.014 - 1.7, octaves=4)
    detail = fbm_2d(x * 0.055 - 2.3, y * 0.055 + 4.4, octaves=4)

    if lat < 0.0:
        # Mountain wall side (rises into rocky pine slope & cliffs)
        base_slope = 0.44 * d_out + 0.0022 * (d_out ** 2)
        base_slope = min(base_slope, 95.0)
        z = road_surface_z - 0.15 + blend * (base_slope + ridge * min(38.0, d_out * 0.65) + detail * min(5.0, d_out * 0.25))
    else:
        # Outer valley drop-off (drops toward misty valley basin)
        drop = min(88.0, 0.46 * d_out + 0.0018 * (d_out ** 2))
        valley_undulation = ridge * min(24.0, d_out * 0.35) + detail * min(4.5, d_out * 0.2)
        z = road_surface_z - 0.22 + blend * (-drop + valley_undulation)

    return z


def build_mountain_terrain(road, col_terrain):
    """Create the detailed road-corridor mountain terrain + distant alpine mountain ring."""
    mat_terrain = create_mountain_terrain_material()

    # 1. Near corridor terrain (-165..115 in X, -145..160 in Y)
    x_min, x_max = -165.0, 115.0
    y_min, y_max = -145.0, 160.0
    nx, ny = 220, 240

    bm = bmesh.new()
    grid_verts = []
    for iy in range(ny):
        row = []
        y = y_min + (iy / float(ny - 1)) * (y_max - y_min)
        for ix in range(nx):
            x = x_min + (ix / float(nx - 1)) * (x_max - x_min)
            z = evaluate_terrain_z(x, y, road)
            row.append(bm.verts.new((x, y, z)))
        grid_verts.append(row)

    for iy in range(ny - 1):
        for ix in range(nx - 1):
            v00 = grid_verts[iy][ix]
            v10 = grid_verts[iy][ix + 1]
            v11 = grid_verts[iy + 1][ix + 1]
            v01 = grid_verts[iy + 1][ix]
            bm.faces.new((v00, v10, v11, v01))

    mesh = bpy.data.meshes.new("Terrain_MountainPass")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(mat_terrain)

    obj = bpy.data.objects.new("Terrain_MountainPass", mesh)
    col_terrain.objects.link(obj)

    # 2. Distant Alpine Mountain Range ring (radius 185m to 1350m)
    bm_far = bmesh.new()
    rings = 80
    sectors = 240
    center_x, center_y = -20.0, 10.0
    r_inner, r_outer = 185.0, 1350.0
    ring_verts = []
    for ir in range(rings):
        t_r = ir / float(rings - 1)
        r = r_inner + (t_r ** 1.45) * (r_outer - r_inner)
        row = []
        for isec in range(sectors):
            ang = (isec / float(sectors)) * math.tau
            x = center_x + r * math.cos(ang)
            y = center_y + r * math.sin(ang)

            peak_env = smoothstep(230.0, 720.0, r)
            ridge1 = ridged_fbm_2d(x * 0.0028 + 5.2, y * 0.0028 - 2.9, octaves=6)
            ridge2 = fbm_2d(x * 0.009, y * 0.009, octaves=4)
            valley_gap = 1.0 - 0.55 * math.exp(-((ang - 0.15) ** 2) / 0.45)
            z = -68.0 + peak_env * valley_gap * (58.0 + (ridge1 ** 1.15) * 280.0 + ridge2 * 48.0)
            row.append(bm_far.verts.new((x, y, z)))
        ring_verts.append(row)

    for ir in range(rings - 1):
        for isec in range(sectors):
            isec_next = (isec + 1) % sectors
            v00 = ring_verts[ir][isec]
            v10 = ring_verts[ir + 1][isec]
            v11 = ring_verts[ir + 1][isec_next]
            v01 = ring_verts[ir][isec_next]
            bm_far.faces.new((v00, v10, v11, v01))

    far_mesh = bpy.data.meshes.new("Terrain_DistantAlpinePeaks")
    bm_far.to_mesh(far_mesh)
    bm_far.free()
    for p in far_mesh.polygons:
        p.use_smooth = True
    far_mesh.materials.append(mat_terrain)

    far_obj = bpy.data.objects.new("Terrain_DistantAlpinePeaks", far_mesh)
    col_terrain.objects.link(far_obj)
    return obj, far_obj


def build_road_and_markings(road, col_road):
    """Build paved asphalt ribbon, gravel shoulders, centerline & edge road markings."""
    mat_asphalt = create_asphalt_material()
    mat_shoulder = create_shoulder_material()
    mat_yellow = create_road_marking_material("Mat_RoadLineYellow", (0.72, 0.45, 0.04, 1.0))
    mat_white = create_road_marking_material("Mat_RoadLineWhite", (0.68, 0.68, 0.66, 1.0))

    hw = config.ROAD_WIDTH * 0.5
    sw = config.SHOULDER_WIDTH
    # Cross-section lateral offsets (m) and slight vertical profile (m)
    # 0: Left outer shoulder drop, 1: Left shoulder edge, 2: Left asphalt edge,
    # 3: Center crown, 4: Right asphalt edge, 5: Right shoulder edge, 6: Right outer shoulder drop
    profile = [
        (-(hw + sw + 0.5), -0.35),
        (-(hw + sw), -0.06),
        (-hw, 0.0),
        (0.0, 0.025),
        (hw, 0.0),
        (hw + sw, -0.06),
        (hw + sw + 0.5, -0.35),
    ]

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    n_pts = len(road.samples)
    rows = []
    for i in range(n_pts):
        dist_m = i * road.ds
        info = road.sample(dist_m)
        p = info["pos"]
        right = info["right"]
        up = info["up"]
        row_v = []
        for lat, z_off in profile:
            co = p + right * lat + up * z_off
            row_v.append((bm.verts.new(co), lat, dist_m))
        rows.append(row_v)

    for i in range(n_pts - 1):
        for j in range(len(profile) - 1):
            v00, u00, d00 = rows[i][j]
            v10, u10, d10 = rows[i][j + 1]
            v11, u11, d11 = rows[i + 1][j + 1]
            v01, u01, d01 = rows[i + 1][j]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True
            # Asphalt is columns 2->3 and 3->4 (indices j=2, 3); shoulders are 0,1 and 4,5
            f.material_index = 0 if j in (2, 3) else 1
            uvs = [(u00, d00), (u10, d10), (u11, d11), (u01, d01)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    road_mesh = bpy.data.meshes.new("Road_MountainAsphalt")
    bm.to_mesh(road_mesh)
    bm.free()
    road_mesh.materials.append(mat_asphalt)
    road_mesh.materials.append(mat_shoulder)

    road_obj = bpy.data.objects.new("Road_MountainAsphalt", road_mesh)
    col_road.objects.link(road_obj)

    # Road markings (dashed yellow centerline + solid white edge lines)
    bm_mark = bmesh.new()

    def add_strip(lat_center, half_w, d_start, d_end, step_m, mat_idx, z_lift=0.008):
        steps = max(2, int(math.ceil((d_end - d_start) / step_m)) + 1)
        prev_pair = None
        for k in range(steps):
            d = d_start + (k / float(steps - 1)) * (d_end - d_start)
            info = road.sample(d)
            crown = 0.025 * max(0.0, 1.0 - abs(lat_center) / hw)
            base = info["pos"] + info["up"] * (crown + z_lift)
            vl = bm_mark.verts.new(base + info["right"] * (lat_center - half_w))
            vr = bm_mark.verts.new(base + info["right"] * (lat_center + half_w))
            if prev_pair is not None:
                f = bm_mark.faces.new((prev_pair[0], prev_pair[1], vr, vl))
                f.material_index = mat_idx
                f.smooth = True
            prev_pair = (vl, vr)

    # Dashed yellow centerline (3.0m paint, 3.0m gap)
    d = 8.0
    while d < road.total_length - 12.0:
        add_strip(0.0, 0.075, d, min(d + 3.0, road.total_length - 8.0), 0.75, mat_idx=0, z_lift=0.010)
        d += 6.0

    # Continuous white edge lines
    edge_lat = hw - 0.34
    add_strip(-edge_lat, 0.075, 6.0, road.total_length - 6.0, 1.0, mat_idx=1, z_lift=0.009)
    add_strip(edge_lat, 0.075, 6.0, road.total_length - 6.0, 1.0, mat_idx=1, z_lift=0.009)

    mark_mesh = bpy.data.meshes.new("Road_Markings")
    bm_mark.to_mesh(mark_mesh)
    bm_mark.free()
    mark_mesh.materials.append(mat_yellow)
    mark_mesh.materials.append(mat_white)

    mark_obj = bpy.data.objects.new("Road_Markings", mark_mesh)
    col_road.objects.link(mark_obj)

    return road_obj, mark_obj


def build_guardrail_and_posts(road, col_road):
    """Build W-beam steel guardrail, steel posts, and amber reflectors along valley edge."""
    mat_steel = create_guardrail_material()
    mat_refl = create_reflector_material()

    rail_lat = (config.ROAD_WIDTH * 0.5) + 0.58
    d_start, d_end = 30.0, road.total_length - 30.0
    step_m = 1.5

    # W-beam cross section in local (right, up) coordinates
    w_profile = [
        (0.03, 0.46),
        (-0.04, 0.52),
        (0.04, 0.59),
        (-0.04, 0.66),
        (0.03, 0.72),
    ]

    bm_rail = bmesh.new()
    n_steps = int((d_end - d_start) / step_m) + 1
    rings = []
    for k in range(n_steps):
        d = d_start + k * step_m
        info = road.sample(d)
        base = info["pos"] + info["right"] * rail_lat
        ring = []
        for r_off, u_off in w_profile:
            ring.append(bm_rail.verts.new(base + info["right"] * r_off + info["up"] * u_off))
        rings.append(ring)

    for k in range(len(rings) - 1):
        for p_idx in range(len(w_profile) - 1):
            f = bm_rail.faces.new((
                rings[k][p_idx],
                rings[k + 1][p_idx],
                rings[k + 1][p_idx + 1],
                rings[k][p_idx + 1],
            ))
            f.smooth = True

    rail_mesh = bpy.data.meshes.new("Guardrail_WBeam")
    bm_rail.to_mesh(rail_mesh)
    bm_rail.free()
    rail_mesh.materials.append(mat_steel)
    rail_obj = bpy.data.objects.new("Guardrail_WBeam", rail_mesh)
    col_road.objects.link(rail_obj)

    # Posts every 3.0m and amber reflectors every 12.0m
    bm_posts = bmesh.new()
    bm_refl = bmesh.new()
    d = d_start
    post_idx = 0
    while d <= d_end:
        info = road.sample(d)
        base = info["pos"] + info["right"] * (rail_lat + 0.08)
        rot_mat = mathutils.Matrix((info["right"], info["tangent"], info["up"])).transposed().to_4x4()
        rot_mat.translation = base + info["up"] * 0.30

        bmesh.ops.create_cube(
            bm_posts,
            size=1.0,
            matrix=rot_mat @ mathutils.Matrix.Diagonal((0.10, 0.12, 0.96, 1.0)),
        )

        if post_idx % 4 == 0:
            refl_mat = rot_mat.copy()
            refl_mat.translation = base + info["up"] * 0.81 - info["right"] * 0.04
            bmesh.ops.create_cube(
                bm_refl,
                size=1.0,
                matrix=refl_mat @ mathutils.Matrix.Diagonal((0.03, 0.09, 0.06, 1.0)),
            )
        d += 3.0
        post_idx += 1

    posts_mesh = bpy.data.meshes.new("Guardrail_Posts")
    bm_posts.to_mesh(posts_mesh)
    bm_posts.free()
    posts_mesh.materials.append(mat_steel)
    posts_obj = bpy.data.objects.new("Guardrail_Posts", posts_mesh)
    col_road.objects.link(posts_obj)

    refl_mesh = bpy.data.meshes.new("Guardrail_Reflectors")
    bm_refl.to_mesh(refl_mesh)
    bm_refl.free()
    refl_mesh.materials.append(mat_refl)
    refl_obj = bpy.data.objects.new("Guardrail_Reflectors", refl_mesh)
    col_road.objects.link(refl_obj)

    return rail_obj, posts_obj, refl_obj


# ---------------------------------------------------------------------------
# Procedural Pine Trees & Alpine Boulders
# ---------------------------------------------------------------------------

def _create_pine_prototype(variant_idx, mat_bark, mat_needles):
    """Build an organic multi-tier conifer tree mesh with bark + needle material slots."""
    rng = random.Random(1000 + variant_idx * 77)
    bm = bmesh.new()

    height = rng.uniform(8.8, 13.5)
    trunk_r = height * 0.025

    # Trunk cone
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=7,
        radius1=trunk_r,
        radius2=trunk_r * 0.18,
        depth=height * 0.88,
        matrix=mathutils.Matrix.Translation((0.0, 0.0, height * 0.44)),
    )
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
    trunk_faces = set(bm.faces)

    # Layered organic needle bough tiers
    tiers = 9 + (variant_idx % 3)
    start_z = height * 0.18
    end_z = height * 0.99
    for t in range(tiers):
        frac = t / float(tiers - 1)
        z_tier = start_z + frac * (end_z - start_z)
        tier_r = height * (0.25 - 0.19 * frac) * rng.uniform(0.88, 1.15)
        tier_h = height * (0.21 - 0.07 * frac)

        ret = bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=True,
            segments=24,
            radius1=tier_r,
            radius2=tier_r * 0.08,
            depth=tier_h,
            matrix=mathutils.Matrix.Translation((
                rng.uniform(-0.12, 0.12),
                rng.uniform(-0.12, 0.12),
                z_tier + tier_h * 0.35,
            )) @ mathutils.Matrix.Rotation(rng.uniform(0, math.tau), 4, "Z"),
        )
        verts_cone = ret["verts"]
        for v_idx, v in enumerate(verts_cone):
            if v.co.z < z_tier + tier_h * 0.48:
                # Notch every alternating branch tip for ragged natural pine silhouette
                notch = 0.68 if (v_idx % 2 == 0) else 1.22
                v.co.x *= notch * rng.uniform(0.88, 1.12)
                v.co.y *= notch * rng.uniform(0.88, 1.12)
                v.co.z += rng.uniform(-0.32, 0.08)

    for f in bm.faces:
        f.material_index = 0 if f in trunk_faces else 1
        f.smooth = True

    mesh = bpy.data.meshes.new(f"PineTree_Proto_{variant_idx}")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_bark)
    mesh.materials.append(mat_needles)
    return mesh


def _create_boulder_prototype(variant_idx, mat_rock):
    """Build an angular craggy granite boulder mesh."""
    rng = random.Random(2000 + variant_idx * 53)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    sx, sy, sz = rng.uniform(0.9, 1.5), rng.uniform(0.8, 1.4), rng.uniform(0.55, 0.95)
    seed_ox, seed_oy = rng.uniform(-10, 10), rng.uniform(-10, 10)
    for v in bm.verts:
        r_n = ridged_fbm_2d(v.co.x * 1.3 + seed_ox, v.co.y * 1.3 + v.co.z * 1.1 + seed_oy, octaves=4)
        n = fbm_2d(v.co.x * 2.2 - seed_ox, v.co.y * 2.2 + v.co.z * 1.5, octaves=3)
        disp = 0.72 + 0.42 * r_n + 0.16 * n
        v.co.x *= sx * disp
        v.co.y *= sy * disp
        v.co.z *= sz * disp

    mesh = bpy.data.meshes.new(f"Boulder_Proto_{variant_idx}")
    bm.to_mesh(mesh)
    bm.free()
    # Flat-shaded angular fracture planes read much more like real granite rock than smooth blobs
    for p in mesh.polygons:
        p.use_smooth = False
    mesh.materials.append(mat_rock)
    return mesh


def scatter_foliage_and_rocks(road, col_foliage):
    """Scatter instanced pine trees and alpine boulders cleanly away from the road."""
    rng = random.Random(config.RANDOM_SEED)
    mat_bark, mat_needles = create_pine_materials()
    mat_boulder = create_boulder_material()

    pine_protos = [_create_pine_prototype(i, mat_bark, mat_needles) for i in range(4)]
    boulder_protos = [_create_boulder_prototype(i, mat_boulder) for i in range(4)]

    # Scatter pine trees concentrated along road mountain slopes & upper valley ridges
    placed_pines = 0
    attempts = 0
    while placed_pines < config.PINE_COUNT and attempts < config.PINE_COUNT * 14:
        attempts += 1
        # Bias 70% of trees into the scenic road corridor (within 10m..52m of road) so forest frames every shot!
        if rng.random() < 0.72:
            d = rng.uniform(15.0, road.total_length - 15.0)
            side = -1.0 if rng.random() < 0.62 else 1.0
            lat_target = side * rng.uniform(9.5, 48.0)
            info = road.sample(d)
            p_cand = info["pos"] + info["right"] * lat_target
            x, y = p_cand.x + rng.uniform(-3.0, 3.0), p_cand.y + rng.uniform(-3.0, 3.0)
        else:
            x = rng.uniform(-155.0, 105.0)
            y = rng.uniform(-135.0, 150.0)

        dist_along, lat, _ = road.closest_point(x, y)

        # Keep clear of asphalt, shoulders, and all camera drone/roadside sightlines
        if abs(lat) < 9.5:
            continue
        if 85.0 < dist_along < 155.0 and 6.0 < lat < 26.0:
            continue
        if 145.0 < dist_along < 255.0 and 8.0 < lat < 28.0:
            continue

        z = evaluate_terrain_z(x, y, road)
        zx = evaluate_terrain_z(x + 1.5, y, road)
        zy = evaluate_terrain_z(x, y + 1.5, road)
        slope = math.hypot((zx - z) / 1.5, (zy - z) / 1.5)
        if slope > 2.2:
            continue

        proto = pine_protos[placed_pines % len(pine_protos)]
        obj = bpy.data.objects.new(f"Pine_{placed_pines:03d}", proto)
        obj.location = (x, y, z - 0.45)
        sc = rng.uniform(0.85, 1.65)
        obj.scale = (sc, sc, sc * rng.uniform(0.95, 1.25))
        obj.rotation_euler = (
            rng.uniform(-0.04, 0.04),
            rng.uniform(-0.04, 0.04),
            rng.uniform(0.0, math.tau),
        )
        col_foliage.objects.link(obj)
        placed_pines += 1

    # Scatter roadside boulders on mountain-side ditch & valley embankment
    placed_rocks = 0
    attempts = 0
    while placed_rocks < config.BOULDER_COUNT and attempts < config.BOULDER_COUNT * 10:
        attempts += 1
        d = rng.uniform(15.0, road.total_length - 15.0)
        side = -1.0 if rng.random() < 0.72 else 1.0
        lat = side * rng.uniform(6.4, 24.0)
        info = road.sample(d)
        pos = info["pos"] + info["right"] * lat
        # Verify it's truly clear of nearby loop segments
        _, true_lat, _ = road.closest_point(pos.x, pos.y)
        if abs(true_lat) < 6.3:
            continue

        z = evaluate_terrain_z(pos.x, pos.y, road)
        proto = boulder_protos[placed_rocks % len(boulder_protos)]
        obj = bpy.data.objects.new(f"Boulder_{placed_rocks:03d}", proto)
        sc = rng.uniform(0.55, 2.15)
        obj.location = (pos.x, pos.y, z - 0.15 * sc)
        obj.scale = (sc, sc * rng.uniform(0.8, 1.25), sc * rng.uniform(0.7, 1.15))
        obj.rotation_euler = (
            rng.uniform(-0.3, 0.3),
            rng.uniform(-0.3, 0.3),
            rng.uniform(0.0, math.tau),
        )
        col_foliage.objects.link(obj)
        placed_rocks += 1

    return placed_pines, placed_rocks


def build_drift_track_props(road, col_road):
    """Append scaled modular motorsport props (Arrow, Barrier, Cone, BarrierCylinder) from DriftTrack3.blend."""
    if not os.path.exists(config.DRIFT_TRACK_BLEND):
        print(f"[ENV] DriftTrack3.blend not found at {config.DRIFT_TRACK_BLEND}, skipping track props.")
        return 0

    proto_names = ["Arrow", "Barrier", "Cone", "BarrierCylinder"]
    with bpy.data.libraries.load(config.DRIFT_TRACK_BLEND, link=False) as (data_from, data_to):
        data_to.objects = [n for n in proto_names if n in data_from.objects]

    proto_meshes = {}
    for o in data_to.objects:
        if o.type == "MESH":
            proto_meshes[o.name] = o.data
            o.data.name = f"TrackProp_{o.name}"
        bpy.data.objects.remove(o, do_unlink=True)

    placed = 0

    def _spawn_prop(mesh_data, name, dist_m, lat_m, scale_xyz, yaw_offset_deg=0.0, z_lift=0.0):
        nonlocal placed
        info = road.sample(dist_m)
        crown = 0.025 * max(0.0, 1.0 - abs(lat_m) / (config.ROAD_WIDTH * 0.5))
        pos = info["pos"] + info["right"] * lat_m + info["up"] * (crown + z_lift)
        rot3 = mathutils.Matrix((info["right"], info["tangent"], info["up"])).transposed()
        if abs(yaw_offset_deg) > 1e-4:
            rot3 = rot3 @ mathutils.Matrix.Rotation(math.radians(yaw_offset_deg), 3, "Z")
        obj = bpy.data.objects.new(name, mesh_data)
        obj.location = pos
        obj.rotation_euler = rot3.to_euler("XYZ")
        obj.scale = scale_xyz
        col_road.objects.link(obj)
        placed += 1

    # 1. Left-pointing Chevron Turn Signs along the outer hairpin curve
    if "Arrow" in proto_meshes:
        arrow_left_mesh = proto_meshes["Arrow"].copy()
        arrow_left_mesh.name = "TrackProp_Arrow_Left"
        bm = bmesh.new()
        bm.from_mesh(arrow_left_mesh)
        for v in bm.verts:
            v.co.x = -v.co.x
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(arrow_left_mesh)
        bm.free()

        for idx, (d_m, yaw_deg) in enumerate([(154.0, 18.0), (174.0, 22.0), (194.0, 22.0)]):
            _spawn_prop(
                arrow_left_mesh,
                f"Hairpin_Chevron_{idx:02d}",
                dist_m=d_m,
                lat_m=(config.ROAD_WIDTH * 0.5) + 1.12,
                scale_xyz=(0.38, 0.38, 0.38),
                yaw_offset_deg=yaw_deg,
                z_lift=-0.06,
            )

    # 2. Modular Striped Barriers cleanly placed at S-entry runoff & hairpin exit verge
    if "Barrier" in proto_meshes:
        barrier_mesh = proto_meshes["Barrier"]
        barrier_placements = [
            (132.0, (config.ROAD_WIDTH * 0.5) + 1.15, 86.0),
            (135.5, (config.ROAD_WIDTH * 0.5) + 1.15, 86.0),
            (242.0, -((config.ROAD_WIDTH * 0.5) + 1.05), -88.0),
            (245.5, -((config.ROAD_WIDTH * 0.5) + 1.05), -88.0),
        ]
        for idx, (d_m, lat_m, yaw_deg) in enumerate(barrier_placements):
            _spawn_prop(
                barrier_mesh,
                f"Track_Barrier_{idx:02d}",
                dist_m=d_m,
                lat_m=lat_m,
                scale_xyz=(0.38, 0.38, 0.38),
                yaw_offset_deg=yaw_deg,
                z_lift=-0.03,
            )

    # 3. Motorsport Clipping Zone Cones & Bollards hugging the white edge lines
    if "Cone" in proto_meshes:
        cone_mesh = proto_meshes["Cone"]
        cone_spots = [
            (126.0, 4.25), (132.0, 4.25), (138.0, 4.25),
            (168.0, -4.32), (174.0, -4.32), (180.0, -4.32),
            (186.0, -4.32), (192.0, -4.32), (198.0, -4.32),
        ]
        for idx, (d_m, lat_m) in enumerate(cone_spots):
            _spawn_prop(
                cone_mesh,
                f"Apex_Cone_{idx:02d}",
                dist_m=d_m,
                lat_m=lat_m,
                scale_xyz=(0.42, 0.42, 0.42),
                z_lift=0.02,
            )

    if "BarrierCylinder" in proto_meshes:
        cyl_mesh = proto_meshes["BarrierCylinder"]
        for idx, d_m in enumerate([152.0, 160.0, 206.0, 214.0]):
            _spawn_prop(
                cyl_mesh,
                f"Clipping_Bollard_{idx:02d}",
                dist_m=d_m,
                lat_m=-4.45,
                scale_xyz=(0.36, 0.36, 0.36),
                z_lift=0.018,
            )

    return placed


def build_environment(road):
    """Build complete mountain terrain, road, guardrails, drift props, and alpine foliage."""
    col_terrain = get_or_create_collection("01_Terrain_Mountain")
    col_road = get_or_create_collection("02_Road_And_Props")
    col_foliage = get_or_create_collection("03_Foliage_Rocks")

    build_mountain_terrain(road, col_terrain)
    build_road_and_markings(road, col_road)
    build_guardrail_and_posts(road, col_road)
    n_props = build_drift_track_props(road, col_road)
    n_pines, n_rocks = scatter_foliage_and_rocks(road, col_foliage)
    print(f"[ENV] Built mountain terrain, road, guardrails, {n_props} track props, {n_pines} pines, {n_rocks} boulders.")
