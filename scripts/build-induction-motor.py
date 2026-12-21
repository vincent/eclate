"""Build machines/induction-motor/model.glb (3-phase squirrel-cage induction motor).

Run: blender -b --factory-startup -P scripts/build-induction-motor.py
Units are metres. Blender is Z-up; the glTF export is Y-up. Proportions are approximate.
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parent.parent / "machines" / "induction-motor" / "model.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mat(name, rgb, rough=0.45, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


PAINT = mat("BluePaint", (0.03, 0.16, 0.36), 0.4)
DARK = mat("DarkPlastic", (0.035, 0.038, 0.045))
STEEL = mat("Steel", (0.55, 0.57, 0.60), 0.25, 0.9)
IRON = mat("LaminatedIron", (0.20, 0.21, 0.23), 0.5, 0.8)
COPPER = mat("Copper", (0.72, 0.28, 0.10), 0.35, 0.85)
ALU = mat("Aluminium", (0.65, 0.67, 0.69), 0.35, 0.8)


def obj(name, bm, material):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def box(size, loc, material, bevel=0.0, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=3, affect="EDGES", profile=0.5)
    if rot:
        bmesh.ops.rotate(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return obj("p", bm, material)


def cyl(r, depth, loc, material, axis=(0, 0, 1), seg=40, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    bmesh.ops.rotate(bm, matrix=q.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return obj("p", bm, material)


def revolve(profile, material, seg=64, loc=(0, 0, 0)):
    """Surface of revolution about Z. profile = closed loop of (radius, z)."""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in profile]
             for a in (2 * math.pi * i / seg for i in range(seg))]
    n = len(profile)
    for i in range(seg):
        a, b = rings[i], rings[(i + 1) % seg]
        for j in range(n):
            bm.faces.new((a[j], b[j], b[(j + 1) % n], a[(j + 1) % n]))
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return obj("p", bm, material)


def tube(points, radius, material, res=10):
    cu = bpy.data.curves.new("c", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 4
    cu.resolution_u = res
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    tmp = bpy.data.objects.new("c", cu)
    scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me.materials.clear()
    me.materials.append(material)
    o = bpy.data.objects.new("p", me)
    scene.collection.objects.link(o)
    return o


def cut(target, cutter):
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter)


def part(name, pieces):
    """Join pieces into one named object with its origin at the bounds centre."""
    bpy.ops.object.select_all(action="DESELECT")
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    o = pieces[0]
    o.name = o.data.name = name
    pts = [v.co for v in o.data.vertices]
    c = Vector([(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)])
    o.data.transform(Matrix.Translation(-c))
    o.location = c
    return o


# Motor axis is world X: drive end at -X, fan at +X. Parts of revolution are built
# along local Z and then turned with X_AXIS.
X_AXIS = Matrix.Rotation(math.pi / 2, 4, "Y")


def turn(o):
    o.data.transform(X_AXIS)
    return o


def rev(profile, material, z=0.0, seg=64):
    return turn(revolve(profile, material, seg, (0, 0, z)))


def ring(r0, r1, z0, z1, material, seg=64):
    return rev([(r0, z0), (r1, z0), (r1, z1), (r0, z1)], material, seg=seg)


def axcyl(r, x0, x1, material, y=0.0, z=0.0, seg=40):
    return cyl(r, x1 - x0, ((x0 + x1) / 2, y, z), material, (1, 0, 0), seg)


def polar(a, r, x=0.0):
    return Vector((x, -r * math.sin(a), r * math.cos(a)))


def radial(a, x, r, size, material, bevel=0.0):
    """Box with size (axial, tangential, radial) at angle a from the top."""
    return box(size, polar(a, r, x), material, bevel, Matrix.Rotation(a, 3, "X"))


# 1. Frame: finned housing with mounting feet
fr = [ring(0.124, 0.136, -0.13, 0.13, PAINT)]
for k in range(32):
    a = 2 * math.pi * k / 32
    deg = math.degrees(a)
    if deg < 30 or deg > 330 or 140 < deg < 220:
        continue  # room for terminal box and feet
    fr.append(radial(a, 0, 0.145, (0.24, 0.006, 0.022), PAINT, 0.0015))
for y in (-0.095, 0.095):
    fr.append(box((0.24, 0.07, 0.018), (0, y, -0.161), PAINT, 0.004))
    fr.append(box((0.18, 0.025, 0.06), (0, y * 0.75, -0.130), PAINT, 0.003))
    for x in (-0.09, 0.09):
        fr.append(cyl(0.011, 0.008, (x, y * 1.12, -0.150), DARK, seg=20))
part("Frame", fr)

# 2. Stator core: slotted stack of laminations
SLOTS = 24
core = ring(0.082, 0.122, -0.09, 0.09, IRON, 96)
for k in range(SLOTS):
    a = 2 * math.pi * k / SLOTS
    cut(core, radial(a, 0, 0.090, (0.3, 0.011, 0.028), IRON))
part("StatorCore", [core] + [ring(0.1215, 0.123, x, x + 0.002, DARK) for x in (-0.06, -0.02, 0.02, 0.06)])

# 3. Stator winding: conductors in the slots plus end turns
wd = []
for k in range(SLOTS):
    a = 2 * math.pi * k / SLOTS
    wd.append(radial(a, 0, 0.0935, (0.205, 0.009, 0.018), COPPER, 0.002))
for x in (-0.108, 0.108):
    for r, dx in ((0.093, 0), (0.103, -0.006 if x > 0 else 0.006), (0.099, 0.007 if x > 0 else -0.007)):
        wd.append(tube([polar(2 * math.pi * k / 16, r + 0.003 * (k % 2), x + dx) for k in range(17)],
                       0.0065, COPPER, 6))
part("StatorWinding", wd)

# 4. Terminal box on top of the frame
tb = [box((0.11, 0.10, 0.052), (0, 0, 0.163), PAINT, 0.008),
      box((0.12, 0.11, 0.012), (0, 0, 0.194), PAINT, 0.004),
      cyl(0.017, 0.03, (0, -0.062, 0.163), DARK, (0, 1, 0), 24)]
for x in (-0.048, 0.048):
    for y in (-0.043, 0.043):
        tb.append(cyl(0.006, 0.006, (x, y, 0.202), STEEL, seg=12))
part("TerminalBox", tb)

# 5. Shaft with key
part("Shaft", [axcyl(0.019, -0.29, -0.19, STEEL), axcyl(0.025, -0.19, -0.10, STEEL),
               axcyl(0.031, -0.10, 0.10, STEEL), axcyl(0.025, 0.10, 0.17, STEEL),
               axcyl(0.017, 0.17, 0.235, STEEL),
               box((0.065, 0.010, 0.008), (-0.245, 0, 0.020), IRON, 0.001)])

# 6 + 7. Rotor core and skewed squirrel cage
BARS, SKEW = 22, math.radians(16)


def bar(k, r, material):
    a = 2 * math.pi * k / BARS
    return tube([polar(a + SKEW * (t - 0.5), 0.0745, -0.092 + 0.184 * t) for t in (0, 0.25, 0.5, 0.75, 1)],
                r, material, 8)


rc = ring(0.031, 0.078, -0.088, 0.088, IRON, 96)
for k in range(BARS):
    cut(rc, bar(k, 0.0068, IRON))
part("RotorCore", [rc])
cage = [bar(k, 0.0062, ALU) for k in range(BARS)]
for s in (-1, 1):
    cage.append(ring(0.055, 0.081, min(s * 0.089, s * 0.104), max(s * 0.089, s * 0.104), ALU))
    for k in range(11):
        a = 2 * math.pi * k / 11
        cage.append(radial(a, s * 0.112, 0.067, (0.018, 0.004, 0.022), ALU, 0.001))
part("SquirrelCage", cage)


# 8 + 9. Ball bearings
def bearing(name, x):
    b = [ring(0.025, 0.032, x - 0.012, x + 0.012, STEEL), ring(0.043, 0.050, x - 0.012, x + 0.012, STEEL)]
    for k in range(10):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.0065)
        bmesh.ops.translate(bm, vec=polar(2 * math.pi * k / 10, 0.0375, x), verts=bm.verts)
        b.append(obj("p", bm, IRON))
    part(name, b)


bearing("DriveEndBearing", -0.152)
bearing("NonDriveEndBearing", 0.140)


# 10 + 11. End shields (s = -1 drive end, +1 non-drive end)
def shield(name, s, x_in, x_out):
    def prof(pts):
        return rev([(r, s * x) for r, x in pts], PAINT)

    disc = prof([(0.050, x_out - 0.016), (0.124, x_in + 0.012), (0.124, x_in), (0.140, x_in),
                 (0.140, x_in + 0.022), (0.064, x_out), (0.030, x_out), (0.030, x_out - 0.008),
                 (0.050, x_out - 0.008)])
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        cut(disc, cyl(0.015, 0.12, polar(a, 0.092, s * (x_in + 0.02)), PAINT, (1, 0, 0), 20))
    bolts = [cyl(0.008, 0.02, polar(math.pi / 4 + k * math.pi / 2, 0.132, s * (x_in + 0.026)), STEEL,
                 (1, 0, 0), 6) for k in range(4)]
    part(name, [disc] + bolts)


shield("DriveEndShield", -1, 0.130, 0.172)
shield("NonDriveEndShield", 1, 0.130, 0.162)

# 12. Cooling fan
fan = [ring(0.0175, 0.034, 0.185, 0.215, DARK), ring(0.034, 0.118, 0.210, 0.215, DARK)]
for k in range(9):
    a = 2 * math.pi * k / 9
    fan.append(radial(a, 0.195, 0.074, (0.032, 0.005, 0.086), DARK, 0.0015))
part("CoolingFan", fan)

# 13. Fan cover with air-intake grille
fc = [ring(0.140, 0.146, 0.158, 0.250, PAINT)]
for r0, r1 in ((0.0, 0.025), (0.045, 0.058), (0.078, 0.091), (0.111, 0.124), (0.134, 0.146)):
    fc.append(ring(max(r0, 0.001), r1, 0.244, 0.250, PAINT))
for k in range(6):
    fc.append(radial(2 * math.pi * k / 6, 0.247, 0.075, (0.005, 0.010, 0.13), PAINT))
part("FanCover", fc)

OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_yup=True, export_apply=True)
for o in scene.collection.objects:
    print("PART", o.name, len(o.data.polygons), tuple(round(v, 3) for v in o.location))

# preview renders (not part of the model): assembled and exploded
import sys

if "--preview" in sys.argv:
    prev = Path(sys.argv[sys.argv.index("--preview") + 1])
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 1200, 900
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.5, 0.52, 0.55, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.5
    sun.rotation_euler = (math.radians(45), 0, math.radians(30))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 70
    scene.collection.objects.link(cam)
    scene.camera = cam

    def shot(name, dist, target):
        t = Vector(target)
        cam.location = t + Vector((0.35, -1, 0.45)).normalized() * dist
        cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(prev / name)
        bpy.ops.render.render(write_still=True)

    shot("assembled.png", 1.6, (0, 0, 0))
    import json

    mj = OUT.parent / "machine.json"
    if mj.exists():
        for p in json.loads(mj.read_text())["parts"]:
            x, y, z = p["explode"]
            bpy.data.objects[p["mesh"]].location += Vector((x, -z, y))  # glTF -> Blender
        shot("exploded.png", 5.0, (0.1, 0, 0.3))
