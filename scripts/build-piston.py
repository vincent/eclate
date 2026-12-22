"""Build machines/piston/model.glb. Run: blender -b --factory-startup -P scripts/build-piston.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403

OUT = Path(__file__).resolve().parent.parent / "machines" / "piston" / "model.glb"
ALU = mat("Aluminium", (0.72, 0.73, 0.75), 0.35, 0.8)
COMP = mat("CompressionRing", (0.20, 0.21, 0.23), 0.3, 0.9)
OIL = mat("OilRing", (0.55, 0.36, 0.12), 0.35, 0.9)
PIN = mat("PinSteel", (0.85, 0.87, 0.90), 0.15, 1.0)
CLIP = mat("Clip", (0.65, 0.12, 0.08), 0.4, 0.7)
ROD = mat("ForgedSteel", (0.30, 0.33, 0.38), 0.4, 0.85)
BRONZE = mat("Bronze", (0.70, 0.45, 0.18), 0.3, 0.9)
BEARING = mat("Bearing", (0.75, 0.62, 0.38), 0.25, 0.9)
BOLT = mat("BoltSteel", (0.12, 0.13, 0.15), 0.35, 0.9)

BIG = -0.15  # crank end centre height

# Piston: hollow crown and skirt, ring grooves, pin bosses
body = disc(0.05, -0.036, 0.055, ALU, seg=96)
cut(body, disc(0.041, -0.05, 0.036, ALU, seg=96))
for z0, z1 in ((0.0385, 0.0425), (0.0285, 0.0325), (-0.028, -0.021)):
    cut(body, ring(0.0445, 0.06, z0, z1, ALU, seg=96))
for x in (-0.014, 0.014):
    cut(body, disc(0.019, 0.050, 0.07, ALU, x=x))
for s in (-1, 1):
    cut(body, box((0.036, 0.02, 0.036), (0, s * 0.057, 0), ALU))
cut(body, ycyl(0.0132, -0.07, 0.07, ALU))
bosses = []
for y0, y1 in ((-0.043, -0.018), (0.018, 0.043)):
    boss = ycyl(0.019, y0, y1, ALU)
    cut(boss, ycyl(0.0132, -0.07, 0.07, ALU))
    bosses.append(boss)
part("Piston", [body, *bosses])


def split_ring(z0, z1, material):
    r = ring(0.0447, 0.0512, z0, z1, material, seg=96)
    cut(r, box((0.004, 0.02, 0.02), (0.02, -0.047, (z0 + z1) / 2), material, rot=(0, 0, 0.4)))
    return r


part("CompressionRingTop", [split_ring(0.0388, 0.0422, COMP)])
part("CompressionRingSecond", [split_ring(0.0288, 0.0322, COMP)])
part("OilRing", [split_ring(-0.0277, -0.0257, OIL), split_ring(-0.0257, -0.0233, OIL),
                 split_ring(-0.0233, -0.0213, OIL)])

pin = ycyl(0.0129, -0.0428, 0.0428, PIN)
cut(pin, ycyl(0.0075, -0.06, 0.06, PIN))
part("PistonPin", [pin])

for name, y in (("CirclipFront", -0.0447), ("CirclipRear", 0.0447)):
    c = ycyl(0.0132, y - 0.0014, y + 0.0014, CLIP)
    cut(c, ycyl(0.0095, y - 0.01, y + 0.01, CLIP))
    cut(c, box((0.006, 0.01, 0.01), (0, y, 0.012), CLIP))
    part(name, [c])

bush = ycyl(0.0158, -0.0155, 0.0155, BRONZE)
cut(bush, ycyl(0.0131, -0.03, 0.03, BRONZE))
part("PinBushing", [bush])


def half(target, upper):
    """Keep the half above (upper) or below the big-end split plane."""
    cut(target, box((0.3, 0.3, 0.2), (0, 0, BIG + (-0.1 if upper else 0.1)), ROD))
    return target


def big_end(upper):
    s = 1 if upper else -1
    eye = half(ycyl(0.044, -0.016, 0.016, ROD, z=BIG, seg=64), upper)
    cut(eye, ycyl(0.0335, -0.04, 0.04, ROD, z=BIG, seg=64))
    lugs = []
    for x in (-0.047, 0.047):
        lug = box((0.022, 0.028, 0.017), (x, 0, BIG + s * 0.0087), ROD, bevel=0.002)
        cut(lug, ycyl(0.0335, -0.04, 0.04, ROD, z=BIG, seg=64))
        cut(lug, cyl(0.0052, 0.08, (x, 0, BIG), ROD))
        lugs.append(lug)
    return [eye, *lugs]


small = ycyl(0.022, -0.0155, 0.0155, ROD)
cut(small, ycyl(0.016, -0.03, 0.03, ROD))
shank = [slab(x - 0.0035, x + 0.0035, -0.011, 0.011, -0.110, -0.019, ROD, bevel=0.0015) for x in (-0.011, 0.011)]
shank.append(slab(-0.009, 0.009, -0.004, 0.004, -0.110, -0.019, ROD))
shank.append(slab(-0.018, 0.018, -0.011, 0.011, -0.116, -0.103, ROD, bevel=0.003))
part("ConnectingRod", [small, *shank, *big_end(True)])
part("RodCap", big_end(False))


def shell(name, upper):
    s = half(ycyl(0.0334, -0.015, 0.015, BEARING, z=BIG, seg=64), upper)
    cut(s, ycyl(0.0295, -0.04, 0.04, BEARING, z=BIG, seg=64))
    part(name, [s])


shell("UpperBearing", True)
shell("LowerBearing", False)

for name, x in (("RodBoltLeft", -0.047), ("RodBoltRight", 0.047)):
    part(name, [cyl(0.005, 0.033, (x, 0, BIG + 0.001), BOLT),
                cyl(0.0095, 0.009, (x, 0, BIG + 0.022), BOLT, seg=6),
                cyl(0.0105, 0.002, (x, 0, BIG + 0.0182), BOLT)])

export_glb(OUT)
preview(OUT, assembled=(1.0, (0, 0, -0.07)), exploded=(1.9, (0, 0, 0.0)), view=(-0.55, -1, 0.4))
