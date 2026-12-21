"""Build machines/wt7200/model.glb (simplified LG-built top-load washer WT7200C*).

Run: blender -b --factory-startup -P scripts/build-wt7200.py
Units are metres. Blender is Z-up with the front at -Y; the glTF export is Y-up, front +Z.
Proportions are approximate, based on the exploded views in the service manual.
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parent.parent / "machines" / "wt7200" / "model.glb"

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


WHITE = mat("WhiteEnamel", (0.80, 0.81, 0.82), 0.3)
GREY = mat("GreyPlastic", (0.22, 0.24, 0.26))
DARK = mat("DarkPlastic", (0.035, 0.038, 0.045))
GLASS = mat("SmokedGlass", (0.06, 0.10, 0.14), 0.08)
STEEL = mat("Stainless", (0.55, 0.57, 0.60), 0.25, 0.9)
TUBM = mat("TubPolymer", (0.55, 0.62, 0.68), 0.55)
BLUE = mat("BluePlastic", (0.04, 0.17, 0.45))
COPPER = mat("Copper", (0.72, 0.28, 0.10), 0.35, 0.85)
ALU = mat("CastAluminium", (0.38, 0.39, 0.40), 0.5, 0.75)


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


W, D = 0.69, 0.72

# 1. Cabinet: open steel shell, base frame, levelling feet
shell = box((W, D, 0.84), (0, 0, 0.47), WHITE, 0.035)
cut(shell, box((W - 0.03, D - 0.03, 1.0), (0, 0, 0.50), WHITE, 0.025))
cab = [shell, box((W - 0.01, D - 0.01, 0.025), (0, 0, 0.062), GREY, 0.006)]
for sx in (-1, 1):
    for sy in (-1, 1):
        cab.append(cyl(0.022, 0.05, (sx * 0.29, sy * 0.30, 0.025), DARK, seg=20))
    # pressed side ribs
    for y in (-0.2, 0, 0.2):
        cab.append(box((0.006, 0.075, 0.56), (sx * (W / 2 + 0.001), y, 0.46), WHITE, 0.0025))
part("Cabinet", cab)

# 2. Top cover: deck with round loading opening
deck = box((W, D, 0.075), (0, 0, 0.928), WHITE, 0.022)
cut(deck, cyl(0.262, 0.3, (0, -0.045, 0.93), WHITE, seg=64))
part("TopCover", [deck, revolve([(0.262, 0.955), (0.285, 0.955), (0.285, 0.972), (0.262, 0.972)], GREY,
                                loc=(0, -0.045, 0))])

# 3. Lid: framed glass, hinged at the back
frame = box((0.60, 0.53, 0.028), (0, -0.06, 0.988), WHITE, 0.012)
cut(frame, box((0.49, 0.40, 0.2), (0, -0.055, 0.99), WHITE, 0.03))
part("Lid", [frame, box((0.50, 0.41, 0.008), (0, -0.055, 0.990), GLASS),
             box((0.18, 0.022, 0.016), (0, -0.328, 0.982), GREY, 0.006)]
     + [cyl(0.014, 0.05, (s * 0.24, 0.205, 0.984), GREY, (1, 0, 0), 20) for s in (-1, 1)])

# 4. Control panel: rear console with dial, buttons, board
tilt = Matrix.Rotation(math.radians(-22), 3, "X")


def on_face(x, up):
    """Point on the tilted front face of the console."""
    return Vector((x, 0.29, 1.04)) + tilt @ Vector((0, -0.048, up))


nrm = tilt @ Vector((0, -1, 0))
ctl = [box((0.67, 0.095, 0.155), (0, 0.29, 1.04), WHITE, 0.025, tilt),
       box((0.60, 0.006, 0.105), on_face(0, 0), DARK, 0.002, tilt),
       cyl(0.043, 0.028, on_face(0, 0) + nrm * 0.014, STEEL, nrm),
       cyl(0.028, 0.008, on_face(0, 0) + nrm * 0.031, DARK, nrm)]
for x in (-0.25, -0.20, -0.15, -0.10, 0.10, 0.15, 0.20, 0.25):
    ctl.append(cyl(0.013, 0.008, on_face(x, -0.018) + nrm * 0.005, STEEL, nrm, 20))
ctl.append(box((0.14, 0.004, 0.025), on_face(-0.175, 0.025) + nrm * 0.003, BLUE, 0.001, tilt))
part("ControlPanel", ctl)

# 5. Water inlet valve: hot and cold solenoids at the back
iv = [box((0.17, 0.045, 0.045), (-0.19, 0.345, 0.925), GREY, 0.008)]
for i, x in enumerate((-0.235, -0.145)):
    iv += [cyl(0.026, 0.06, (x, 0.345, 0.972), DARK),
           cyl(0.02, 0.05, (x, 0.388, 0.925), STEEL if i else COPPER, (0, 1, 0), 24),
           box((0.028, 0.018, 0.016), (x, 0.315, 0.972), BLUE if i else COPPER, 0.003)]
iv.append(tube([(-0.19, 0.325, 0.915), (-0.19, 0.27, 0.90), (-0.15, 0.22, 0.87)], 0.014, GREY))
part("InletValve", iv)

# 6. Pulsator (wash plate) with curved vanes
pl = [revolve([(0.001, 0.392), (0.215, 0.392), (0.228, 0.405), (0.215, 0.410), (0.05, 0.418),
               (0.045, 0.450), (0.001, 0.456)], BLUE)]
for k in range(6):
    a = k * math.pi / 3
    pts = [(r * math.cos(a + r * 3.0), r * math.sin(a + r * 3.0), z)
           for r, z in ((0.045, 0.425), (0.11, 0.428), (0.17, 0.420), (0.208, 0.408))]
    pl.append(tube(pts, 0.012, BLUE))
part("Pulsator", pl)

# 7. Inner drum: perforated stainless basket with balance ring
basket = revolve([(0.001, 0.355), (0.232, 0.355), (0.248, 0.375), (0.248, 0.810), (0.240, 0.810),
                  (0.240, 0.385), (0.225, 0.370), (0.001, 0.370)], STEEL)
holes = bmesh.new()
for row, z in enumerate((0.47, 0.54, 0.61, 0.68, 0.745)):
    for k in range(24):
        a = 2 * math.pi * (k + 0.5 * (row % 2)) / 24
        m = (Matrix.Translation((0.244 * math.cos(a), 0.244 * math.sin(a), z))
             @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y"))
        bmesh.ops.create_cone(holes, cap_ends=True, segments=10, radius1=0.014, radius2=0.014,
                              depth=0.05, matrix=m)
cut(basket, obj("holes", holes, STEEL))
part("InnerDrum", [basket, revolve([(0.232, 0.790), (0.262, 0.790), (0.262, 0.835), (0.232, 0.835)], BLUE)])

# 8. Outer tub with splash cover
tub = [revolve([(0.040, 0.315), (0.275, 0.315), (0.290, 0.340), (0.290, 0.850), (0.278, 0.850),
                (0.278, 0.345), (0.265, 0.330), (0.040, 0.330)], TUBM),
       revolve([(0.268, 0.850), (0.305, 0.850), (0.305, 0.875), (0.268, 0.890)], GREY)]
for z in (0.45, 0.60, 0.75):
    tub.append(revolve([(0.288, z), (0.298, z), (0.298, z + 0.012), (0.288, z + 0.012)], TUBM))
part("OuterTub", tub)

# 9. Suspension rods: four damped rods from the top corners to the tub
sus = []
for sx in (-1, 1):
    for sy in (-1, 1):
        top = Vector((sx * 0.305, sy * 0.320, 0.875))
        bot = Vector((sx * 0.232, sy * 0.232, 0.37))
        d = bot - top
        sus += [cyl(0.008, d.length, (top + bot) / 2, STEEL, d, 16),
                cyl(0.022, 0.13, top + d * 0.72, GREY, d, 20),
                cyl(0.018, 0.02, top, DARK, d, 20),
                cyl(0.028, 0.025, bot, DARK, d, 20)]
        for i in range(6):
            sus.append(cyl(0.021, 0.006, top + d * (0.84 + i * 0.022), DARK, d, 16))
part("SuspensionRods", sus)

# 10. Gearbox / clutch under the tub
gb = [revolve([(0.001, 0.245), (0.11, 0.245), (0.135, 0.265), (0.135, 0.295), (0.06, 0.312),
               (0.001, 0.312)], ALU),
      cyl(0.052, 0.04, (0, 0, 0.228), ALU),
      cyl(0.016, 0.12, (0, 0, 0.35), STEEL, seg=24),
      cyl(0.011, 0.10, (0, 0, 0.165), STEEL, seg=24),
      box((0.07, 0.05, 0.035), (0.11, 0, 0.228), DARK, 0.006)]
part("Gearbox", gb)

# 11. Direct-drive motor: copper-wound stator inside a magnet rotor
mo = [revolve([(0.001, 0.125), (0.178, 0.125), (0.185, 0.135), (0.185, 0.205), (0.170, 0.205),
               (0.170, 0.143), (0.001, 0.143)], DARK),
      revolve([(0.045, 0.158), (0.095, 0.158), (0.095, 0.195), (0.045, 0.195)], GREY),
      cyl(0.028, 0.025, (0, 0, 0.113), STEEL, seg=6)]
for k in range(24):
    a = 2 * math.pi * k / 24
    rm = Matrix.Rotation(a, 3, "Z")
    mo.append(box((0.055, 0.022, 0.034), rm @ Vector((0.123, 0, 0.177)), COPPER, 0.006, rm))
    mo.append(box((0.008, 0.038, 0.050), rm @ Vector((0.165, 0, 0.175)), ALU, 0.002, rm))
part("DriveMotor", mo)

# 12. Drain pump with tub sump hose
pm = Vector((0.215, -0.20, 0.135))
dp = [cyl(0.058, 0.055, pm, GREY, (1, 0, 0)),
      cyl(0.042, 0.075, pm + Vector((-0.062, 0, 0)), DARK, (1, 0, 0)),
      box((0.045, 0.07, 0.07), pm + Vector((-0.062, 0, 0)), ALU, 0.004),
      box((0.10, 0.09, 0.012), pm + Vector((-0.025, 0, -0.056)), DARK, 0.003),
      tube([(0.17, -0.12, 0.318), (0.19, -0.16, 0.25), (0.235, -0.20, 0.19), pm], 0.026, DARK)]
dp += [tube([(0.215, -0.20, 0.155 + 0.0), (0.22, -0.16, 0.14), (0.245, -0.11, 0.14)], 0.019, GREY)]
part("DrainPump", dp)

# 13. Drain hose: from the pump, out the back, looped up
hose = [tube([(0.245, -0.11, 0.14), (0.27, 0.08, 0.13), (0.25, 0.30, 0.20), (0.24, 0.385, 0.32),
              (0.24, 0.395, 0.70), (0.235, 0.40, 0.91), (0.18, 0.41, 0.97), (0.11, 0.42, 0.91),
              (0.11, 0.42, 0.82)], 0.020, DARK, 16),
        cyl(0.025, 0.05, (0.11, 0.42, 0.80), GREY)]
part("DrainHose", hose)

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
    scene.render.resolution_x, scene.render.resolution_y = 800, 1000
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
        cam.location = t + Vector((0.75, -1, 0.55)).normalized() * dist
        cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(prev / name)
        bpy.ops.render.render(write_still=True)

    shot("assembled.png", 3.4, (0, 0, 0.56))
    import json

    mj = OUT.parent / "machine.json"
    if mj.exists():
        for p in json.loads(mj.read_text())["parts"]:
            x, y, z = p["explode"]
            bpy.data.objects[p["mesh"]].location += Vector((x, -z, y))  # glTF -> Blender
        shot("exploded.png", 7.6, (0, 0, 0.75))
