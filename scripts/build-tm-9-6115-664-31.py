"""Build machines/tm-9-6115-664-31/model.glb. Run: blender -b --factory-startup -P scripts/build-tm-9-6115-664-31.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403  (resets the scene; also gives math, bmesh, Vector, Matrix)

OUT = Path(__file__).resolve().parent.parent / "machines" / "tm-9-6115-664-31" / "model.glb"
OLIVE = mat("Olive", (0.16, 0.20, 0.09), 0.6, 0.3)
OLIVE_L = mat("OliveLight", (0.27, 0.32, 0.15), 0.55, 0.3)
STEEL = mat("Steel", (0.55, 0.57, 0.60), 0.3, 0.9)
IRON = mat("CastIron", (0.13, 0.14, 0.16), 0.55, 0.6)
ALU = mat("Aluminium", (0.70, 0.70, 0.68), 0.4, 0.8)
RUST = mat("Exhaust", (0.30, 0.13, 0.06), 0.7, 0.4)
BLACK = mat("Black", (0.02, 0.02, 0.02), 0.6, 0.1)
WHITE = mat("White", (0.85, 0.85, 0.82), 0.4)
RED = mat("Red", (0.55, 0.04, 0.03), 0.4)
BLUE = mat("FuelBlue", (0.05, 0.20, 0.55), 0.4, 0.4)
BRASS = mat("Brass", (0.70, 0.50, 0.15), 0.35, 0.9)
COPPER = mat("Cooler", (0.60, 0.30, 0.12), 0.4, 0.8)

# Enclosure: open tub, nose piece with slots, feet, tie-down rings, fuel module bay
shell = [
    slab(-0.5, 0.5, -0.4, 0.4, 0.06, 0.09, OLIVE),
    slab(-0.5, 0.5, -0.4, -0.375, 0.09, 0.46, OLIVE),
    slab(-0.5, 0.5, 0.375, 0.4, 0.09, 0.46, OLIVE),
    slab(0.475, 0.5, -0.375, 0.375, 0.09, 0.46, OLIVE),
]
nose = slab(-0.56, -0.475, -0.4, 0.4, 0.06, 0.46, OLIVE, 0.025)
for y in (-0.22, 0.0, 0.22):
    cut(nose, box((0.2, 0.14, 0.05), (-0.52, y, 0.18), BLACK, 0.02))
shell.append(nose)
for x in (-0.45, 0.45):
    for y in (-0.35, 0.35):
        shell.append(cyl(0.035, 0.07, (x, y, 0.03), OLIVE))
for x, y in ((-0.45, -0.415), (0.44, -0.415), (-0.45, 0.415), (0.44, 0.415)):
    shell.append(tube([(x - 0.025, y, 0.39), (x - 0.025, y, 0.33), (x, y, 0.31), (x + 0.025, y, 0.33), (x + 0.025, y, 0.39)], 0.008, STEEL))
# access door and cooling air inlet louvres on the front
shell.append(slab(-0.16, 0.08, -0.412, -0.4, 0.15, 0.36, OLIVE_L, 0.004))
shell += [slab(-0.39, -0.22, -0.415, -0.4, z, z + 0.018, BLACK) for z in (0.16, 0.21, 0.26, 0.31)]
# fuel module bay on the back
shell += [
    slab(-0.36, 0.14, 0.4, 0.58, 0.09, 0.11, OLIVE_L),
    slab(-0.36, -0.345, 0.4, 0.58, 0.11, 0.42, OLIVE_L),
    slab(0.125, 0.14, 0.4, 0.58, 0.11, 0.42, OLIVE_L),
]
shell.append(xcyl(0.022, 0.5, 0.55, BRASS, y=0.01, z=0.16))  # fuel fitting
part("Enclosure", shell)

# Lid with alternator opening and latches
lid = slab(-0.54, 0.5, -0.4, 0.4, 0.46, 0.49, OLIVE_L, 0.008)
cut(lid, box((0.27, 0.25, 0.2), (0.215, 0, 0.47), BLACK))
pieces = [lid]
for x in (-0.42, 0.42):
    for y in (-0.33, 0.33):
        pieces += [disc(0.028, 0.49, 0.502, STEEL, x, y), box((0.055, 0.012, 0.012), (x, y, 0.506), BLACK)]
pieces += [slab(-0.48, -0.19, y - 0.012, y + 0.012, 0.49, 0.5, OLIVE) for y in (-0.24, 0.24)]
part("Lid", pieces)

# Cross member and lifting eye
part("LiftingDevice", [
    slab(-0.14, -0.05, -0.41, 0.41, 0.492, 0.515, STEEL, 0.004),
    slab(-0.13, -0.06, -0.06, 0.06, 0.515, 0.535, IRON, 0.004),
    tube([(-0.095, -0.04, 0.53), (-0.095, -0.06, 0.6), (-0.095, 0, 0.64), (-0.095, 0.06, 0.6), (-0.095, 0.04, 0.53)], 0.014, RED),
])

# Diesel engine
eng = [
    slab(-0.3, 0.1, -0.17, 0.17, 0.11, 0.3, IRON, 0.02),
    slab(-0.27, 0.05, -0.11, 0.11, 0.3, 0.37, ALU, 0.012),
    slab(-0.25, 0.02, -0.085, 0.085, 0.37, 0.41, IRON, 0.018),
    disc(0.03, 0.41, 0.43, BLACK, -0.18, 0),
    xcyl(0.13, -0.36, -0.3, STEEL, z=0.23),
    xcyl(0.05, -0.4, -0.36, IRON, z=0.23),
    xcyl(0.05, 0.1, 0.135, STEEL, z=0.23),
]
eng += [slab(x, x + 0.014, -0.195, 0.195, 0.14, 0.27, IRON) for x in (-0.24, -0.17, -0.10, -0.03)]
eng += [slab(x, x + 0.06, y - 0.03, y + 0.03, 0.09, 0.12, BLACK) for x in (-0.28, 0.02) for y in (-0.16, 0.16)]
part("Engine", eng)

# Alternator
alt = [xcyl(0.095, 0.14, 0.29, ALU, z=0.42), xcyl(0.103, 0.165, 0.19, STEEL, z=0.42),
       xcyl(0.103, 0.245, 0.27, STEEL, z=0.42), xcyl(0.05, 0.29, 0.33, BLACK, z=0.42),
       xcyl(0.02, 0.105, 0.14, STEEL, z=0.42), xcyl(0.055, 0.105, 0.125, BLACK, z=0.42)]
part("Alternator", alt)

# Oil cooler with fins and hose stubs
cooler = [slab(0.2, 0.44, -0.47, -0.44, z, z + 0.008, COPPER) for z in [0.13 + 0.022 * i for i in range(11)]]
cooler += [slab(0.18, 0.205, -0.485, -0.425, 0.11, 0.39, ALU, 0.006), slab(0.435, 0.46, -0.485, -0.425, 0.11, 0.39, ALU, 0.006)]
cooler += [ycyl(0.018, -0.44, -0.402, BLACK, x=0.195, z=z) for z in (0.15, 0.35)]
part("OilCooler", cooler)

# Exhaust system: internal exhaust box, outlet and cover
exh = [slab(0.505, 0.61, 0.09, 0.35, 0.13, 0.5, RUST, 0.012)]
exh += [slab(0.61, 0.625, 0.08, 0.36, 0.12, 0.47, OLIVE_L, 0.004)]
exh += [xcyl(0.012, 0.625, 0.635, STEEL, y=y, z=z) for y in (0.11, 0.33) for z in (0.16, 0.43)]
exh += [slab(0.525, 0.59, 0.12, 0.32, 0.5, 0.515, BLACK)]
part("ExhaustSystem", exh)

# Local control panel
panel = [slab(0.505, 0.57, -0.37, -0.11, 0.24, 0.45, OLIVE, 0.008)]
panel += [xcyl(0.035, 0.57, 0.582, WHITE, y=y, z=0.39) for y in (-0.3, -0.18)]
panel += [xcyl(0.012, 0.57, 0.6, STEEL, y=y, z=0.29) for y in (-0.32, -0.24, -0.16)]
panel += [xcyl(0.012, 0.57, 0.588, RED, y=-0.24, z=0.35)]
part("LocalControlPanel", panel)

# NATO receptacle
nato = [xcyl(0.055, 0.505, 0.52, STEEL, y=-0.03, z=0.31), xcyl(0.04, 0.52, 0.575, BLACK, y=-0.03, z=0.31)]
nato += [xcyl(0.011, 0.575, 0.59, BRASS, y=-0.03 + d, z=0.31) for d in (-0.017, 0.017)]
part("NatoReceptacle", nato)

# Remote control panel with its interconnect cable
rem = [slab(-1.06, -0.98, -0.2, 0.2, 0.2, 0.5, OLIVE, 0.008), slab(-0.98, -0.968, -0.23, 0.23, 0.18, 0.52, OLIVE_L, 0.004)]
rem += [xcyl(0.045, -0.968, -0.955, WHITE, y=y, z=0.42) for y in (-0.09, 0.09)]
rem += [xcyl(0.013, -0.968, -0.94, STEEL, y=y, z=0.27) for y in (-0.14, -0.07, 0.07, 0.14)]
rem += [xcyl(0.025, -0.968, -0.945, BLACK, y=0, z=0.27)]
rem += [tube([(-1.02, 0, 0.2), (-1.02, 0, 0.07), (-0.95, 0.08, 0.02), (-0.85, 0.02, 0.02), (-0.9, -0.1, 0.02), (-0.99, -0.04, 0.02)], 0.014, BLACK)]
part("RemoteControlPanel", rem)

# Fuel module cover with slide latches and vent hole
cover = slab(-0.37, 0.15, 0.58, 0.605, 0.09, 0.43, OLIVE, 0.008)
cut(cover, ycyl(0.03, 0.55, 0.64, BLACK, x=-0.11, z=0.3))
top = slab(-0.37, 0.15, 0.402, 0.6, 0.422, 0.44, OLIVE, 0.004)
latches = [box((0.06, 0.016, 0.025), (x, 0.613, 0.39), STEEL, 0.004) for x in (-0.28, -0.11, 0.06)]
part("FuelModuleCover", [cover, top] + latches)

# Fuel filter water separator
part("FuelFilter", [
    disc(0.055, 0.17, 0.33, BLUE, -0.26, 0.49), disc(0.065, 0.33, 0.37, ALU, -0.26, 0.49),
    disc(0.042, 0.13, 0.17, WHITE, -0.26, 0.49), disc(0.012, 0.115, 0.13, BRASS, -0.26, 0.49),
])

# Electric fuel pump
part("FuelPump", [
    xcyl(0.045, -0.15, -0.04, STEEL, y=0.49, z=0.2), xcyl(0.05, -0.04, -0.01, BLACK, y=0.49, z=0.2),
    xcyl(0.015, -0.18, -0.15, BRASS, y=0.49, z=0.2), xcyl(0.015, -0.01, 0.015, BRASS, y=0.49, z=0.2),
    slab(-0.13, -0.06, 0.46, 0.52, 0.11, 0.16, IRON),
])

# Fuel float valve assembly
part("FuelFloatValve", [
    disc(0.048, 0.22, 0.3, ALU, 0.065, 0.49), disc(0.056, 0.3, 0.318, STEEL, 0.065, 0.49),
    disc(0.015, 0.318, 0.35, BRASS, 0.065, 0.49), disc(0.015, 0.11, 0.22, BRASS, 0.065, 0.49),
])

export_glb(OUT)
preview(OUT, assembled=(5.0, (-0.2, 0, 0.3)), exploded=(8.0, (-0.1, 0, 0.55)), view=(0.6, -1, 0.85))
