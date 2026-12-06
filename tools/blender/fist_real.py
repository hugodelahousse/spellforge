"""
A realistic fist from Blender Studio's CC0 "Human Base Meshes" bundle ("Hand - Realistic", an open hand, unrigged).
The fingers are curled procedurally into the palm (each vertex below the knuckle line bent around the knuckle like a
rod), the thumb is swung across the front of the fingers, the forearm is trimmed, and the result exported in the same
frame as fist.py: +x = punch direction, +z = back of the hand, 1 unit = 1 grid square.

Run:  Blender -b <human_base_meshes_bundle.blend> -P fist_real.py -- <out.glb> [preview_prefix]
"""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PREVIEW = argv[1] if len(argv) > 1 else None

src = bpy.data.objects["Hand  - Realistic"]
deps = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(src.evaluated_get(deps))       # multires detail baked in
me.transform(src.matrix_world)
bm = bmesh.new(); bm.from_mesh(me)

# --- trim the forearm (keep a short wrist) ---
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > 0.375], context="VERTS")

# --- curl the four fingers into the palm, joint by joint ---
# palm faces +y (the thumb sits in front); fingers hang toward -z from a knuckle line that slopes down toward the pinky.
# Each finger bends at three hinges (knuckle, middle joint, last joint), each blended over a short span so the skin
# stays smooth, like a real fist: proximal phalanx ~90 deg forward, middle ~100 deg back under, tip ~50 deg.
THUMB_X = 1.466
def knuckle_z(x): return 0.262 - (1.43 - x) * 0.18 if x < 1.43 else 0.262
Y0 = 0.017                                          # the finger's centre line (y)
JOINTS = [(0.0, 88), (0.043, 100), (0.071, 55)]     # (distance below the knuckle, bend in degrees)
BLEND = 0.008
def rot2(p, c, ang):                                 # rotate (y, z) point p about c by ang, toward the palm (+y)
    dy, dz = p[0] - c[0], p[1] - c[1]
    ca, sa = math.cos(ang), math.sin(ang)
    return (c[0] + dy * ca - dz * sa, c[1] + dy * sa + dz * ca)
for v in bm.verts:
    x, y, z = v.co
    if x > THUMB_X and z > 0.215: continue          # thumb region: handled below
    zk = knuckle_z(x)
    sdist = zk - z
    if sdist <= -BLEND: continue
    p = (y, z)
    hinges = [(Y0, zk - d) for d, _ in JOINTS]       # hinge centres along the straight finger
    # apply the joints from the tip end inward, so each rotation carries the rest of the finger with it
    for i in reversed(range(len(JOINTS))):
        d, deg = JOINTS[i]
        k = min(1.0, max(0.0, (sdist - d + BLEND) / (2 * BLEND)))    # 0 above the joint → 1 below it
        if k <= 0: continue
        p = rot2(p, hinges[i], math.radians(deg) * k)
        for j in range(i + 1, len(hinges)): pass
    v.co.y, v.co.z = p

# --- swing the thumb across the front of the curled fingers ---
base = Vector((1.472, 0.03, 0.30))
for v in bm.verts:
    x, y, z = v.co
    if not (x > THUMB_X and z > 0.215 and z < 0.315): continue
    p = v.co - base
    w = min(1.0, max(0.0, (0.30 - z) / 0.06))        # 0 at the thumb's root → 1 at its tip
    ang = math.radians(62) * w
    p = Matrix.Rotation(ang, 3, "Y") @ p             # fold toward the fingers (-x)
    p.y += 0.045 * w                                 # and out in front of them (palm side)
    v.co = base + p

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()

# --- into fist.py's frame: x' = -z (punch dir), z' = -y (back of hand), mirrored so the thumb sits at -y like fist.py ---
lo = Vector([min(v.co[i] for v in me.vertices) for i in range(3)])
hi = Vector([max(v.co[i] for v in me.vertices) for i in range(3)])
front_z = lo.z                                      # the curled fingers' front face
cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
S = 3.3                                              # ~0.45 squares across the knuckles
M = Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 0, 1)))   # (x,y,z) → (-z, -x, -y)
me.transform(Matrix.Translation((-cx, -cy, -front_z)))
me.transform(Matrix.Scale(S, 4) @ M)
me.flip_normals()                                    # the frame change mirrors the mesh: keep faces outward
for p in me.polygons: p.use_smooth = True

for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
scene = bpy.context.scene
body = bpy.data.objects.new("body", me); scene.collection.objects.link(body)
print("REALFIST", len(me.vertices), "verts")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=False, export_materials="NONE",
                          export_normals=True, export_texcoords=False, export_cameras=False, export_lights=False)

if PREVIEW:   # top-down views at the rolls the engine might use
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 0.75; cam.location = (-0.15, 0, 3); scene.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scene.collection.objects.link(sun)
    sun.data.energy = 4; sun.rotation_euler = (math.radians(30), math.radians(-20), 0)
    scene.render.engine = "CYCLES"; scene.cycles.samples = 16; scene.render.resolution_x = scene.render.resolution_y = 320
    for name, roll in [("r0", 0), ("r90", 90), ("rm90", -90), ("r180", 180)]:
        body.rotation_euler = (math.radians(roll), 0, 0)
        scene.render.filepath = f"{PREVIEW}_{name}.png"; bpy.ops.render.render(write_still=True)
