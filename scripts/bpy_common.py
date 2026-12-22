"""Shared Blender helpers for the scripts/build-*.py model generators.

Usage at the top of a build script (blender -P does not put the script dir on sys.path):

    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from bpy_common import *   # resets the scene on import; exposes `scene`

Units are metres. Blender is Z-up; export_glb writes Y-up glTF. Every part is one named
object whose origin is the centre of its bounds (see `part`).
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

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
    if rot:  # 3x3 Matrix, or XYZ angles in radians
        m = Euler(rot).to_matrix() if isinstance(rot, (tuple, list)) else rot
        bmesh.ops.rotate(bm, matrix=m, verts=bm.verts)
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


def text(body, size, loc, material, depth=0.01, angle=0.0):
    """Extruded lettering lying flat in XY, centred on `loc`, rotated `angle` radians about Z."""
    cu = bpy.data.curves.new("t", "FONT")
    cu.body = body
    cu.size = size
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.extrude = depth / 2
    cu.resolution_u = 4
    tmp = bpy.data.objects.new("t", cu)
    scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me.transform(Matrix.Translation(loc) @ Matrix.Rotation(angle, 4, "Z"))
    me.materials.clear()
    me.materials.append(material)
    o = bpy.data.objects.new("p", me)
    scene.collection.objects.link(o)
    return o


def ring(r0, r1, z0, z1, material, x=0.0, y=0.0, seg=64):
    """Flat ring / hollow cylinder about Z, from z0 to z1."""
    return revolve([(r0, z0), (r1, z0), (r1, z1), (r0, z1)], material, seg, (x, y, 0))


def disc(r, z0, z1, material, x=0.0, y=0.0, seg=48):
    """Solid cylinder along Z, from z0 to z1."""
    return cyl(r, z1 - z0, (x, y, (z0 + z1) / 2), material, seg=seg)


def xcyl(r, x0, x1, material, y=0.0, z=0.0, seg=40):
    """Solid cylinder along X, from x0 to x1."""
    return cyl(r, x1 - x0, ((x0 + x1) / 2, y, z), material, (1, 0, 0), seg)


def ycyl(r, y0, y1, material, x=0.0, z=0.0, seg=40):
    """Solid cylinder along Y, from y0 to y1."""
    return cyl(r, y1 - y0, (x, (y0 + y1) / 2, z), material, (0, 1, 0), seg)


def slab(x0, x1, y0, y1, z0, z1, material, bevel=0.0):
    """Box given by its min/max on each axis."""
    return box((x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), material, bevel)


def polar(a, r, x=0.0, y=0.0, z=0.0):
    """Point at angle a (radians) on a circle of radius r around (x, y), at height z."""
    return Vector((x + r * math.cos(a), y + r * math.sin(a), z))


def pipe(points, radius, material, seg=16):
    """Straight runs with a ball at each bend. Returns a list of pieces (use `tube` for smooth curves)."""
    pts = [Vector(p) for p in points]
    out = [cyl(radius, (b - a).length, (a + b) / 2, material, b - a, seg) for a, b in zip(pts, pts[1:])]
    for p in pts[1:-1]:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
        bmesh.ops.translate(bm, vec=p, verts=bm.verts)
        out.append(obj("p", bm, material))
    return out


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


def export_glb(out):
    """Write `out` (a Path) as Y-up GLB and print one 'PART name polys location' line per object."""
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_yup=True, export_apply=True)
    for o in scene.collection.objects:
        print("PART", o.name, len(o.data.polygons), tuple(round(v, 3) for v in o.location))


def preview(out, assembled=(1.6, (0, 0, 0)), exploded=(5.0, (0, 0, 0.3)), view=(0.35, -1, 0.45)):
    """Optional: when run with `-- --preview <dir>`, render assembled.png and exploded.png.

    `out` is the model.glb path; the exploded shot reads machine.json next to it (glTF explode
    vectors converted to Blender axes). assembled/exploded = (camera distance, look-at target).
    """
    if "--preview" not in sys.argv:
        return
    prev = Path(sys.argv[sys.argv.index("--preview") + 1])
    prev.mkdir(parents=True, exist_ok=True)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 800, 600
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
        cam.location = t + Vector(view).normalized() * dist
        cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(prev / name)
        bpy.ops.render.render(write_still=True)

    shot("assembled.png", *assembled)
    mj = out.parent / "machine.json"
    if mj.exists():
        for p in json.loads(mj.read_text())["parts"]:
            x, y, z = p["explode"]
            bpy.data.objects[p["mesh"]].location += Vector((x, -z, y))  # glTF (x, y, z) -> Blender (x, -z, y)
        shot("exploded.png", *exploded)
