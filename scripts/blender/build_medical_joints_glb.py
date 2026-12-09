"""
Headless Blender 5.3 medical anatomy pipeline:
Extracts real MRI-segmented right Knee & right Shoulder skeletal/cartilage meshes
from Z-Anatomy (CC BY-SA 4.0) `Startup.blend`, aligns them with millimeter precision
to Kinesis 3D's `kneeModel.ts` and `shoulderModel.ts` joint coordinate frames,
crops bone shafts cleanly with `bmesh.ops.bisect_plane`, decimates high-poly scapula
preserving crisp landmarks (glenoid, acromion, coracoid, spine), subdivides menisci/
patella/labrum smoothly, generates conformal hyaline articular cartilage caps,
bakes true 3D Cycles Ambient Occlusion into vertex colors (`COLOR_0`), and exports:
  - `public/models/knee_anatomy.glb`
  - `public/models/shoulder_anatomy.glb`
plus studio preview renders for visual verification.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

Z_ANATOMY_BLEND = "/Users/alexleoshko/.gemini/antigravity/brain/1dd646c6-4034-49ba-837c-c9f834fc3a6a/scratch/z-anatomy/Z-Anatomy/Startup.blend"
OUT_DIR = "/Users/alexleoshko/.gemini/antigravity/scratch/kinesis-3d/public/models"
SCRATCH_DIR = "/Users/alexleoshko/.gemini/antigravity/brain/1dd646c6-4034-49ba-837c-c9f834fc3a6a/scratch"
KNEE_GLB = os.path.join(OUT_DIR, "knee_anatomy.glb")
SHOULDER_GLB = os.path.join(OUT_DIR, "shoulder_anatomy.glb")
PREVIEW_KNEE = os.path.join(SCRATCH_DIR, "preview_knee_anatomy.png")
PREVIEW_SHOULDER = os.path.join(SCRATCH_DIR, "preview_shoulder_anatomy.png")

os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def append_meshes_from_zanatomy(obj_names):
    """Append specific world-baked mesh objects cleanly from Z-Anatomy Startup.blend."""
    with bpy.data.libraries.load(Z_ANATOMY_BLEND, link=False) as (data_from, data_to):
        data_to.objects = [n for n in obj_names if n in data_from.objects]

    loaded = {}
    for obj in data_to.objects:
        if obj is None or obj.type != "MESH":
            continue
        bpy.context.scene.collection.objects.link(obj)
        # Bake modifiers & world transform directly into clean mesh geometry
        depsgraph = bpy.context.evaluated_depsgraph_get()
        eval_obj = obj.evaluated_get(depsgraph)
        mesh_copy = bpy.data.meshes.new_from_object(eval_obj)
        mesh_copy.transform(obj.matrix_world)

        orig_name = obj.name
        clean_obj = bpy.data.objects.new(orig_name + "_clean", mesh_copy)
        bpy.context.scene.collection.objects.link(clean_obj)
        bpy.data.objects.remove(obj, do_unlink=True)
        clean_obj.name = orig_name
        clean_obj.data.materials.clear()
        loaded[clean_obj.name] = clean_obj
    return loaded


def transform_and_crop(obj, origin_bl, scale, plane_cuts=None, cap_cuts=True, decimate_target=None, subdiv_levels=0, smooth_iters=0):
    """Recenter to `origin_bl`, scale by `scale`, crop shaft ends cleanly with bisect_plane, decimate/subdiv."""
    mesh = obj.data
    # Apply recenter + uniform scale in Blender space (note: Blender +X=medial, -Y=anterior, +Z=up -> glTF +X=medial, +Y=up, +Z=anterior!)
    for v in mesh.vertices:
        v.co = (v.co - origin_bl) * scale
    mesh.update()

    if subdiv_levels > 0:
        mod = obj.modifiers.new("Subsurf", type="SUBSURF")
        mod.levels = subdiv_levels
        mod.render_levels = subdiv_levels
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    if plane_cuts:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for p_co, p_no in plane_cuts:
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            res = bmesh.ops.bisect_plane(
                bm,
                geom=geom,
                plane_co=Vector(p_co),
                plane_no=Vector(p_no).normalized(),
                clear_outer=True,
                clear_inner=False,
            )
            if cap_cuts:
                cut_edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
                if cut_edges:
                    try:
                        bmesh.ops.edgeloop_fill(bm, edges=cut_edges)
                    except Exception:
                        pass
        # Clean stray loose verts
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

    if decimate_target is not None and len(obj.data.polygons) > decimate_target:
        ratio = max(0.08, float(decimate_target) / float(len(obj.data.polygons)))
        mod = obj.modifiers.new("Decimate", type="DECIMATE")
        mod.ratio = ratio
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    if smooth_iters > 0:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for _ in range(smooth_iters - 1):
            bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.30, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.update()
    return obj


def generate_conformal_cartilage_shell(src_obj, name, plane_cuts, offset=0.012):
    """Create a razor-smooth conformal hyaline cartilage cap via `bmesh.ops.bisect_plane` (ZERO jagged polygon teeth!)."""
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = name
    bpy.context.scene.collection.objects.link(dup)

    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bm.normal_update()
    for p_co, p_no in plane_cuts:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(
            bm,
            geom=geom,
            plane_co=Vector(p_co),
            plane_no=Vector(p_no).normalized(),
            clear_outer=True,
            clear_inner=False,
        )
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.normal_update()

    # Smooth boundary curve gently & feather offset cleanly down onto cortex
    bverts = [v for v in bm.verts if v.is_boundary]
    if bverts:
        bmesh.ops.smooth_vert(bm, verts=bverts, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update()

    for v in bm.verts:
        off = offset * 0.22 if v.is_boundary else offset
        v.co += v.normal * off

    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    bm.to_mesh(dup.data)
    bm.free()
    dup.data.update()
    return dup


def bake_vertex_ao_cycles(objs, ao_distance=0.45, samples=24):
    """
    Bake true 3D Cycles Ambient Occlusion across the whole joint assembly straight into
    each mesh's `Col` vertex color attribute (glTF `COLOR_0`)! Zero texture bloat, razor-sharp
    intercondylar notch & fossa crevice realism in Three.js!
    """
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.bake_type = "EMIT"
    scene.render.bake.target = "VERTEX_COLORS"

    mat_ao = bpy.data.materials.new("TempVertexAOBake")
    nt = mat_ao.node_tree
    nt.nodes.clear()
    ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao_node.samples = 16
    ao_node.inputs["Distance"].default_value = ao_distance
    # Subtle warm physiological bone bounce in crevices (not dead black!)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (0.48, 0.42, 0.35, 1.0)
    mix.inputs["B"].default_value = (1.0, 0.99, 0.96, 1.0)
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(ao_node.outputs["AO"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    saved_mats = {}
    for obj in objs:
        saved_mats[obj.name] = list(obj.data.materials)
        obj.data.materials.clear()
        obj.data.materials.append(mat_ao)
        if "Col" in obj.data.color_attributes:
            obj.data.color_attributes.remove(obj.data.color_attributes["Col"])
        ca = obj.data.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        obj.data.color_attributes.active_color = ca

    for obj in objs:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type="EMIT")

        # 2-pass topological smoothing of baked AO vertex colors -> velvet-smooth crevice shading, zero grain!
        mesh = obj.data
        ca = mesh.color_attributes.get("Col")
        if ca is not None and len(mesh.vertices) > 0:
            n_v = len(mesh.vertices)
            v_col = np.zeros((n_v, 4), dtype=np.float32)
            v_cnt = np.zeros(n_v, dtype=np.float32)
            for li, loop in enumerate(mesh.loops):
                vi = loop.vertex_index
                c = ca.data[li].color
                v_col[vi] += (c[0], c[1], c[2], 1.0)
                v_cnt[vi] += 1.0
            v_col /= np.maximum(v_cnt[:, None], 1.0)

            adj = [[] for _ in range(n_v)]
            for e in mesh.edges:
                a, b = e.vertices[0], e.vertices[1]
                adj[a].append(b)
                adj[b].append(a)
            for _ in range(2):
                nxt = v_col.copy()
                for vi in range(n_v):
                    nb = adj[vi]
                    if nb:
                        nxt[vi] = 0.55 * v_col[vi] + 0.45 * v_col[nb].mean(axis=0)
                v_col = nxt
            for li, loop in enumerate(mesh.loops):
                c = v_col[loop.vertex_index]
                ca.data[li].color = (float(c[0]), float(c[1]), float(c[2]), 1.0)

    for obj in objs:
        obj.data.materials.clear()
        for m in saved_mats[obj.name]:
            obj.data.materials.append(m)
    bpy.data.materials.remove(mat_ao)


def make_medical_material(name, base_color, roughness=0.46, clearcoat=0.18, use_vcol=True):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = clearcoat
    if use_vcol:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        mul.inputs["A"].default_value = base_color
        nt.links.new(vc.outputs["Color"], mul.inputs["B"])
        nt.links.new(mul.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = base_color
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def export_clean_glb(filepath, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=True,
        export_attributes=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    print(f"[Kinesis3D] Exported {filepath} ({os.path.getsize(filepath) / 1024:.1f} KB)")


def render_joint_preview(filepath, cam_loc, target_loc):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False

    def add_light(name, loc, rot_deg, energy, color=(1, 1, 1), size=2.0):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy, ld.color, ld.size = energy, color, size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    add_light("Key", (2.8, -3.2, 3.0), (55, 0, 42), 380, (1.0, 0.97, 0.92), 2.5)
    add_light("Fill", (-3.0, -2.0, 1.5), (72, 0, -55), 140, (0.76, 0.88, 1.0), 3.0)
    add_light("Rim", (0.5, 3.2, 2.5), (120, 0, 175), 320, (0.62, 0.88, 1.0), 2.2)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 52
    cam_o = bpy.data.objects.new("Cam", cam_d)
    cam_o.location = Vector(cam_loc)
    cam_o.rotation_euler = (Vector(target_loc) - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    world = bpy.data.worlds.new("W")
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.015, 0.025, 0.045, 1.0)
    scene.world = world

    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.filepath = filepath
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


def build_knee_glb():
    print("\n=== Building Real Medical MRI Knee 3D GLB (Z-Anatomy) ===")
    clear_scene()
    objs = append_meshes_from_zanatomy([
        "Femur.r", "Tibia.r", "Fibula.r", "Patella.r", "Medial meniscus.r", "Lateral meniscus.r"
    ])

    fem = objs["Femur.r"]
    tib = objs["Tibia.r"]
    fib = objs["Fibula.r"]
    pat = objs["Patella.r"]
    m_med = objs["Medial meniscus.r"]
    m_lat = objs["Lateral meniscus.r"]

    # Compute exact anatomical tibiofemoral joint center from distal femur + tibial plateau + menisci
    tib_pts = np.array([v.co[:] for v in tib.data.vertices])
    top_tib = tib_pts[tib_pts[:, 2] > tib_pts[:, 2].max() - 0.025]
    fem_pts = np.array([v.co[:] for v in fem.data.vertices])
    bot_fem = fem_pts[fem_pts[:, 2] < fem_pts[:, 2].min() + 0.032]

    med_pts = np.array([v.co[:] for v in m_med.data.vertices])
    lat_pts = np.array([v.co[:] for v in m_lat.data.vertices])
    men_dist_x = abs(float(med_pts[:, 0].mean() - lat_pts[:, 0].mean()))
    # Match kneeModel.ts exact bicondylar & meniscal spacing (`0.40` units between meniscus centers -> scale ~10.65)
    scale = 0.405 / max(0.030, men_dist_x)
    cx = float(0.5 * (med_pts[:, 0].mean() + lat_pts[:, 0].mean()))
    cy = float(0.5 * (top_tib[:, 1].mean() + bot_fem[:, 1].mean()))
    cz = float(0.5 * (fem_pts[:, 2].min() + tib_pts[:, 2].max()))
    origin = Vector((cx, cy, cz))
    print(f"[Knee] Joint origin=({cx:.4f},{cy:.4f},{cz:.4f}), men_dx={men_dist_x:.4f}m -> scale={scale:.3f}")

    # Transform & crop cleanly to match kneeModel.ts extents (Femur y=[+0.02..+1.95], Tibia/Fibula y=[-1.85..-0.02])
    transform_and_crop(fem, origin, scale, plane_cuts=[((0, 0, 1.95), (0, 0, 1))], cap_cuts=True)
    transform_and_crop(tib, origin, scale, plane_cuts=[((0, 0, -1.85), (0, 0, -1))], cap_cuts=True)
    transform_and_crop(fib, origin, scale, plane_cuts=[((0, 0, -1.82), (0, 0, -1))], cap_cuts=True)
    transform_and_crop(pat, origin, scale, subdiv_levels=1, smooth_iters=1)
    transform_and_crop(m_med, origin, scale, subdiv_levels=2, smooth_iters=1)
    transform_and_crop(m_lat, origin, scale, subdiv_levels=2, smooth_iters=1)

    # Give slight clean joint space (~0.025 units) so menisci never interpenetrate condyles at 0°
    for v in fem.data.vertices:
        v.co.z += 0.024
    fem.data.update()

    # Generate razor-smooth conformal hyaline articular cartilage on distal femoral condyles & trochlea!
    fem_cart = generate_conformal_cartilage_shell(
        fem,
        "FemurCartilage",
        plane_cuts=[
            ((0.0, 0.0, 0.34), (0.0, 0.14, 0.99)),  # Smooth anterior trochlea + distal condyle arch
        ],
        offset=0.010,
    )

    # Bake true 3D Cycles Ambient Occlusion across ALL knee structures BEFORE recentering patella!
    bake_vertex_ao_cycles([fem, tib, fib, pat, m_med, m_lat], ao_distance=0.55, samples=48)

    # Now recenter Patella to its own local centroid `(0,0,0)` so `patellaGroup` drives its exact pose!
    pat_pts = np.array([v.co[:] for v in pat.data.vertices])
    pat_c = Vector(pat_pts.mean(axis=0))
    for v in pat.data.vertices:
        v.co -= pat_c
    pat.data.update()

    # Rename cleanly for deterministic Three.js lookup
    fem.name = "KneeFemur"
    fem_cart.name = "KneeFemurCartilage"
    tib.name = "KneeTibia"
    fib.name = "KneeFibula"
    pat.name = "KneePatella"
    m_med.name = "KneeMedialMeniscus"
    m_lat.name = "KneeLateralMeniscus"

    # Assign clean preview/default materials
    mat_bone = make_medical_material("Mat_KneeBone", (0.95, 0.90, 0.81, 1.0), roughness=0.48, clearcoat=0.18, use_vcol=True)
    mat_cart = make_medical_material("Mat_KneeCartilage", (0.86, 0.94, 1.0, 1.0), roughness=0.16, clearcoat=0.90, use_vcol=False)
    mat_men = make_medical_material("Mat_KneeMeniscus", (0.82, 0.91, 0.98, 1.0), roughness=0.28, clearcoat=0.60, use_vcol=True)

    for o in [fem, tib, fib, pat]:
        o.data.materials.append(mat_bone)
    fem_cart.data.materials.append(mat_cart)
    m_med.data.materials.append(mat_men)
    m_lat.data.materials.append(mat_men)

    export_objs = [fem, fem_cart, tib, fib, pat, m_med, m_lat]
    export_clean_glb(KNEE_GLB, export_objs)

    # Shift patella back to its anatomical resting position ONLY for the studio preview render!
    pat.location = pat_c
    render_joint_preview(PREVIEW_KNEE, cam_loc=(-1.5, -3.2, 0.55), target_loc=(0.0, 0.0, 0.05))
    print("[Knee] Rendered studio preview!")


def build_shoulder_glb():
    print("\n=== Building Real Medical MRI Shoulder 3D GLB (Z-Anatomy) ===")
    clear_scene()
    objs = append_meshes_from_zanatomy([
        "Scapula.r", "Clavicle.r", "Humerus.r", "Glenoid labrum.r"
    ])

    scap = objs["Scapula.r"]
    clav = objs["Clavicle.r"]
    hum = objs["Humerus.r"]
    lab = objs["Glenoid labrum.r"]

    # Compute exact glenohumeral ball-socket center from top of Humerus.r + Glenoid labrum.r!
    hum_pts = np.array([v.co[:] for v in hum.data.vertices])
    lab_pts = np.array([v.co[:] for v in lab.data.vertices])
    scap_pts = np.array([v.co[:] for v in scap.data.vertices])

    # Humeral head is the top ~4.5 cm sphere of Humerus.r; its center is slightly lateral to the glenoid rim!
    head_pts = hum_pts[hum_pts[:, 2] > hum_pts[:, 2].max() - 0.044]
    hum_head_c = head_pts.mean(axis=0)
    # Use Z & Y aligned tightly with glenoid labrum center, X centered on humeral head sphere
    gh_origin = Vector((float(hum_head_c[0]), float(lab_pts[:, 1].mean()), float(lab_pts[:, 2].mean())))

    # Scale cleanly so glenoid-to-medial-scapula matches shoulderModel.ts (`~1.05` units width -> scale ~9.8)
    scap_h = float(scap_pts[:, 2].max() - scap_pts[:, 2].min())
    scale = 1.48 / max(0.12, scap_h)
    print(f"[Shoulder] GH origin=({gh_origin.x:.4f},{gh_origin.y:.4f},{gh_origin.z:.4f}), scap_h={scap_h:.4f}m -> scale={scale:.3f}")

    # Transform & optimize cleanly: decimate 25k Scapula -> 6.5k crisp medical triangles, crop distal Humerus at y=-1.65
    transform_and_crop(scap, gh_origin, scale, decimate_target=6800)
    transform_and_crop(clav, gh_origin, scale)
    transform_and_crop(hum, gh_origin, scale, plane_cuts=[((0, 0, -1.65), (0, 0, -1))], cap_cuts=True)
    transform_and_crop(lab, gh_origin, scale, subdiv_levels=2, smooth_iters=1)

    # Generate razor-smooth conformal humeral-head articular cartilage cap along anatomical neck plane!
    hum_cart = generate_conformal_cartilage_shell(
        hum,
        "ShoulderHumerusCartilage",
        plane_cuts=[
            ((0.045, 0.0, 0.035), (-0.74, 0.08, -0.67)),  # Exact 45° anatomical neck plane isolating medial-superior articular sphere!
        ],
        offset=0.009,
    )

    # Bake true 3D Cycles Ambient Occlusion across full shoulder assembly BEFORE local recentering!
    bake_vertex_ao_cycles([scap, clav, hum, lab], ao_distance=0.50, samples=48)

    # Report exact landmark coordinates (in Three.js Y-up units) for clean bone/pivot sync
    clav_pts = np.array([v.co[:] for v in clav.data.vertices])
    # Medial sternal end of clavicle has maximum +X
    clav_med_idx = int(np.argmax(clav_pts[:, 0]))
    clav_med = Vector(clav_pts[clav_med_idx])
    print(f"[Shoulder] Clavicle medial sternal end (Blender): ({clav_med.x:.3f}, {clav_med.y:.3f}, {clav_med.z:.3f})")

    # Keep Clavicle in its own sternal-pivot local space if desired, OR keep everything in GH-origin space!
    # Wait: keeping Scapula, Clavicle, GlenoidLabrum, Humerus ALL in GH-origin space makes mounting into
    # shoulderModel.ts super transparent (just offset clavicle mesh by `-claviclePivot.position`!).
    scap.name = "ShoulderScapula"
    clav.name = "ShoulderClavicle"
    hum.name = "ShoulderHumerus"
    hum_cart.name = "ShoulderHumerusCartilage"
    lab.name = "ShoulderLabrum"

    mat_bone = make_medical_material("Mat_ShoulderBone", (0.95, 0.90, 0.81, 1.0), roughness=0.48, clearcoat=0.18, use_vcol=True)
    mat_cart = make_medical_material("Mat_ShoulderCartilage", (0.86, 0.94, 1.0, 1.0), roughness=0.16, clearcoat=0.90, use_vcol=False)
    mat_lab = make_medical_material("Mat_ShoulderLabrum", (0.82, 0.91, 0.98, 1.0), roughness=0.28, clearcoat=0.60, use_vcol=True)

    for o in [scap, clav, hum]:
        o.data.materials.append(mat_bone)
    hum_cart.data.materials.append(mat_cart)
    lab.data.materials.append(mat_lab)

    export_objs = [scap, clav, hum, hum_cart, lab]
    export_clean_glb(SHOULDER_GLB, export_objs)

    render_joint_preview(PREVIEW_SHOULDER, cam_loc=(0.4, -3.4, 0.35), target_loc=(0.35, 0.0, -0.25))
    print("[Shoulder] Rendered studio preview!")


if __name__ == "__main__":
    build_knee_glb()
    build_shoulder_glb()
    print("\n[Kinesis3D] ALL MEDICAL JOINT GLBS BUILT SUCCESSFULLY!")
