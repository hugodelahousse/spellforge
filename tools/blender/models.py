"""
The weapon and firework models for Spellforge's live 3D (module/assets/models/<name>.glb).

Run:  Blender -b -P tools/blender/models.py -- <model> module/assets/models/<model>.glb
Models: hammer, tide, rapier, staff, rocket

Each .glb holds two meshes, "body" (drawn spectral) and "detail" (drawn brighter): effects/weapons.js tints them.
Frame: 1 unit = 1 grid square; +X runs from the grip (hands at x=0) to the striking end; +Z is up when lying flat.
The fist (fist_real.glb) comes from fist_real.py instead.
"""
import bpy, bmesh, math, sys
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index("--") + 1:]
WEAPON, OUT = argv[0], argv[1]
if not OUT.endswith(".glb"):
    sys.exit("models.py: the output must be a .glb path")

scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

# ------------------------------------------------------------------ geometry helpers
# Weapon local frame: +X runs from the grip (hands at x=0) to the striking end. +Z is "up" when lying flat.

PARTS = []   # (object, is_detail)
LOD = 0.5   # segment density: live models stay light
XS = 6      # cross-section sides for rings and cords

def _finish(o, detail=False, bevel=0.0, smooth=True):
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL"); b.width = bevel; b.segments = 1
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    PARTS.append((o, detail)); return o

def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o

def cyl(name, x0, x1, r, verts=24, r1=None, detail=False, y=0.0, z=0.0):
    """Cylinder along X from x0 to x1 (optionally tapered to r1)."""
    bm = bmesh.new()
    verts = verts if verts <= 8 else max(10, int(verts * LOD))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r if r1 is None else r1, depth=abs(x1 - x0))
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler((0, math.pi / 2, 0)).to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=((x0 + x1) / 2, y, z))
    return _finish(mesh_obj(name, bm), detail, smooth=verts > 8)

def box(name, c, s, detail=False, bevel=0.012, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=bm.verts, vec=s)
    if rot: bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler(rot).to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=c)
    return _finish(mesh_obj(name, bm), detail, bevel=bevel, smooth=False)

def sphere(name, c, r, detail=False, scale=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=max(8, int(20 * LOD)), v_segments=max(6, int(12 * LOD)), radius=r)
    bmesh.ops.scale(bm, verts=bm.verts, vec=scale)
    bmesh.ops.translate(bm, verts=bm.verts, vec=c)
    return _finish(mesh_obj(name, bm), detail)

def ring(name, c, R, r, axis="X", detail=False, arc=360, start=0, seg=40):
    """Torus (or torus arc) around an axis."""
    bm = bmesh.new(); prev = None; first = None
    n = max(6, int(seg * LOD * arc / 360))
    rings = []
    for i in range(n + 1):
        a = math.radians(start + arc * i / n)
        ctr = Vector((0, math.cos(a) * R, math.sin(a) * R))
        tang = Vector((0, -math.sin(a), math.cos(a)))
        nrm = ctr.normalized() if ctr.length else Vector((0, 1, 0)); bin_ = Vector((1, 0, 0))
        loop = [bm.verts.new(ctr + (nrm * math.cos(b) + bin_ * math.sin(b)) * r) for b in [2 * math.pi * k / XS for k in range(XS)]]
        rings.append(loop)
    for i in range(n):
        for k in range(XS):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % XS], rings[i + 1][(k + 1) % XS], rings[i + 1][k]))
    rot = {"X": (0, 0, 0), "Y": (0, 0, math.pi / 2), "Z": (0, -math.pi / 2, 0)}[axis]
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler(rot).to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=c)
    return _finish(mesh_obj(name, bm), detail)

def wrap(name, x0, x1, r, turns, detail=False):
    """Cord wrapped in a helix around the haft."""
    bm = bmesh.new(); n = max(8, int(turns * 16 * LOD)); rings = []
    for i in range(n + 1):
        t = i / n; a = 2 * math.pi * turns * t
        ctr = Vector((x0 + (x1 - x0) * t, math.cos(a) * r, math.sin(a) * r))
        nrm = Vector((0, math.cos(a), math.sin(a)))
        rings.append([bm.verts.new(ctr + (nrm * math.cos(b) + Vector((1, 0, 0)) * math.sin(b)) * r * 0.28)
                      for b in [2 * math.pi * k / 6 for k in range(6)]])
    for i in range(n):
        for k in range(6):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % 6], rings[i + 1][(k + 1) % 6], rings[i + 1][k]))
    return _finish(mesh_obj(name, bm), detail)

# ------------------------------------------------------------------ weapons

def build_hammer():
    """Marxim's sanctum hammer: blocky silver-and-gold head with filigree corners, Ilmater medallion, gold haft, cord grip."""
    cyl("haft", -0.22, 0.74, 0.024)
    sphere("pommel", (-0.25, 0, 0), 0.04, detail=True, scale=(1.3, 1, 1))
    wrap("grip", -0.2, 0.12, 0.026, 7)
    for x in (0.16, 0.34, 0.52, 0.7): ring(f"band{x}", (x, 0, 0), 0.028, 0.009, detail=True)
    # head: long axis along Z (striking faces point down/up when the haft lies flat)
    hx = 0.80
    box("head", (hx, 0, 0), (0.17, 0.17, 0.36), bevel=0.02)
    for sz in (-1, 1):   # filigree end caps and corner trims
        box(f"cap{sz}", (hx, 0, sz * 0.165), (0.19, 0.19, 0.035), detail=True, bevel=0.01)
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(f"corner{sz}{sx}{sy}", (hx + sx * 0.085, sy * 0.085, sz * 0.12), (0.02, 0.02, 0.07), detail=True, bevel=0.004)
    for sy in (-1, 1):   # Ilmater medallion: a disc, a sunburst, two bound hands
        bm = bmesh.new()   # disc facing sideways (axis along Y)
        bmesh.ops.create_cone(bm, cap_ends=True, segments=max(12, int(32 * LOD)), radius1=0.055, radius2=0.055, depth=0.008)
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler((math.pi / 2, 0, 0)).to_matrix())
        bmesh.ops.translate(bm, verts=bm.verts, vec=(hx, sy * 0.088, 0))
        _finish(mesh_obj(f"medal{sy}", bm), True)
        for k in range(12):
            a = 2 * math.pi * k / 12
            box(f"ray{sy}{k}", (hx + math.cos(a) * 0.072, sy * 0.09, math.sin(a) * 0.072), (0.03, 0.006, 0.008),
                detail=True, bevel=0, rot=(0, -a, 0))
        sphere(f"hands{sy}", (hx, sy * 0.096, 0.0), 0.022, detail=True, scale=(0.7, 0.4, 1.3))
    return 0.80   # distance from hands to head centre

def build_tide():
    """Crashing Tide: intricate two-handed haft (sea-green bronze, wave engraving, two grips), head of churning seawater."""
    cyl("haft", -0.3, 0.86, 0.026)
    sphere("pommel", (-0.33, 0, 0), 0.04, detail=True)
    ring("shell", (-0.33, 0, 0), 0.05, 0.01, detail=True)
    wrap("grip1", -0.28, -0.05, 0.028, 5)
    wrap("grip2", 0.2, 0.45, 0.028, 5)
    for x in (-0.03, 0.08, 0.18, 0.48, 0.6): ring(f"band{x}", (x, 0, 0), 0.031, 0.009, detail=True)
    for k in range(5):   # wave-curl collar holding the water
        a = 72 * k
        ring(f"curl{k}", (0.74, 0, 0), 0.07, 0.008, detail=True, arc=200, start=a, seg=30)
    # water head: a noisy block, plus a bright inner core
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=6, use_grid_fill=True)
    import random; random.seed(3)
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.24, v.co.y * 0.24, v.co.z * 0.42))
        n = math.sin(v.co.z * 31 + v.co.y * 17) * 0.012 + math.sin(v.co.x * 23 + v.co.z * 11) * 0.01
        v.co += v.co.normalized() * n
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0.88, 0, 0))
    o = mesh_obj("water", bm); _finish(o, bevel=0.03)
    sphere("core", (0.88, 0, 0), 0.06, detail=True, scale=(1, 1, 1.8))
    return 0.88

def build_rapier():
    """Lunar Rapier: shiny silver, intricate swept guard, a blade of starlight."""
    bm = bmesh.new()   # blade: a long diamond-section taper
    pts = [(0.13, 0.024, 0), (0.13, 0, 0.009), (0.13, -0.024, 0), (0.13, 0, -0.009)]
    tip = bm.verts.new((1.0, 0, 0)); base = [bm.verts.new(p) for p in pts]
    for i in range(4): bm.faces.new((base[i], base[(i + 1) % 4], tip))
    bm.faces.new(list(reversed(base)))
    _finish(mesh_obj("blade", bm), smooth=False)
    cyl("ricasso", 0.08, 0.14, 0.012)
    bar = box("quillons", (0.1, 0, 0), (0.012, 0.22, 0.012), detail=True, bevel=0.004)
    for sy in (-1, 1): sphere(f"qend{sy}", (0.1, sy * 0.112, 0), 0.014, detail=True)
    cyl("grip", -0.06, 0.08, 0.014)
    wrap("wire", -0.05, 0.07, 0.015, 9, detail=True)
    sphere("pommel", (-0.08, 0, 0), 0.026, detail=True)
    # swept hilt: interlacing arcs around the hand
    for k, (R, st) in enumerate([(0.06, 200), (0.075, 230), (0.05, 170), (0.085, 250)]):
        o = ring(f"sweep{k}", (0.02 + k * 0.022, 0, 0), R, 0.0045, detail=True, arc=160, start=st, seg=40)
        o.rotation_euler = (0, math.radians(18 * (k - 1.5)), 0)
    ring("knuckle", (0.02, 0, 0.0), 0.07, 0.005, axis="Y", detail=True, arc=150, start=15)
    for k in range(9):   # stars inside the blade
        x = 0.2 + 0.08 * k
        sphere(f"star{k}", (x, 0.003 * (k % 3 - 1), 0), 0.004 + 0.003 * (k % 2), detail=True)
    return 1.0

def build_staff():
    """Staff of Striking: octagonal capped ends, metal bands, chevron engravings, wrapped central grip."""
    L = 0.85   # half length; hands hold the middle
    cyl("shaft", -L + 0.18, L - 0.18, 0.022, verts=8)
    for s in (-1, 1):
        x0, x1 = s * (L - 0.2), s * L
        cyl(f"end{s}", min(x0, x1), max(x0, x1), 0.033, verts=8)
        cyl(f"cap{s}", s * L - 0.012, s * L + 0.012, 0.038, verts=8, detail=True)
        cyl(f"collar{s}", s * (L - 0.21) - 0.012, s * (L - 0.21) + 0.012, 0.04, verts=8, detail=True)
        cyl(f"band{s}", s * 0.42 - 0.01, s * 0.42 + 0.01, 0.03, verts=8, detail=True)
        for k in range(3):   # chevrons on the end-pieces
            x = s * (L - 0.05 - 0.05 * k)
            for sy in (-1, 1):
                box(f"chev{s}{k}{sy}", (x, sy * 0.012, 0.031), (0.035, 0.004, 0.004), detail=True, bevel=0, rot=(0, 0, sy * 0.6))
    wrap("grip", -0.14, 0.14, 0.024, 8)
    return L

BUILD = {"hammer": build_hammer, "tide": build_tide, "rapier": build_rapier, "staff": build_staff}


# ------------------------------------------------------------------ Fenwick's firework

def build_rocket():
    """Fenwick's firework: a little paper rocket (tube, nose cone, fins, fuse) wrapped in star bands."""
    cyl("tube", -0.06, 0.06, 0.022)
    cyl("nose", 0.06, 0.11, 0.022, r1=0.002)
    for k in range(3):
        a = 2 * math.pi * k / 3
        box(f"fin{k}", (-0.055, math.cos(a) * 0.026, math.sin(a) * 0.026), (0.03, 0.004, 0.02), detail=True, bevel=0, rot=(a, 0, 0))
    for x in (-0.035, 0.0, 0.035): ring(f"band{x}", (x, 0, 0), 0.023, 0.004, detail=True)
    wrap("fuse", -0.1, -0.06, 0.004, 2, detail=True)
    sphere("spark", (-0.1, 0, 0), 0.008, detail=True)
    return 0.11

BUILD["rocket"] = build_rocket

# ------------------------------------------------------------------ export

PARTS.clear()
BUILD[WEAPON]()
deps = bpy.context.evaluated_depsgraph_get()
for name, want in (("body", False), ("detail", True)):   # two meshes per weapon: spectral body, brighter details
    bm = bmesh.new()
    for o, det in PARTS:
        if det == want:
            me = o.evaluated_get(deps).to_mesh()   # modifiers (bevels) applied
            me.transform(o.matrix_world)
            bm.from_mesh(me); o.evaluated_get(deps).to_mesh_clear()
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    mesh_obj(name, bm)
for o, _ in PARTS: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=False, export_materials="NONE",
                          export_normals=True, export_texcoords=False, export_cameras=False, export_lights=False)
print("EXPORTED", WEAPON, OUT)
