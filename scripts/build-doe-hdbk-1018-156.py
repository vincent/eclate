"""Build machines/doe-hdbk-1018-156/model.glb. Run: blender -b --factory-startup -P scripts/build-doe-hdbk-1018-156.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403  (resets the scene; also gives math, bmesh, Vector, Matrix)

OUT = Path(__file__).resolve().parent.parent / "machines" / "doe-hdbk-1018-156" / "model.glb"
CASE = mat("Casing", (0.13, 0.30, 0.45), 0.45, 0.4)
STEEL = mat("Steel", (0.60, 0.62, 0.65), 0.25, 0.9)
BRONZE = mat("Bronze", (0.70, 0.48, 0.18), 0.35, 0.9)
RED = mat("Wheel", (0.65, 0.06, 0.04), 0.4, 0.3)
RUBBER = mat("Rubber", (0.04, 0.04, 0.045), 0.75, 0.0)
YELLOW = mat("Pincher", (0.90, 0.60, 0.05), 0.4, 0.4)
FLANGE = mat("Flange", (0.35, 0.37, 0.40), 0.4, 0.8)

# Sleeve: the valve body, a rubber tube with a moulded lip at each end
sleeve = [revolve([(0.068, -0.235), (0.088, -0.235), (0.088, 0.235), (0.068, 0.235)], RUBBER)]
for s in (-1, 1):
    a, b = sorted((s * 0.222, s * 0.238))
    sleeve.append(ring(0.068, 0.125, a, b, RUBBER))
for o in sleeve:
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
    o.data.transform(Matrix.Rotation(math.pi / 2, 4, "Y"))
part("Sleeve", sleeve)


def flange(name, s):
    x0, x1 = sorted((s * 0.188, s * 0.221))
    body = xcyl(0.17, x0, x1, FLANGE, seg=64)
    cut(body, xcyl(0.092, x0 - 0.01, x1 + 0.01, FLANGE))
    for i in range(6):
        p = polar(i * math.pi / 3, 0.14)
        cut(body, xcyl(0.014, x0 - 0.01, x1 + 0.01, FLANGE, y=p.x, z=p.y, seg=20))
    part(name, [body])


flange("InletFlange", -1)
flange("OutletFlange", 1)


def half(name, s):
    """One half of the casing; s = -1 front, +1 back."""
    def y(a, b):
        return sorted((s * a, s * b))

    side = slab(-0.14, 0.14, *y(0.132, 0.155), -0.175, 0.30, CASE)
    cut(side, slab(-0.075, 0.075, -0.2, 0.2, 0.01, 0.255, CASE, bevel=0.02))
    pieces = [side, slab(-0.12, 0.12, *y(0.0, 0.132), -0.175, -0.148, CASE)]
    for x0, x1 in ((-0.14, -0.12), (0.12, 0.14)):
        end = slab(x0, x1, *y(0.0, 0.132), -0.175, 0.30, CASE)
        cut(end, xcyl(0.094, x0 - 0.01, x1 + 0.01, CASE))
        pieces.append(end)
    part(name, pieces)


half("CasingFront", -1)
half("CasingBack", 1)

top = slab(-0.145, 0.145, -0.16, 0.16, 0.30, 0.34, CASE, bevel=0.006)
cut(top, disc(0.042, 0.28, 0.36, CASE))
part("TopPlate", [top])

part("StemBushing", [ring(0.022, 0.042, 0.30, 0.375, BRONZE), ring(0.022, 0.058, 0.341, 0.356, BRONZE)])

stem = [disc(0.019, 0.155, 0.505, STEEL), disc(0.035, 0.145, 0.162, STEEL)]
for i in range(12):
    z = 0.175 + i * 0.016
    stem.append(revolve([(0.018, z), (0.0215, z + 0.004), (0.018, z + 0.008)], STEEL, seg=32))
part("Stem", stem)

WZ = 0.43
rim = [polar(i * math.tau / 24, 0.175, z=WZ) for i in range(25)]
wheel = [tube(rim, 0.017, RED), ring(0.0195, 0.045, WZ - 0.022, WZ + 0.022, RED)]
for i in range(4):
    a = i * math.pi / 2 + math.pi / 4
    wheel.append(tube([polar(a, 0.04, z=WZ), polar(a, 0.175, z=WZ)], 0.011, RED))
part("Handwheel", wheel)

part("HandwheelNut", [ring(0.019, 0.036, 0.453, 0.483, STEEL, seg=6)])


def bar(name, z0, z1, nose_z):
    body = slab(-0.048, 0.048, -0.13, 0.13, z0, z1, YELLOW, bevel=0.004)
    for y in (-0.112, 0.112):
        cut(body, disc(0.0115, z0 - 0.05, z1 + 0.05, YELLOW, y=y))
    part(name, [body, ycyl(0.022, -0.095, 0.095, YELLOW, z=nose_z)])


bar("Compressor", 0.110, 0.145, 0.111)
bar("LowerBar", -0.135, -0.110, -0.111)

rods = []
for y in (-0.112, 0.112):
    rods += [disc(0.010, -0.148, 0.30, STEEL, y=y), disc(0.017, -0.148, -0.136, STEEL, y=y)]
part("GuideRods", rods)

export_glb(OUT)
preview(OUT, assembled=(2.4, (0, 0, 0.14)), exploded=(8.2, (0, 0, 0.75)), view=(0.6, -1, 0.45))
