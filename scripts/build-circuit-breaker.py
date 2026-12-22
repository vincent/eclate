"""Build machines/circuit-breaker/model.glb. Run: blender -b --factory-startup -P scripts/build-circuit-breaker.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403

OUT = Path(__file__).resolve().parent.parent / "machines" / "circuit-breaker" / "model.glb"

CASE = mat("Case", (0.07, 0.055, 0.05), 0.5, 0.0)
COVER = mat("Cover", (0.13, 0.11, 0.10), 0.45, 0.0)
HANDLE = mat("Handle", (0.75, 0.73, 0.68), 0.4, 0.0)
STEEL = mat("Steel", (0.55, 0.57, 0.60), 0.3, 0.9)
DARK = mat("DarkSteel", (0.22, 0.24, 0.28), 0.4, 0.8)
COPPER = mat("Copper", (0.80, 0.38, 0.18), 0.3, 0.9)
BRAID = mat("Braid", (0.62, 0.30, 0.14), 0.6, 0.7)
SILVER = mat("Silver", (0.85, 0.86, 0.88), 0.2, 1.0)
BRASS = mat("Brass", (0.78, 0.62, 0.25), 0.3, 0.9)
RED = mat("Trip", (0.65, 0.08, 0.05), 0.4, 0.1)
BLUE = mat("Mechanism", (0.10, 0.28, 0.55), 0.35, 0.6)

POLES = (-0.056, 0.0, 0.056)

# Base of the molded case: floor, outer walls, barriers between poles.
base = [slab(-0.15, 0.15, -0.09, 0.09, 0.0, 0.012, CASE, 0.002)]
for y0, y1 in ((-0.09, -0.083), (0.083, 0.09)):
    base.append(slab(-0.15, 0.15, y0, y1, 0.012, 0.05, CASE, 0.0015))
for y in (-0.028, 0.028):
    base.append(slab(-0.108, 0.108, y - 0.002, y + 0.002, 0.012, 0.038, CASE))
for x0, x1 in ((-0.15, -0.144), (0.144, 0.15)):
    for y0, y1 in ((-0.083, -0.074), (-0.038, -0.018), (0.018, 0.038), (0.074, 0.083)):
        base.append(slab(x0, x1, y0, y1, 0.012, 0.05, CASE))
part("CaseBase", base)

# Cover with handle slot and terminal barrier fins.
top = slab(-0.15, 0.15, -0.09, 0.09, 0.094, 0.104, COVER, 0.002)
cut(top, box((0.066, 0.036, 0.04), (0.005, 0, 0.099), COVER))
cover = [top]
for y0, y1 in ((-0.09, -0.084), (0.084, 0.09)):
    cover.append(slab(-0.15, 0.15, y0, y1, 0.05, 0.094, COVER, 0.0015))
for x in (-0.135, 0.135):
    for y in (-0.028, 0.028):
        cover.append(slab(x - 0.015, x + 0.015, y - 0.004, y + 0.004, 0.104, 0.114, COVER, 0.001))
for x in (-0.09, 0.09):
    for y in (-0.07, 0.07):
        cover.append(disc(0.008, 0.104, 0.107, STEEL, x, y))
cover.append(slab(0.055, 0.115, -0.045, 0.045, 0.104, 0.106, HANDLE))
part("CaseCover", cover)

# Operating handle.
handle = [
    slab(-0.009, 0.019, -0.016, 0.016, 0.084, 0.135, HANDLE, 0.006),
    slab(-0.026, 0.036, -0.016, 0.016, 0.082, 0.090, HANDLE, 0.002),
]
for z in (0.112, 0.120, 0.128):
    handle.append(slab(-0.012, 0.022, -0.013, 0.013, z, z + 0.003, HANDLE))
part("Handle", handle)

# Over-center toggle mechanism in the middle pole.
mech = []
for y in (-0.021, 0.021):
    mech.append(slab(-0.018, 0.034, y - 0.002, y + 0.002, 0.047, 0.078, BLUE, 0.001))
    for x, z in ((-0.008, 0.055), (0.024, 0.055), (0.006, 0.072)):
        mech.append(ycyl(0.0045, y - 0.004, y + 0.004, STEEL, x, z))
for y in (-0.014, 0.014):
    coil = []
    for i in range(97):
        t = i / 96
        a = t * 8 * 2 * math.pi
        coil.append((-0.006 + 0.022 * t + 0.005 * math.cos(a), y + 0.005 * math.sin(a), 0.055 + 0.020 * t))
    mech.append(tube(coil, 0.0012, STEEL, res=4))
mech.append(tube([(-0.008, 0, 0.055), (0.012, 0, 0.066), (0.006, 0, 0.082)], 0.004, STEEL))
mech.append(ycyl(0.004, -0.023, 0.023, STEEL, 0.006, 0.072))
part("Mechanism", mech)

stationary, moving, chutes, braids, trips, line, load = [], [], [], [], [], [], []
for y in POLES:
    # Fixed contact strap from the line terminal.
    stationary += pipe([(-0.116, y, 0.022), (-0.096, y, 0.016), (-0.064, y, 0.016), (-0.064, y, 0.026)], 0.0035, COPPER)
    stationary.append(box((0.014, 0.014, 0.005), (-0.064, y, 0.028), SILVER, 0.001))

    # Moving contact arm.
    moving += pipe([(0.004, y, 0.043), (-0.028, y, 0.047), (-0.064, y, 0.036)], 0.0038, COPPER)
    moving.append(box((0.013, 0.013, 0.005), (-0.064, y, 0.033), SILVER, 0.001))

    # Arc chute: stacked U-shaped steel plates between insulating sides.
    for i in range(7):
        z = 0.031 + i * 0.0065
        for s in (-1, 1):
            chutes.append(slab(-0.092, -0.052, y + s * 0.008, y + s * 0.020, z, z + 0.0022, STEEL))
        chutes.append(slab(-0.098, -0.084, y - 0.020, y + 0.020, z, z + 0.0022, STEEL))
    for s in (-1, 1):
        chutes.append(slab(-0.098, -0.070, y + s * 0.020, y + s * 0.023, 0.029, 0.074, HANDLE))

    # Flexible braid from the arm pivot to the trip element.
    for dy in (-0.004, 0.004):
        braids.append(tube([(0.004, y + dy, 0.041), (0.018, y + dy * 2, 0.018), (0.042, y + dy * 2, 0.017), (0.064, y + dy, 0.024)], 0.0032, BRAID))

    # Thermal-magnetic trip element.
    trips.append(slab(0.062, 0.098, y - 0.012, y + 0.012, 0.014, 0.022, COPPER, 0.001))
    trips.append(slab(0.065, 0.070, y - 0.007, y + 0.007, 0.022, 0.068, BRASS))
    trips.append(slab(0.070, 0.073, y - 0.007, y + 0.007, 0.022, 0.068, STEEL))
    for s in (-1, 1):
        trips.append(slab(0.076, 0.096, y + s * 0.010, y + s * 0.015, 0.022, 0.052, DARK))
    trips.append(slab(0.090, 0.096, y - 0.015, y + 0.015, 0.022, 0.052, DARK))
    trips += pipe([(0.096, y, 0.018), (0.118, y, 0.022)], 0.0035, COPPER)

    # Terminal connectors: clamp block with wire opening and screw.
    for pieces, x in ((line, -0.129), (load, 0.129)):
        block = box((0.024, 0.030, 0.030), (x, y, 0.027), BRASS, 0.002)
        cut(block, box((0.040, 0.016, 0.014), (x, y, 0.025), BRASS))
        pieces.append(block)
        pieces.append(disc(0.008, 0.042, 0.052, STEEL, x, y))
        pieces.append(box((0.013, 0.003, 0.002), (x, y, 0.0525), DARK))

# Insulating crossbar ties the three arms together.
moving.append(ycyl(0.006, -0.068, 0.068, CASE, -0.012, 0.046))

part("StationaryContacts", stationary)
part("MovingContacts", moving)
part("ArcExtinguishers", chutes)
part("Braids", braids)
part("TripUnits", trips)
part("LineTerminals", line)
part("LoadTerminals", load)

bar = [ycyl(0.005, -0.072, 0.072, RED, 0.052, 0.072)]
for y in POLES:
    bar.append(slab(0.054, 0.063, y - 0.008, y + 0.008, 0.056, 0.072, RED, 0.001))
bar.append(slab(0.034, 0.052, -0.006, 0.006, 0.069, 0.075, RED, 0.001))
part("TripBar", bar)

export_glb(OUT)
preview(OUT, assembled=(1.2, (0, 0, 0.06)), exploded=(2.6, (0, 0, 0.3)), view=(0.35, -1, 0.45))
