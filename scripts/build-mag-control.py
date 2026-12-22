"""Build machines/mag-control/model.glb. Run: blender -b --factory-startup -P scripts/build-mag-control.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403

OUT = Path(__file__).resolve().parent.parent / "machines" / "mag-control" / "model.glb"
STEEL = mat("Steel", (0.55, 0.57, 0.60), 0.3, 0.9)
IRON = mat("Iron", (0.22, 0.24, 0.27), 0.5, 0.7)
BRASS = mat("Brass", (0.78, 0.57, 0.20), 0.3, 0.9)
COPPER = mat("Copper", (0.72, 0.35, 0.18), 0.35, 0.8)
BLACK = mat("Bakelite", (0.035, 0.035, 0.04), 0.4)
GREY = mat("Frame", (0.35, 0.37, 0.38), 0.55, 0.4)
PLATE = mat("Nameplate", (0.82, 0.82, 0.78), 0.5)
RED = mat("Red", (0.65, 0.04, 0.03), 0.35)
NICHROME = mat("Heater", (0.75, 0.45, 0.30), 0.35, 0.8)

POLES = (-0.02, 0.025, 0.07)


def screw(x, y, z, r=0.009):
    """Slotted screw head facing the front."""
    return [ycyl(r, y - 0.007, y, STEEL, x=x, z=z), box((r * 1.7, 0.002, r * 0.35), (x, y - 0.008, z), BLACK)]


def label(body, size, x, y, z):
    # text() bakes loc into the mesh, so pre-rotate it: standing up maps (x, z, -y) to (x, y, z)
    o = text(body, size, (x, z, -y), BLACK, depth=0.0015)
    o.rotation_euler.x = math.pi / 2
    return o


# Back frame with the keyhole mounting tab
base = slab(-0.095, 0.095, 0.0, 0.015, 0.0, 0.31, GREY, 0.003)
tab = slab(-0.028, 0.028, 0.0, 0.015, 0.30, 0.345, GREY, 0.008)
keyhole = [ycyl(0.009, -0.001, 0.0, BLACK, z=0.33), slab(-0.004, 0.004, -0.001, 0.0, 0.308, 0.33, BLACK)]
part("Base", [base, tab] + keyhole)

# E-shaped stationary magnet
part("MagnetCore", [
    slab(-0.06, 0.06, -0.014, 0.007, 0.14, 0.21, IRON, 0.001),  # seated in the frame
    slab(-0.06, -0.044, -0.052, -0.014, 0.14, 0.21, IRON),
    slab(-0.009, 0.009, -0.052, -0.014, 0.14, 0.21, IRON),
    slab(0.044, 0.06, -0.052, -0.014, 0.14, 0.21, IRON),
])

# Coil: rectangular winding around the centre leg
coil = slab(-0.04, 0.04, -0.05, -0.018, 0.133, 0.217, COPPER, 0.01)
cut(coil, slab(-0.011, 0.011, -0.1, 0.02, 0.138, 0.212, COPPER))
wraps = [slab(-0.041, -0.012, -0.051, -0.017, z, z + 0.004, BRASS) for z in (0.15, 0.173, 0.196)]
wraps += [slab(0.012, 0.041, -0.051, -0.017, z, z + 0.004, BRASS) for z in (0.15, 0.173, 0.196)]
part("Coil", [coil] + wraps)

part("Armature", [
    slab(-0.062, 0.062, -0.068, -0.055, 0.142, 0.208, STEEL, 0.002),
    slab(-0.012, 0.012, -0.074, -0.068, 0.16, 0.225, IRON),
])

# Contact carrier with three bridging contacts
carrier = [slab(-0.066, 0.066, -0.082, -0.07, 0.217, 0.232, BLACK, 0.002)]
for x in (-0.045, 0.0, 0.045):
    carrier += [slab(x - 0.008, x + 0.008, -0.08, -0.07, 0.232, 0.262, BRASS),
                ycyl(0.008, -0.07, -0.062, STEEL, x=x, z=0.255)]
part("MovingContacts", carrier)

# Line terminals with the fixed contacts
line = [slab(-0.066, 0.075, -0.035, 0.0, 0.245, 0.295, BLACK, 0.004)]
for i, x in enumerate((-0.045, 0.0, 0.045)):
    line += [slab(x - 0.012, x + 0.012, -0.058, -0.035, 0.268, 0.292, BRASS, 0.002),
             slab(x - 0.006, x + 0.006, -0.062, -0.035, 0.248, 0.262, STEEL)]
    line += screw(x, -0.058, 0.28)
    line.append(label(f"L{i + 1}", 0.011, x, -0.036, 0.301))
part("LineTerminals", line)

aux = [slab(-0.112, -0.069, -0.055, 0.0, 0.222, 0.278, BLACK, 0.004)]
for z in (0.236, 0.264):
    aux += [slab(-0.108, -0.078, -0.062, -0.055, z - 0.01, z + 0.01, BRASS, 0.001)]
    aux += screw(-0.093, -0.062, z, 0.008)
part("AuxContacts", aux)

terms = [slab(-0.04, 0.04, -0.098, -0.084, 0.232, 0.25, BLACK, 0.002)]
for x in (-0.025, 0.025):
    terms += [slab(x - 0.009, x + 0.009, -0.102, -0.098, 0.232, 0.25, BRASS)]
    terms += screw(x, -0.102, 0.241, 0.007)
part("CoilTerminals", terms)

# Front cover carrying the nameplate
part("Cover", [
    slab(-0.076, 0.076, -0.098, -0.088, 0.128, 0.214, BLACK, 0.003),
    slab(-0.076, -0.068, -0.088, -0.03, 0.128, 0.214, BLACK),
    slab(0.068, 0.076, -0.088, -0.03, 0.128, 0.214, BLACK),
    slab(-0.064, 0.064, -0.1, -0.098, 0.138, 0.204, PLATE),
    label("MAGNETIC CONTROLLER", 0.0085, 0.0, -0.101, 0.184),
    label("NEMA SIZE 1", 0.012, 0.0, -0.101, 0.158),
])

heaters = []
for x in POLES:
    heaters += [slab(x - 0.016, x + 0.016, -0.03, 0.0, 0.07, 0.11, BLACK, 0.002),
                ycyl(0.008, -0.062, -0.03, IRON, x=x, z=0.09)]
    heaters += [ycyl(0.015, y, y + 0.005, NICHROME, x=x, z=0.09) for y in (-0.058, -0.049, -0.04)]
    heaters.append(ycyl(0.006, -0.066, -0.062, STEEL, x=x, z=0.09))
part("Heaters", heaters)

load = []
for i, x in enumerate(POLES):
    load += [slab(x - 0.018, x + 0.018, -0.03, 0.0, 0.008, 0.063, BLACK, 0.003),
             slab(x - 0.013, x + 0.013, -0.042, -0.03, 0.014, 0.044, BRASS, 0.001)]
    load += screw(x, -0.042, 0.029, 0.01)
    load.append(label(f"T{i + 1}", 0.012, x, -0.031, 0.054))
for x in (0.0025, 0.0475):
    load.append(slab(x - 0.003, x + 0.003, -0.055, 0.0, 0.005, 0.11, BLACK))
part("LoadTerminals", load)

part("OverloadHousing", [
    slab(-0.108, -0.044, -0.065, 0.0, 0.025, 0.122, BLACK, 0.005),
    slab(-0.088, -0.072, -0.069, -0.065, 0.09, 0.11, PLATE),
])

part("ResetButton", [
    ycyl(0.008, -0.085, -0.065, STEEL, x=-0.079, z=0.052),
    slab(-0.097, -0.061, -0.11, -0.085, 0.036, 0.07, RED, 0.004),
])

export_glb(OUT)
preview(OUT, assembled=(1.4, (0, 0, 0.17)), exploded=(2.6, (0, -0.1, 0.17)), view=(-0.9, -1, 0.35))
