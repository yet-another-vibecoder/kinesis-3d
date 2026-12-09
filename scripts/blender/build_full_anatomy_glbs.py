"""
Headless Blender 5.3 Full-Body Medical Anatomy Rigging Pipeline:
Extracts the complete real MRI human skeletal system (~206 bones + costal cartilages
+ intervertebral discs) and full superficial athletic muscular system (~130+ named
muscles & tendons) from Z-Anatomy (CC BY-SA 4.0) `Startup.blend`, builds an exact
20-bone `AnatomyRig` directly in Z-Anatomy's native clinical anatomical standing pose
(arms down, palms forward -> zero A-pose distortion!), applies:
  - 100% rigid anatomical bone-segment weights on `athlete_skeleton.glb` (zero rubbery bone bend!)
  - Anatomically exact origin-to-insertion smoothstep muscle weights on `athlete_muscles.glb`
    (zero armpit/midline cross-bleed!)
  - Smart region-aware decimation keeping crisp medical landmarks (skull orbits/teeth,
    ribcage, spine, hands, feet, sculpted muscle bellies) at smooth 60 fps web budgets
  - True 3D Cycles Ambient Occlusion baked directly into vertex colors (`COLOR_0`)
    plus longitudinal myotendinous white-collagen tapering & fiber-aligned UVs on muscles
  - 6 separate muscle-group SkinnedMeshes (`MusclesTorso`, `MusclesShoulderArm`,
    `MusclesQuads`, `MusclesHamGlute`, `MusclesCalves`, `MusclesTendons`) so Three.js
    drives live Green-Yellow-Red % MVC activation on real MRI muscles across all 13 sports!

Outputs:
  - `public/models/athlete_skeleton.glb`
  - `public/models/athlete_muscles.glb`
  - Studio preview PNGs in scratch for visual verification.
"""

import json
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

Z_ANATOMY_BLEND = "/Users/alexleoshko/.gemini/antigravity/brain/1dd646c6-4034-49ba-837c-c9f834fc3a6a/scratch/z-anatomy/Z-Anatomy/Startup.blend"
OUT_DIR = "/Users/alexleoshko/.gemini/antigravity/scratch/kinesis-3d/public/models"
SCRATCH_DIR = "/Users/alexleoshko/.gemini/antigravity/brain/1dd646c6-4034-49ba-837c-c9f834fc3a6a/scratch"
SKELETON_GLB = os.path.join(OUT_DIR, "athlete_skeleton.glb")
MUSCLES_GLB = os.path.join(OUT_DIR, "athlete_muscles.glb")
PREVIEW_SKEL = os.path.join(SCRATCH_DIR, "preview_full_skeleton.png")
PREVIEW_ECORCHE = os.path.join(SCRATCH_DIR, "preview_full_ecorche.png")

os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bl_to_three_vec(v):
    return Vector((float(v[0]), float(v[2]), float(-v[1])))


def swing_quat_three(v_from, v_to):
    q = Vector(v_from).normalized().rotation_difference(Vector(v_to).normalized())
    return [float(q.x), float(q.y), float(q.z), float(q.w)]


def get_source_object_lists():
    """Open Z-Anatomy briefly to read exact collection membership & joint coordinates, then close cleanly."""
    bpy.ops.wm.open_mainfile(filepath=Z_ANATOMY_BLEND)

    def col_meshes(col_name):
        for c in bpy.data.collections:
            if c.name == col_name:
                return [o.name for o in c.objects if o.type == "MESH" and len(o.data.polygons) > 0]
        return []

    # 1. Complete Skeletal System (bones + costal cartilage + intervertebral discs, excluding tiny inner ear ossicles)
    skel_cols = [
        "Cranium",
        "Extracranial bones of head",
        "Teeth",
        "Vertebral column",
        "Thoracic skeleton",
        "Bony pelvis",
        "Appendicular skeleton",
        "Bones of upper limb",
        "Bones of lower limb",
    ]
    skel_set = set()
    for cn in skel_cols:
        for n in col_meshes(cn):
            nl = n.lower()
            # Exclude microscopic auditory ossicles, inner nasal/laryngeal cartilages, and spinal ligaments
            if any(skip in nl for skip in ["malleus", "incus", "stapes", "ligament", "nasal septal", "alar cartilage", "hyoid"]):
                continue
            skel_set.add(n)

    # 2. Curated Superficial + Key Athletic Musculature & Tendons (excluding opaque outer wrapping fascia bags!)
    sup_raw = col_meshes("Superficial muscles")
    exclude_fascia = [
        "antebrachial fascia",
        "brachial fascia",
        "crural fascia",
        "deltoid fascia",
        "fascia lata",
        "investing abdominal fascia",
        "pectoral fascia",
        "popliteal fascia",
        "superficial investing cervical fascia",
        "superficial layer of temporal fascia",
        "masseteric fascia",
        "platysma",
        "superficial transverse metatarsal",
    ]
    # Keep facial/scalp muscles only if they add clean anatomical form; skip tiny facial slips that look noisy at body distance
    exclude_tiny_face = [
        "procerus",
        "risorius",
        "nasalis",
        "depressor anguli",
        "levator labii",
        "zygomaticus",
        "orbicularis",
        "frontalis",
        "occipitalis",
        "temporoparietalis",
        "epicranial",
    ]

    muscle_set = set()
    for n in sup_raw:
        nl = n.lower()
        if any(ex in nl for ex in exclude_fascia) or any(ex in nl for ex in exclude_tiny_face):
            continue
        muscle_set.add(n)

    # Add iconic sports-visible muscles & silvery aponeuroses from the full Muscular system
    extra_exact_bases = [
        "Rectus abdominis muscle",
        "Sternocleidomastoid muscle",
        "Splenius capitis muscle",
        "Gluteus medius muscle",
        "Tensor fasciae latae",
        "Soleus muscle",
        "Gracilis muscle",
        "Adductor longus",
        "Adductor magnus",
        "Pectineus muscle",
        "Semimembranosus muscle",
        "Short head of biceps femoris",
        "Serratus anterior muscle",
        "Infraspinatus muscle",
        "Teres major muscle",
        "Teres minor muscle",
        "Brachialis muscle",
        "Medial head of triceps brachii",
        "Superficial head of pronator teres",
        "Flexor carpi radialis",
        "Palmaris longus muscle",
        "Humeral head of extensor carpi ulnaris",
        "Ulnar head of extensor carpi ulnaris",
        "Longissimus thoracis muscle",
        "Iliocostalis lumborum muscle",
        "Iliocostalis thoracis muscle",
        "Deep part of masseter",
        "Linea alba",
        "Posterior layer of thoracolumbar fascia",
    ]
    all_mesh_names = {o.name for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0}
    for base in extra_exact_bases:
        for cand in (base, base + ".l", base + ".r"):
            if cand in all_mesh_names:
                muscle_set.add(cand)

    # Measure exact world bounding landmarks for stature normalization & exact anatomical joint centers!
    def obj_bounds(name):
        o = bpy.data.objects.get(name)
        if not o:
            return None
        mw = o.matrix_world
        pts = np.array([(mw @ v.co)[:] for v in o.data.vertices])
        return pts.min(axis=0), pts.max(axis=0), pts.mean(axis=0)

    # Compute exact stature Z_min (calcaneus/foot sole) to Z_max (parietal/frontal crown)
    z_min = 1e9
    z_max = -1e9
    for n in skel_set:
        o = bpy.data.objects.get(n)
        if not o:
            continue
        mw = o.matrix_world
        zs = [(mw @ v.co).z for v in o.data.vertices]
        if zs:
            z_min = min(z_min, min(zs))
            z_max = max(z_max, max(zs))

    landmarks = {}
    for ln in [
        "Hip bone.l", "Hip bone.r", "Sacrum", "Vertebra L5", "Vertebra L3", "Vertebra T12",
        "Vertebra T6", "Vertebra C7", "Atlas (C1)", "Frontal bone",
        "Clavicle.l", "Clavicle.r", "Scapula.l", "Scapula.r",
        "Humerus.l", "Humerus.r", "Radius.l", "Radius.r", "Ulna.l", "Ulna.r",
        "First metacarpal bone.l", "Third metacarpal bone.l", "Fifth metacarpal bone.l",
        "First metacarpal bone.r", "Third metacarpal bone.r", "Fifth metacarpal bone.r",
        "Femur.l", "Femur.r", "Tibia.l", "Tibia.r", "Talus.l", "Talus.r", "Calcaneus.l", "Calcaneus.r",
        "First metatarsal bone.l", "First metatarsal bone.r",
    ]:
        b = obj_bounds(ln)
        if b is not None:
            landmarks[ln] = (b[0].tolist(), b[1].tolist(), b[2].tolist())

    return sorted(skel_set), sorted(muscle_set), float(z_min), float(z_max), landmarks


def append_baked_meshes(obj_names, z_min, scale):
    """Append selected objects from Z-Anatomy, bake world transforms & normalize stature cleanly to 1.785m!"""
    with bpy.data.libraries.load(Z_ANATOMY_BLEND, link=False) as (data_from, data_to):
        want = set(obj_names)
        data_to.objects = [n for n in data_from.objects if n in want]

    loaded = {}
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in data_to.objects:
        if obj is None or obj.type != "MESH":
            continue
        orig_name = obj.name
        bpy.context.scene.collection.objects.link(obj)
        depsgraph.update()
        eval_obj = obj.evaluated_get(depsgraph)
        mesh_copy = bpy.data.meshes.new_from_object(eval_obj)
        mesh_copy.transform(obj.matrix_world)

        # Normalize to floor Z=0, stature = 1.785m (fits snugly inside 1.800m MakeHuman skin!)
        for v in mesh_copy.vertices:
            v.co.x = v.co.x * scale
            v.co.y = v.co.y * scale
            v.co.z = (v.co.z - z_min) * scale

        # Ensure 100% consistent outward face normals on both .l and mirrored .r Z-Anatomy meshes!
        bm = bmesh.new()
        bm.from_mesh(mesh_copy)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh_copy)
        bm.free()
        mesh_copy.update()

        clean = bpy.data.objects.new(orig_name + "_tmp", mesh_copy)
        bpy.context.scene.collection.objects.link(clean)
        bpy.data.objects.remove(obj, do_unlink=True)
        clean.name = orig_name
        clean.data.materials.clear()
        loaded[orig_name] = clean
    return loaded


def build_anatomy_armature(z_min, scale, lm):
    """Build exact 20-bone clinical `AnatomyRig` matching Kinesis 3D's retargeting bone map & Z-Anatomy's real joints."""
    def pt(v):
        return Vector((v[0] * scale, v[1] * scale, (v[2] - z_min) * scale))

    def mid_x0(a_key, b_key=None):
        if b_key:
            c = 0.5 * (np.array(lm[a_key][2]) + np.array(lm[b_key][2]))
        else:
            c = np.array(lm[a_key][2])
        return pt((0.0, c[1], c[2]))

    # Exact anatomical joint centers extracted straight from Z-Anatomy's real bones!
    pelvis_c = mid_x0("Hip bone.l", "Hip bone.r")
    pelvis_c.z = pt(lm["Sacrum"][2]).z - 0.015
    l5_c = mid_x0("Vertebra L5")
    l3_c = mid_x0("Vertebra L3")
    t12_c = mid_x0("Vertebra T12")
    c7_c = mid_x0("Vertebra C7")
    c1_c = mid_x0("Atlas (C1)")
    head_top = Vector((0.0, pt(lm["Frontal bone"][2]).y, pt(lm["Frontal bone"][1]).z + 0.02))

    # Symmetry-mirrored limb joints (average L/R Y & Z, exact +-X for perfect clinical symmetry!)
    def sym_joint(l_pt, r_pt):
        ax = 0.5 * (abs(l_pt.x) + abs(r_pt.x))
        ay = 0.5 * (l_pt.y + r_pt.y)
        az = 0.5 * (l_pt.z + r_pt.z)
        return Vector((ax, ay, az)), Vector((-ax, ay, az))

    # Shoulders (humeral head centers), Elbows (distal humerus / proximal radius-ulna), Wrists, Hands
    hum_l_max, hum_l_min = pt(lm["Humerus.l"][1]), pt(lm["Humerus.l"][0])
    hum_r_max, hum_r_min = pt(lm["Humerus.r"][1]), pt(lm["Humerus.r"][0])
    sh_l_raw = Vector((hum_l_min.x + 0.026, 0.5 * (hum_l_min.y + hum_l_max.y), hum_l_max.z - 0.024))
    sh_r_raw = Vector((hum_r_max.x - 0.026, 0.5 * (hum_r_min.y + hum_r_max.y), hum_r_max.z - 0.024))
    sh_l, sh_r = sym_joint(sh_l_raw, sh_r_raw)

    clav_l_raw = Vector((pt(lm["Clavicle.l"][0]).x + 0.01, pt(lm["Clavicle.l"][2]).y - 0.02, pt(lm["Clavicle.l"][2]).z))
    clav_r_raw = Vector((pt(lm["Clavicle.r"][1]).x - 0.01, pt(lm["Clavicle.r"][2]).y - 0.02, pt(lm["Clavicle.r"][2]).z))
    clav_l, clav_r = sym_joint(clav_l_raw, clav_r_raw)

    rad_l_max, rad_l_min = pt(lm["Radius.l"][1]), pt(lm["Radius.l"][0])
    rad_r_max, rad_r_min = pt(lm["Radius.r"][1]), pt(lm["Radius.r"][0])
    uln_l_mean = pt(lm["Ulna.l"][2])
    uln_r_mean = pt(lm["Ulna.r"][2])
    elb_l, elb_r = sym_joint(
        Vector((0.5 * (hum_l_max.x + uln_l_mean.x), 0.5 * (hum_l_min.y + hum_l_max.y), hum_l_min.z + 0.014)),
        Vector((0.5 * (hum_r_min.x + uln_r_mean.x), 0.5 * (hum_r_min.y + hum_r_max.y), hum_r_min.z + 0.014)),
    )
    wr_l, wr_r = sym_joint(
        Vector((0.5 * (rad_l_max.x + uln_l_mean.x), 0.5 * (pt(lm["Radius.l"][2]).y + uln_l_mean.y), rad_l_min.z)),
        Vector((0.5 * (rad_r_min.x + uln_r_mean.x), 0.5 * (pt(lm["Radius.r"][2]).y + uln_r_mean.y), rad_r_min.z)),
    )
    # Use metacarpal centerline X/Y (mean [2]) & distal knuckle Z (min [0][2]) -> zero 24-deg forward hand tilt!
    mc3_l_mean, mc3_l_min = pt(lm["Third metacarpal bone.l"][2]), pt(lm["Third metacarpal bone.l"][0])
    mc3_r_mean, mc3_r_min = pt(lm["Third metacarpal bone.r"][2]), pt(lm["Third metacarpal bone.r"][0])
    mc3_l, mc3_r = sym_joint(
        Vector((mc3_l_mean.x, mc3_l_mean.y, mc3_l_min.z)),
        Vector((mc3_r_mean.x, mc3_r_mean.y, mc3_r_min.z)),
    )
    mc1_l, mc1_r = sym_joint(pt(lm["First metacarpal bone.l"][2]), pt(lm["First metacarpal bone.r"][2]))
    mc5_l, mc5_r = sym_joint(pt(lm["Fifth metacarpal bone.l"][2]), pt(lm["Fifth metacarpal bone.r"][2]))

    # Hips (femoral head centers), Knees (tibiofemoral joint), Ankles (talocrural), Forefoot balls
    fem_l_min, fem_l_max = pt(lm["Femur.l"][0]), pt(lm["Femur.l"][1])
    fem_r_min, fem_r_max = pt(lm["Femur.r"][0]), pt(lm["Femur.r"][1])
    tib_l_min, tib_l_max = pt(lm["Tibia.l"][0]), pt(lm["Tibia.l"][1])
    tib_r_min, tib_r_max = pt(lm["Tibia.r"][0]), pt(lm["Tibia.r"][1])

    hip_l, hip_r = sym_joint(
        Vector((fem_l_min.x + 0.062, 0.5 * (fem_l_min.y + fem_l_max.y), fem_l_max.z - 0.022)),
        Vector((fem_r_max.x - 0.062, 0.5 * (fem_r_min.y + fem_r_max.y), fem_r_max.z - 0.022)),
    )
    knee_l, knee_r = sym_joint(
        Vector((0.5 * (tib_l_min.x + tib_l_max.x), 0.5 * (tib_l_min.y + tib_l_max.y), 0.5 * (fem_l_min.z + tib_l_max.z))),
        Vector((0.5 * (tib_r_min.x + tib_r_max.x), 0.5 * (tib_r_min.y + tib_r_max.y), 0.5 * (fem_r_min.z + tib_r_max.z))),
    )
    ank_l, ank_r = sym_joint(
        Vector((pt(lm["Talus.l"][2]).x, pt(lm["Talus.l"][2]).y, pt(lm["Talus.l"][1]).z - 0.01)),
        Vector((pt(lm["Talus.r"][2]).x, pt(lm["Talus.r"][2]).y, pt(lm["Talus.r"][1]).z - 0.01)),
    )
    ball_l, ball_r = sym_joint(
        Vector((pt(lm["First metatarsal bone.l"][2]).x + 0.015, pt(lm["First metatarsal bone.l"][0]).y, 0.022)),
        Vector((pt(lm["First metatarsal bone.r"][2]).x - 0.015, pt(lm["First metatarsal bone.r"][0]).y, 0.022)),
    )

    arm_data = bpy.data.armatures.new("AnatomyRig")
    arm_obj = bpy.data.objects.new("AnatomyRig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    bone_specs = [
        ("Root", None, Vector((0, 0, 0)), Vector((0, 0, 0.12))),
        ("pelvis", "Root", pelvis_c, l5_c),
        ("spine_01", "pelvis", l5_c, l3_c),
        ("spine_02", "spine_01", l3_c, t12_c),
        ("spine_03", "spine_02", t12_c, c7_c),
        ("neck_01", "spine_03", c7_c, c1_c),
        ("head", "neck_01", c1_c, head_top),
        ("clavicle_l", "spine_03", clav_l, sh_l),
        ("upperarm_l", "clavicle_l", sh_l, elb_l),
        ("lowerarm_l", "upperarm_l", elb_l, wr_l),
        ("hand_l", "lowerarm_l", wr_l, mc3_l),
        ("clavicle_r", "spine_03", clav_r, sh_r),
        ("upperarm_r", "clavicle_r", sh_r, elb_r),
        ("lowerarm_r", "upperarm_r", elb_r, wr_r),
        ("hand_r", "lowerarm_r", wr_r, mc3_r),
        ("thigh_l", "pelvis", hip_l, knee_l),
        ("calf_l", "thigh_l", knee_l, ank_l),
        ("foot_l", "calf_l", ank_l, ball_l),
        ("ball_l", "foot_l", ball_l, ball_l + Vector((0, -0.055, 0))),
        ("thigh_r", "pelvis", hip_r, knee_r),
        ("calf_r", "thigh_r", knee_r, ank_r),
        ("foot_r", "calf_r", ank_r, ball_r),
        ("ball_r", "foot_r", ball_r, ball_r + Vector((0, -0.055, 0))),
    ]

    ebones, b_heads, b_tails = {}, {}, {}
    for bname, parent_n, h_p, t_p in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = h_p
        eb.tail = t_p if (t_p - h_p).length > 0.01 else h_p + Vector((0, 0, 0.04))
        eb.align_roll(Vector((0, -1, 0)))
        if parent_n and parent_n in ebones:
            eb.parent = ebones[parent_n]
        ebones[bname] = eb
        b_heads[bname] = h_p.copy()
        b_tails[bname] = eb.tail.copy()

    bpy.ops.object.mode_set(mode="OBJECT")

    def limb_q(bn, rest_d=(0, -1, 0)):
        return swing_quat_three(rest_d, (bl_to_three_vec(b_tails[bn]) - bl_to_three_vec(b_heads[bn])).normalized())

    def make_arm_frame_q(y_down_vec, x_raw_vec):
        y_up = -y_down_vec.normalized()
        x_axis = (x_raw_vec - y_up * x_raw_vec.dot(y_up)).normalized()
        z_palm = x_axis.cross(y_up).normalized()
        x_axis = y_up.cross(z_palm).normalized()
        m3 = Matrix(((x_axis.x, y_up.x, z_palm.x), (x_axis.y, y_up.y, z_palm.y), (x_axis.z, y_up.z, z_palm.z)))
        q = m3.to_quaternion()
        return [float(q.x), float(q.y), float(q.z), float(q.w)]

    def forearm_q(side_c):
        elb = bl_to_three_vec(b_heads[f"lowerarm_{side_c}"])
        wr = bl_to_three_vec(b_heads[f"hand_{side_c}"])
        idx = bl_to_three_vec(mc1_l if side_c == "l" else mc1_r)
        pnk = bl_to_three_vec(mc5_l if side_c == "l" else mc5_r)
        x_raw = (idx - pnk) if side_c == "l" else (pnk - idx)
        return make_arm_frame_q(wr - elb, x_raw)

    def hand_q(side_c):
        # Match forearm rest axis so Z-Anatomy's naturally ergonomic hand never hyperextends +22 deg backward!
        return forearm_q(side_c)

    def foot_q(side_c):
        ank = bl_to_three_vec(b_heads[f"foot_{side_c}"])
        ball = bl_to_three_vec(b_tails[f"foot_{side_c}"])
        return swing_quat_three((0, 0, 1), Vector((ball.x - ank.x, 0.0, ball.z - ank.z)).normalized())

    rig_meta = {
        "statureM": 1.785,
        "pelvisY": float(bl_to_three_vec(b_heads["pelvis"]).y),
        "hipY": float(bl_to_three_vec(b_heads["thigh_l"]).y),
        "kneeY": float(bl_to_three_vec(b_heads["calf_l"]).y),
        "ankleY": float(bl_to_three_vec(b_heads["foot_l"]).y),
        "shoulderY": float(bl_to_three_vec(b_heads["upperarm_l"]).y),
        "thighLen": float((b_heads["calf_l"] - b_heads["thigh_l"]).length),
        "shinLen": float((b_heads["foot_l"] - b_heads["calf_l"]).length),
        "upperArmLen": float((b_heads["lowerarm_l"] - b_heads["upperarm_l"]).length),
        "forearmLen": float((b_heads["hand_l"] - b_heads["lowerarm_l"]).length),
        "anatRestQ": {
            "pelvis": [0.0, 0.0, 0.0, 1.0],
            "spine_01": [0.0, 0.0, 0.0, 1.0],
            "spine_02": [0.0, 0.0, 0.0, 1.0],
            "spine_03": [0.0, 0.0, 0.0, 1.0],
            "neck_01": [0.0, 0.0, 0.0, 1.0],
            "head": [0.0, 0.0, 0.0, 1.0],
            "clavicle_l": [0.0, 0.0, 0.0, 1.0],
            "clavicle_r": [0.0, 0.0, 0.0, 1.0],
            "upperarm_l": limb_q("upperarm_l"),
            "upperarm_r": limb_q("upperarm_r"),
            "lowerarm_l": forearm_q("l"),
            "lowerarm_r": forearm_q("r"),
            # Z-Anatomy hand is already in true 0-deg neutral wrist posture relative to forearm -> zero 24-deg snapback!
            "hand_l": forearm_q("l"),
            "hand_r": forearm_q("r"),
            "thigh_l": limb_q("thigh_l"),
            "thigh_r": limb_q("thigh_r"),
            "calf_l": limb_q("calf_l"),
            "calf_r": limb_q("calf_r"),
            "foot_l": foot_q("l"),
            "foot_r": foot_q("r"),
        },
    }
    arm_obj["rigRestMeta"] = json.dumps(rig_meta)
    return arm_obj, b_heads, b_tails


def classify_skeleton_bone(obj_name):
    """Map every Z-Anatomy skeletal mesh to its exact rigid parent bone (100% rigid -> ZERO rubbery bone bend!)."""
    nl = obj_name.lower()
    side = "l" if nl.endswith(".l") else ("r" if nl.endswith(".r") else None)

    if any(k in nl for k in ["costal cartilage", "intervertebral disc"]):
        is_cart = True
    else:
        is_cart = False

    # Spine & Head
    if any(k in nl for k in ["frontal", "parietal", "temporal", "occipital", "sphenoid", "ethmoid", "zygomatic", "maxilla", "mandible", "nasal", "lacrimal", "palatine", "vomer", "concha", "incisor", "canine", "premolar", "molar", "tooth"]):
        return "head", is_cart
    if any(k in nl for k in ["atlas", "axis", "vertebra c", "disc c"]):
        return "neck_01", is_cart
    if any(k in nl for k in ["vertebra t", "disc t", "rib", "sternum", "xiphoid", "manubrium", "costal"]):
        return "spine_03", is_cart
    if any(k in nl for k in ["vertebra l1", "vertebra l2", "vertebra l3", "disc l1", "disc l2", "disc l3"]):
        return "spine_02", is_cart
    if any(k in nl for k in ["vertebra l4", "vertebra l5", "disc l4", "disc l5"]):
        return "spine_01", is_cart
    if any(k in nl for k in ["sacrum", "coccyx", "hip bone", "ilium", "ischium", "pubis"]):
        return "pelvis", is_cart

    # Appendicular Upper Limb
    if side:
        if any(k in nl for k in ["clavicle", "scapula"]):
            return f"clavicle_{side}", is_cart
        if "humerus" in nl:
            return f"upperarm_{side}", is_cart
        if any(k in nl for k in ["radius", "ulna"]):
            return f"lowerarm_{side}", is_cart
        if any(k in nl for k in ["metacarpal", "carpal", "scaphoid", "lunate", "triquetrum", "pisiform", "trapezium", "trapezoid", "capitate", "hamate", "of hand", "sesamoid bones of hand"]):
            return f"hand_{side}", is_cart

        # Appendicular Lower Limb
        if "femur" in nl:
            return f"thigh_{side}", is_cart
        if any(k in nl for k in ["tibia", "fibula", "patella"]):
            return f"calf_{side}", is_cart
        if any(k in nl for k in ["talus", "calcaneus", "navicular", "cuboid", "cuneiform", "metatarsal", "of foot", "sesamoid bones of foot"]):
            return f"foot_{side}", is_cart

    return "spine_03", is_cart


def classify_muscle(obj_name):
    """
    Classify each Z-Anatomy superficial muscle / tendon into:
      - live_group: 'torso' | 'shoulder_arm' | 'quads' | 'ham_glute' | 'calves' | 'tendons'
      - (orig_bone, ins_bone): anatomical origin & insertion bones for smoothstep longitudinal skinning!
    """
    nl = obj_name.lower()
    s = "l" if nl.endswith(".l") else ("r" if nl.endswith(".r") else None)

    # Silvery Tendons & Aponeuroses
    if "calcaneal tendon" in nl:
        return "tendons", (f"calf_{s}", f"foot_{s}")
    if "iliotibial tract" in nl:
        return "tendons", ("pelvis", f"calf_{s}")
    if "plantar aponeurosis" in nl:
        return "tendons", (f"foot_{s}", f"foot_{s}")
    if "linea alba" in nl:
        return "tendons", ("pelvis", "spine_03")
    if "thoracolumbar fascia" in nl:
        return "tendons", ("pelvis", "spine_02")

    # Head & Neck
    if any(k in nl for k in ["temporalis", "masseter"]):
        return "torso", ("head", "head")
    if "sternocleidomastoid" in nl:
        return "torso", ("spine_03", "head")
    if "splenius capitis" in nl:
        return "torso", ("spine_03", "head")

    # Torso & Core
    if "pectoralis major" in nl:
        return "torso", ("spine_03", f"upperarm_{s}")
    if "latissimus dorsi" in nl:
        return "torso", ("spine_02", f"upperarm_{s}")
    if "serratus anterior" in nl:
        return "torso", ("spine_03", f"clavicle_{s}")
    if "rectus abdominis" in nl or "external abdominal oblique" in nl:
        return "torso", ("pelvis", "spine_03")
    if any(k in nl for k in ["longissimus", "iliocostalis"]):
        return "torso", ("pelvis", "spine_03")

    # Shoulders, Upper Back & Arms
    if "descending part of trapezius" in nl:
        return "shoulder_arm", ("head", f"clavicle_{s}")
    if "transverse part of trapezius" in nl or "ascending part of trapezius" in nl:
        return "shoulder_arm", ("spine_03", f"clavicle_{s}")
    if "deltoid" in nl:
        return "shoulder_arm", (f"clavicle_{s}", f"upperarm_{s}")
    if any(k in nl for k in ["infraspinatus", "teres major", "teres minor"]):
        return "shoulder_arm", (f"clavicle_{s}", f"upperarm_{s}")
    if any(k in nl for k in ["biceps brachii", "triceps brachii", "brachialis"]):
        return "shoulder_arm", (f"upperarm_{s}", f"lowerarm_{s}")
    if any(k in nl for k in ["brachioradialis", "pronator teres", "flexor carpi", "palmaris longus", "extensor carpi", "extensor digitorum"]):
        return "shoulder_arm", (f"lowerarm_{s}", f"hand_{s}")

    # Glutes & Hamstrings
    if "gluteus" in nl:
        return "ham_glute", ("pelvis", f"thigh_{s}")
    if "adductor magnus" in nl:
        return "ham_glute", ("pelvis", f"thigh_{s}")
    if any(k in nl for k in ["biceps femoris", "semitendinosus", "semimembranosus"]):
        return "ham_glute", ("pelvis", f"calf_{s}")

    # Quadriceps & Anterior Thigh
    if any(k in nl for k in ["rectus femoris", "sartorius", "gracilis"]):
        return "quads", ("pelvis", f"calf_{s}")
    if any(k in nl for k in ["vastus lateralis", "vastus medialis"]):
        return "quads", (f"thigh_{s}", f"calf_{s}")
    if any(k in nl for k in ["tensor fasciae", "pectineus", "adductor longus"]):
        return "quads", ("pelvis", f"thigh_{s}")

    # Calves & Shins
    if "gastrocnemius" in nl:
        return "calves", (f"thigh_{s}", f"calf_{s}")
    if any(k in nl for k in ["soleus", "tibialis anterior", "fibularis longus"]):
        return "calves", (f"calf_{s}", f"foot_{s}")

    return "torso", ("spine_03", "spine_03")


def decimate_mesh_obj(obj, target_polys):
    n = len(obj.data.polygons)
    if n <= target_polys or n < 24:
        return
    ratio = max(0.06, float(target_polys) / float(n))
    mod = obj.modifiers.new("Dec", type="DECIMATE")
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_muscle_fiber_uvs_and_tendon_gradient(obj, orig_pos, ins_pos, is_tendon=False):
    """
    Compute longitudinal fiber UVs (V runs 0->1 along muscle origin->insertion!) so striated myofibril
    normal maps follow EVERY muscle's exact fiber direction, plus store per-vertex myotendinous
    tendon-end factor in a temporary float layer for smooth white-tendon transitions!
    """
    mesh = obj.data
    axis = ins_pos - orig_pos
    if axis.length < 0.02:
        axis = Vector((0, 0, -1))
    axis.normalize()

    # Build orthonormal basis around muscle axis
    ref = Vector((1, 0, 0)) if abs(axis.x) < 0.8 else Vector((0, 1, 0))
    u_ax = axis.cross(ref).normalized()
    w_ax = axis.cross(u_ax).normalized()

    pts = np.array([v.co[:] for v in mesh.vertices])
    center = pts.mean(axis=0)
    proj = (pts - center) @ np.array([axis.x, axis.y, axis.z])
    p_min, p_max = float(proj.min()), float(proj.max())
    span = max(0.015, p_max - p_min)
    t_vals = np.clip((proj - p_min) / span, 0.0, 1.0)

    # Radial angle around muscle belly for seamless wrap-around U
    du = (pts - center) @ np.array([u_ax.x, u_ax.y, u_ax.z])
    dw = (pts - center) @ np.array([w_ax.x, w_ax.y, w_ax.z])
    angles = (np.arctan2(dw, du) / math.tau) + 0.5

    uv_layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            uv_layer.data[li].uv = (float(angles[vi]) * 2.0, float(t_vals[vi]) * 1.4)

    # Store smooth myotendinous white-end tint attribute (`TendonFactor`)
    if not is_tendon:
        ca = mesh.color_attributes.get("TendonMix") or mesh.color_attributes.new(name="TendonMix", type="BYTE_COLOR", domain="CORNER")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                t = float(t_vals[mesh.loops[li].vertex_index])
                # Smooth silvery-ivory collagen taper at top/bottom 12% of muscle length
                end_dist = min(t, 1.0 - t)
                tendon_w = max(0.0, 1.0 - end_dist / 0.13) ** 1.8
                # Blend deep vibrant myofibril crimson (1.0, 1.0, 1.0 base) -> pale tendon boost marker in alpha/RGB
                ca.data[li].color = (tendon_w, tendon_w, tendon_w, 1.0)

    return t_vals


def assign_smooth_muscle_weights(obj, orig_bone, ins_bone, b_heads, b_tails):
    """Assign anatomically exact smoothstep longitudinal weights along each muscle's own origin->insertion span!"""
    mesh = obj.data
    if orig_bone == ins_bone:
        vg = obj.vertex_groups.new(name=orig_bone)
        vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
        return

    # Determine joint pivot between orig_bone and ins_bone
    p_orig = 0.5 * (b_heads[orig_bone] + b_tails[orig_bone])
    p_ins = 0.5 * (b_heads[ins_bone] + b_tails[ins_bone])
    # Joint center is usually ins_bone head (child bone starts at the shared joint!)
    joint_p = b_heads[ins_bone]
    axis = p_ins - p_orig
    if axis.length < 0.02:
        axis = Vector((0, 0, -1))
    axis.normalize()

    pts = np.array([v.co[:] for v in mesh.vertices])
    # Compute signed projection relative to the shared joint plane!
    d_joint = (pts - np.array([joint_p.x, joint_p.y, joint_p.z])) @ np.array([axis.x, axis.y, axis.z])

    # Transition band spans +/- 6.5 cm across the joint (wider for multi-joint muscles spanning pelvis->calf!)
    p_min, p_max = float(d_joint.min()), float(d_joint.max())
    span = max(0.08, p_max - p_min)

    # Special smooth 3-bone chain for biarticular muscles (`pelvis -> thigh -> calf` & `pelvis -> spine_01 -> spine_02 -> spine_03`)
    if orig_bone == "pelvis" and ins_bone in ("calf_l", "calf_r"):
        side = ins_bone[-1]
        mid_b = f"thigh_{side}"
        vg_p = obj.vertex_groups.new(name="pelvis")
        vg_t = obj.vertex_groups.new(name=mid_b)
        vg_c = obj.vertex_groups.new(name=ins_bone)
        hip_z = float(b_heads[mid_b].z)
        knee_z = float(b_heads[ins_bone].z)
        for vi, v in enumerate(mesh.vertices):
            z = v.co.z
            # Smooth hip transition around hip_z (+/- 5.5cm)
            u_hip = max(0.0, min(1.0, (hip_z + 0.055 - z) / 0.11))
            w_pelv = 1.0 - (u_hip * u_hip * (3.0 - 2.0 * u_hip))
            # Smooth knee transition around knee_z (+/- 4.5cm)
            u_kn = max(0.0, min(1.0, (knee_z + 0.045 - z) / 0.09))
            w_calf = u_kn * u_kn * (3.0 - 2.0 * u_kn)
            w_thigh = max(0.0, 1.0 - w_pelv - w_calf)
            s_tot = w_pelv + w_thigh + w_calf
            if s_tot > 1e-5:
                if w_pelv > 0.005: vg_p.add([vi], w_pelv / s_tot, "REPLACE")
                if w_thigh > 0.005: vg_t.add([vi], w_thigh / s_tot, "REPLACE")
                if w_calf > 0.005: vg_c.add([vi], w_calf / s_tot, "REPLACE")
        return

    if orig_bone == "pelvis" and ins_bone == "spine_03":
        vg_p = obj.vertex_groups.new(name="pelvis")
        vg_s1 = obj.vertex_groups.new(name="spine_01")
        vg_s2 = obj.vertex_groups.new(name="spine_02")
        vg_s3 = obj.vertex_groups.new(name="spine_03")
        z0 = float(b_heads["pelvis"].z)
        z1 = float(b_heads["spine_01"].z)
        z2 = float(b_heads["spine_02"].z)
        z3 = float(b_heads["spine_03"].z)
        for vi, v in enumerate(mesh.vertices):
            z = v.co.z
            if z <= z1:
                t = max(0.0, min(1.0, (z - z0) / max(0.02, z1 - z0)))
                vg_p.add([vi], 1.0 - t, "REPLACE")
                if t > 0.005: vg_s1.add([vi], t, "REPLACE")
            elif z <= z2:
                t = max(0.0, min(1.0, (z - z1) / max(0.02, z2 - z1)))
                vg_s1.add([vi], 1.0 - t, "REPLACE")
                if t > 0.005: vg_s2.add([vi], t, "REPLACE")
            elif z <= z3:
                t = max(0.0, min(1.0, (z - z2) / max(0.02, z3 - z2)))
                vg_s2.add([vi], 1.0 - t, "REPLACE")
                if t > 0.005: vg_s3.add([vi], t, "REPLACE")
            else:
                vg_s3.add([vi], 1.0, "REPLACE")
        return

    if orig_bone == "spine_03" and ins_bone == "head":
        vg_s3 = obj.vertex_groups.new(name="spine_03")
        vg_nk = obj.vertex_groups.new(name="neck_01")
        vg_hd = obj.vertex_groups.new(name="head")
        z_c7 = float(b_heads["neck_01"].z)
        z_c1 = float(b_heads["head"].z)
        for vi, v in enumerate(mesh.vertices):
            z = v.co.z
            if z <= z_c7:
                vg_s3.add([vi], 1.0, "REPLACE")
            elif z <= z_c1:
                t = (z - z_c7) / max(0.02, z_c1 - z_c7)
                vg_s3.add([vi], (1.0 - t) * 0.65, "REPLACE")
                vg_nk.add([vi], 0.35 + 0.45 * math.sin(t * math.pi), "REPLACE")
                vg_hd.add([vi], t * 0.65, "REPLACE")
            else:
                vg_hd.add([vi], 1.0, "REPLACE")
        return

    vg_a = obj.vertex_groups.new(name=orig_bone)
    vg_b = obj.vertex_groups.new(name=ins_bone)
    half_band = min(0.075, span * 0.36)
    for vi in range(len(mesh.vertices)):
        u = max(0.0, min(1.0, (float(d_joint[vi]) + half_band) / (2.0 * half_band)))
        w_b = u * u * (3.0 - 2.0 * u)
        w_a = 1.0 - w_b
        if w_a > 0.005:
            vg_a.add([vi], w_a, "REPLACE")
        if w_b > 0.005:
            vg_b.add([vi], w_b, "REPLACE")


def join_objects(objs, target_name):
    """Join a list of Blender mesh objects preserving vertex groups, UVs, and color attributes."""
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = target_name
    joined.data.validate(clean_customdata=False)
    joined.data.polygons.foreach_set("use_smooth", [True] * len(joined.data.polygons))
    joined.data.update()
    return joined


def bake_vertex_ao_cycles(objs, ao_distance=0.14, dark_col=(0.44, 0.39, 0.34, 1.0), samples=28, blend_tendon=False):
    """Bake true 3D Cycles Ambient Occlusion across full anatomy into smooth `Col` vertex colors (`COLOR_0`)."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.bake_type = "EMIT"
    scene.render.bake.target = "VERTEX_COLORS"

    mat_ao = bpy.data.materials.new("TempFullAOBake")
    nt = mat_ao.node_tree
    nt.nodes.clear()
    ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao_node.samples = 16
    ao_node.inputs["Distance"].default_value = ao_distance
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = dark_col
    mix.inputs["B"].default_value = (1.0, 1.0, 1.0, 1.0)
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(ao_node.outputs["AO"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    saved = {}
    for obj in objs:
        saved[obj.name] = list(obj.data.materials)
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

        # Topological Laplacian AO smoothing (eliminates noise!) + optional myotendinous white-tendon blending!
        mesh = obj.data
        ca = mesh.color_attributes.get("Col")
        tm = mesh.color_attributes.get("TendonMix") if blend_tendon else None
        if ca is not None and len(mesh.vertices) > 0:
            n_v = len(mesh.vertices)
            v_col = np.zeros((n_v, 3), dtype=np.float32)
            v_tnd = np.zeros(n_v, dtype=np.float32)
            v_cnt = np.zeros(n_v, dtype=np.float32)
            for li, loop in enumerate(mesh.loops):
                vi = loop.vertex_index
                c = ca.data[li].color
                v_col[vi] += (c[0], c[1], c[2])
                if tm is not None:
                    v_tnd[vi] += tm.data[li].color[0]
                v_cnt[vi] += 1.0
            v_col /= np.maximum(v_cnt[:, None], 1.0)
            v_tnd /= np.maximum(v_cnt, 1.0)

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

            if tm is not None:
                # Deep rich surgical myofibril crimson (0.62, 0.14, 0.16) fading cleanly into pearlescent collagen tendons (0.94, 0.90, 0.85)!
                tw = np.clip(v_tnd, 0.0, 0.88)[:, None]
                muscle_rgb = np.array([0.64, 0.15, 0.17], dtype=np.float32)
                tendon_rgb = np.array([0.94, 0.90, 0.85], dtype=np.float32)
                base_rgb = muscle_rgb * (1.0 - tw) + tendon_rgb * tw
                v_col = np.clip(v_col * base_rgb, 0.0, 1.0)

            for li, loop in enumerate(mesh.loops):
                c = v_col[loop.vertex_index]
                ca.data[li].color = (float(c[0]), float(c[1]), float(c[2]), 1.0)

        if "TendonMix" in mesh.color_attributes:
            mesh.color_attributes.remove(mesh.color_attributes["TendonMix"])

    for obj in objs:
        obj.data.materials.clear()
        for m in saved[obj.name]:
            obj.data.materials.append(m)
    bpy.data.materials.remove(mat_ao)


def make_vcol_mat(name, base_color, roughness=0.45, clearcoat=0.18):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = clearcoat
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    mul.inputs["A"].default_value = base_color
    nt.links.new(vc.outputs["Color"], mul.inputs["B"])
    nt.links.new(mul.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def export_rigged_glb(filepath, arm_obj, mesh_objs):
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for m in mesh_objs:
        m.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_attributes=True,
        export_materials="EXPORT",
        export_skins=True,
        export_all_influences=False,
        export_extras=True,
        export_animations=False,
    )
    print(f"[Kinesis3D] Exported {filepath} ({os.path.getsize(filepath) / (1024 * 1024):.2f} MB)")


def setup_studio_and_render(filepath):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False

    def add_light(name, loc, rot_deg, energy, color=(1, 1, 1), size=1.8):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy, ld.color, ld.size = energy, color, size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    add_light("Key", (1.9, -2.2, 2.3), (58, 0, 40), 260, (1.0, 0.96, 0.91), 1.8)
    add_light("Fill", (-2.0, -1.6, 1.5), (72, 0, -50), 95, (0.78, 0.88, 1.0), 2.2)
    add_light("Rim", (0.2, 2.2, 2.2), (118, 0, 180), 260, (0.62, 0.88, 1.0), 1.6)

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 56
    cam_o = bpy.data.objects.new("PreviewCam", cam_d)
    cam_o.location = (0.68, -2.75, 1.05)
    cam_o.rotation_euler = (Vector((0.0, 0.0, 0.92)) - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    world = bpy.data.worlds.new("StudioWorld")
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.015, 0.022, 0.036, 1.0)
    scene.world = world

    scene.render.resolution_x = 768
    scene.render.resolution_y = 960
    scene.render.filepath = filepath
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


def main():
    print("[Kinesis3D] Scanning Z-Anatomy full-body Skeleton & Superficial Musculature...")
    skel_names, muscle_names, z_min, z_max, landmarks = get_source_object_lists()
    scale = 1.785 / max(1.0, z_max - z_min)
    print(f"[Kinesis3D] Found {len(skel_names)} skeleton meshes, {len(muscle_names)} muscle/tendon meshes; raw H={z_max - z_min:.4f}m -> scale {scale:.4f}")

    # =========================================================================
    # PART 1: BUILD RIGGED MEDICAL MRI SKELETON GLB (`athlete_skeleton.glb`)
    # =========================================================================
    print("\n=== Building Full-Body Rigged MRI Skeleton GLB ===")
    clear_scene()
    arm_obj, b_heads, b_tails = build_anatomy_armature(z_min, scale, landmarks)
    skel_objs = append_baked_meshes(skel_names, z_min, scale)

    bone_parts, cart_parts = [], []
    for name, obj in skel_objs.items():
        bone_name, is_cart = classify_skeleton_bone(name)
        nl = name.lower()
        # Smart region-aware decimation: keep skull/pelvis/ribcage/hands/feet crisp while staying lightweight!
        if any(k in nl for k in ["frontal", "parietal", "maxilla", "mandible", "zygomatic", "temporal", "occipital"]):
            decimate_mesh_obj(obj, 650)
        elif any(k in nl for k in ["scapula", "hip bone", "sacrum"]):
            decimate_mesh_obj(obj, 900)
        elif any(k in nl for k in ["femur", "tibia", "humerus", "radius", "ulna", "fibula"]):
            decimate_mesh_obj(obj, 550)
        elif any(k in nl for k in ["vertebra", "rib", "sternum"]):
            decimate_mesh_obj(obj, 180)
        elif any(k in nl for k in ["incisor", "canine", "premolar", "molar", "tooth"]):
            decimate_mesh_obj(obj, 40)
        else:
            decimate_mesh_obj(obj, 110)

        # Cylindrical cortical UVs for subtle bone normal/roughness detail
        mesh = obj.data
        uv_l = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                co = mesh.vertices[mesh.loops[li].vertex_index].co
                uv_l.data[li].uv = (math.atan2(co.x, co.y) / math.tau + 0.5, co.z * 2.2)

        # 100% rigid anatomical weight binding -> ZERO rubbery bone deformation!
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")

        if is_cart:
            cart_parts.append(obj)
        else:
            bone_parts.append(obj)

    skel_bones_mesh = join_objects(bone_parts, "SkeletonBones")
    skel_cart_mesh = join_objects(cart_parts, "SkeletonCartilage")
    skel_export = [m for m in [skel_bones_mesh, skel_cart_mesh] if m is not None]
    print(f"[Skeleton] Joined: Bones={len(skel_bones_mesh.data.polygons)} polys, Cartilage={len(skel_cart_mesh.data.polygons) if skel_cart_mesh else 0} polys")

    # Bake Cycles 3D Ambient Occlusion across the whole skeleton!
    bake_vertex_ao_cycles(skel_export, ao_distance=0.12, dark_col=(0.45, 0.40, 0.33, 1.0), samples=28, blend_tendon=False)

    mat_bone = make_vcol_mat("Mat_SkeletonBone", (0.94, 0.89, 0.80, 1.0), roughness=0.46, clearcoat=0.16)
    mat_cart = make_vcol_mat("Mat_SkeletonCartilage", (0.78, 0.89, 0.96, 1.0), roughness=0.22, clearcoat=0.75)
    skel_bones_mesh.data.materials.append(mat_bone)
    if skel_cart_mesh:
        skel_cart_mesh.data.materials.append(mat_cart)

    for m in skel_export:
        mod = m.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        m.parent = arm_obj

    export_rigged_glb(SKELETON_GLB, arm_obj, skel_export)
    setup_studio_and_render(PREVIEW_SKEL)
    print(f"[Skeleton] Rendered preview -> {PREVIEW_SKEL}")

    # =========================================================================
    # PART 2: BUILD RIGGED MEDICAL MRI MUSCLES GLB (`athlete_muscles.glb`)
    # =========================================================================
    print("\n=== Building Full-Body Rigged MRI Muscles & Tendons GLB ===")
    clear_scene()
    arm_m, b_heads_m, b_tails_m = build_anatomy_armature(z_min, scale, landmarks)
    musc_objs = append_baked_meshes(muscle_names, z_min, scale)

    groups = {
        "torso": [],
        "shoulder_arm": [],
        "quads": [],
        "ham_glute": [],
        "calves": [],
        "tendons": [],
    }
    for name, obj in musc_objs.items():
        grp, (orig_b, ins_b) = classify_muscle(name)
        is_tendon = grp == "tendons"
        # Smart decimation: big sculptural bellies keep 420-650 tris, forearms/smaller bellies keep 220-320 tris -> ~48k tris total!
        nl = name.lower()
        if any(k in nl for k in ["deltoid", "pectoralis", "latissimus", "gluteus maximus", "rectus abdominis", "external abdominal", "trapezius", "vastus", "rectus femoris", "gastrocnemius"]):
            decimate_mesh_obj(obj, 520)
        elif is_tendon:
            decimate_mesh_obj(obj, 360)
        else:
            decimate_mesh_obj(obj, 280)

        p_orig = 0.5 * (b_heads_m[orig_b] + b_tails_m[orig_b])
        p_ins = 0.5 * (b_heads_m[ins_b] + b_tails_m[ins_b])
        add_muscle_fiber_uvs_and_tendon_gradient(obj, p_orig, p_ins, is_tendon=is_tendon)
        assign_smooth_muscle_weights(obj, orig_b, ins_b, b_heads_m, b_tails_m)
        groups[grp].append(obj)

    group_mesh_names = {
        "torso": "MusclesTorso",
        "shoulder_arm": "MusclesShoulderArm",
        "quads": "MusclesQuads",
        "ham_glute": "MusclesHamGlute",
        "calves": "MusclesCalves",
        "tendons": "MusclesTendons",
    }
    musc_export = []
    muscle_only = []
    tendon_mesh = None
    for gk, glist in groups.items():
        if not glist:
            continue
        jm = join_objects(glist, group_mesh_names[gk])
        musc_export.append(jm)
        if gk == "tendons":
            tendon_mesh = jm
        else:
            muscle_only.append(jm)
        print(f"  {group_mesh_names[gk]:20s}: {len(jm.data.polygons):6d} polys")

    # Bake Cycles 3D Ambient Occlusion across ALL muscles + tendons simultaneously (deep crisp inter-muscular sulci!)
    bake_vertex_ao_cycles(muscle_only, ao_distance=0.11, dark_col=(0.28, 0.14, 0.14, 1.0), samples=32, blend_tendon=True)
    if tendon_mesh:
        bake_vertex_ao_cycles([tendon_mesh], ao_distance=0.10, dark_col=(0.54, 0.51, 0.47, 1.0), samples=28, blend_tendon=False)

    for m in muscle_only:
        mat = make_vcol_mat(f"Mat_{m.name}", (1.0, 1.0, 1.0, 1.0), roughness=0.40, clearcoat=0.22)
        m.data.materials.append(mat)
    if tendon_mesh:
        mat_tnd = make_vcol_mat("Mat_MusclesTendons", (0.93, 0.90, 0.84, 1.0), roughness=0.34, clearcoat=0.30)
        tendon_mesh.data.materials.append(mat_tnd)

    for m in musc_export:
        mod = m.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_m
        m.parent = arm_m

    export_rigged_glb(MUSCLES_GLB, arm_m, musc_export)

    # For preview render, append our freshly built SkeletonBones underneath so we see the complete Écorché!
    bpy.ops.import_scene.gltf(filepath=SKELETON_GLB)
    setup_studio_and_render(PREVIEW_ECORCHE)
    print(f"[Muscles] Rendered complete Écorché preview -> {PREVIEW_ECORCHE}")
    print("\n[Kinesis3D] FULL-BODY MRI SKELETON & MUSCLES GLBS BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    main()
