"""Build machines/doe-hdbk-1018-135/model.glb. Run: blender -b --factory-startup -P scripts/build-doe-hdbk-1018-135.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403  (resets the scene; also gives math, bmesh, Vector, Matrix)

OUT = Path(__file__).resolve().parent.parent / "machines" / "doe-hdbk-1018-135" / "model.glb"
BODY = mat("Body", (0.16, 0.30, 0.45), 0.45, 0.6)
BONNET = mat("Bonnet", (0.22, 0.40, 0.55), 0.45, 0.6)
PIPE = mat("Pipe", (0.40, 0.42, 0.45), 0.4, 0.8)
STEEL = mat("Steel", (0.70, 0.72, 0.75), 0.25, 0.9)
BOLT = mat("Bolt", (0.20, 0.20, 0.22), 0.35, 0.9)
BRASS = mat("Brass", (0.80, 0.58, 0.22), 0.3, 0.9)
GASKET = mat("Gasket", (0.75, 0.18, 0.12), 0.8, 0.0)
PACKING = mat("Packing", (0.90, 0.85, 0.65), 0.9, 0.0)
WHEEL = mat("Wheel", (0.70, 0.08, 0.06), 0.4, 0.3)

BORE = 0.10


def xring(r0, r1, x0, x1, material):
    o = xcyl(r1, x0, x1, material, seg=64)
    cut(o, xcyl(r0, x0 - 0.01, x1 + 0.01, material, seg=64))
    return o


def hollow(o):
    """Cut the flow bore and the slot the disk slides in."""
    cut(o, xcyl(BORE, -0.3, 0.3, BODY, seg=64))
    cut(o, xcyl(0.118, -0.032, 0.032, BODY, seg=64))
    cut(o, slab(-0.032, 0.032, -0.118, 0.118, 0.0, 0.3, BODY))
    return o


# Body with integral end flanges, neck, top flange and the two seat rings.
body = [
    hollow(xcyl(0.135, -0.145, 0.145, BODY, seg=64)),
    hollow(xcyl(0.19, -0.17, -0.14, BODY, seg=64)),
    hollow(xcyl(0.19, 0.14, 0.17, BODY, seg=64)),
    hollow(slab(-0.07, 0.07, -0.14, 0.14, 0.0, 0.205, BODY, 0.02)),
    hollow(disc(0.17, 0.20, 0.23, BODY)),
    xring(BORE, 0.116, -0.033, -0.023, BRASS),
    xring(BORE, 0.116, 0.023, 0.033, BRASS),
]
part("Body", body)

# Disk (gate) with the threaded boss that rides on the stem.
gate = xcyl(0.114, -0.021, 0.021, BRASS, seg=64)
boss = slab(-0.022, 0.022, -0.042, 0.042, 0.08, 0.15, BRASS, 0.006)
cut(gate, cyl(0.02, 0.2, (0, 0, 0.14), BRASS))
cut(boss, cyl(0.02, 0.2, (0, 0, 0.14), BRASS))
part("Disk", [gate, boss, xring(0.085, 0.108, -0.023, -0.019, STEEL), xring(0.085, 0.108, 0.019, 0.023, STEEL)])

stem = [cyl(0.017, 0.63, (0, 0, 0.385), STEEL), cyl(0.012, 0.03, (0, 0, 0.71), STEEL)]
stem += [ring(0.015, 0.025, 0.085 + i * 0.016, 0.093 + i * 0.016, STEEL) for i in range(16)]
part("Stem", stem)

part("BonnetGasket", [ring(0.12, 0.17, 0.23, 0.238, GASKET)])

part("Bonnet", [
    ring(0.12, 0.17, 0.238, 0.268, BONNET),
    revolve([(0.12, 0.262), (0.14, 0.262), (0.125, 0.32), (0.09, 0.36), (0.045, 0.385),
             (0.02, 0.385), (0.02, 0.365), (0.075, 0.34), (0.11, 0.31)], BONNET),
    ring(0.02, 0.045, 0.375, 0.455, BONNET),
    ring(0.035, 0.055, 0.45, 0.50, BONNET),
    ring(0.05, 0.085, 0.478, 0.50, BONNET),
])

bolts = []
for i in range(8):
    p = polar(math.tau * (i + 0.5) / 8, 0.148)
    bolts += [cyl(0.009, 0.075, (p.x, p.y, 0.2375), BOLT),
              cyl(0.018, 0.018, (p.x, p.y, 0.277), BOLT, seg=6)]
part("BonnetBolts", bolts)

part("Packing", [ring(0.0175, 0.0345, 0.452 + i * 0.016, 0.465 + i * 0.016, PACKING) for i in range(3)])

gland = [ring(0.018, 0.034, 0.50, 0.535, BRASS), ring(0.018, 0.085, 0.53, 0.55, BRASS)]
for x in (-0.068, 0.068):
    gland += [cyl(0.008, 0.11, (x, 0, 0.52), BOLT),
              cyl(0.015, 0.016, (x, 0, 0.558), BOLT, seg=6)]
part("PackingGland", gland)

rim = [polar(math.tau * i / 24, 0.21, z=0.64) for i in range(25)]
wheel = [tube(rim, 0.022, WHEEL), ring(0.017, 0.042, 0.615, 0.665, WHEEL)]
for i in range(4):
    a = math.tau * i / 4 + math.pi / 4
    wheel.append(tube([polar(a, 0.035, z=0.64), polar(a, 0.125, z=0.64), polar(a, 0.21, z=0.64)], 0.012, WHEEL))
part("Handwheel", wheel)

nut = cyl(0.032, 0.03, (0, 0, 0.68), BRASS, seg=6)
cut(nut, cyl(0.0125, 0.06, (0, 0, 0.68), BRASS))
part("HandwheelNut", [nut])

for side, label in ((-1, "Inlet"), (1, "Outlet")):
    def span(a, b):
        return sorted((side * a, side * b))

    part(label + "Gasket", [xring(BORE, 0.136, *span(0.17, 0.178), GASKET)])
    pieces = [xring(BORE, 0.19, *span(0.178, 0.208), PIPE), xring(BORE, 0.122, *span(0.20, 0.34), PIPE)]
    for i in range(8):
        p = polar(math.tau * (i + 0.5) / 8, 0.162)
        y, z = p.x, p.y
        pieces += [xcyl(0.009, *span(0.125, 0.22), BOLT, y=y, z=z),
                   xcyl(0.018, *span(0.208, 0.224), BOLT, y=y, z=z, seg=6),
                   xcyl(0.018, *span(0.124, 0.14), BOLT, y=y, z=z, seg=6)]
    part(label + "Flange", pieces)

export_glb(OUT)
preview(OUT, assembled=(2.8, (0, 0, 0.24)), exploded=(9.5, (0, 0, 1.1)), view=(0.45, -1, 0.4))
