"""E.I.D process floor (concept): a cutaway hall with the seven departments in production order.

Run:  Blender -b -P scripts/blender/generate_plant.py -- <out_dir> [render]

Layout in three.js space (Y up): the line runs along +X, bay i is centred on x = BAY_X[i], the back wall is at
z = -5 and the visitor aisle (where the batch tote travels) is at z = +3.2. T() converts to Blender (Z up).

Moving parts are separate named objects with their pivot as origin (the site animates them):
  MILL_JAR_0..2, MILL_WHEEL_0..2   ball mills: jar and flywheel turn about X
  TUMBLER_0..1                     tumbling barrels turn about X
  COAT_HOIST (moves X)  > COAT_BASKET (child, moves Y)   electroless nickel line
  SIEVE_0..3                       sieve stacks gyrate in XZ
  TABLE_0..1                       shape-sorting table decks shake along X
  ROTOR_A, ROTOR_B0, ROTOR_B1      centrifuge rotors spin about Y
  TOTE                             the batch trolley (placed by the site)
Everything else is merged per bay so frustum culling still works.
"""
import sys, os, math, json
sys.path.insert(0, os.path.dirname(__file__))
from axlib import *  # noqa
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), 'out')
RENDER = 'render' in argv
os.makedirs(OUT, exist_ok=True)
reset()

BAY_W = 7.0
BAY_X = [-21 + BAY_W * i for i in range(7)]


def T(x, y, z):
    return (x, -z, y)


def S(sx, sy, sz):
    return (sx, sz, sy)


# ------------------------------------------------------------------ materials (names are the web contract)
FLOOR = mat('EID_Floor', '#7d7f80', 0.0, 0.86)
EPOXY = mat('EID_Epoxy', '#c3c6c8', 0.0, 0.45)
NAVYL = mat('EID_Floor_Navy', '#2c3c6c', 0.0, 0.6)
LINEW = mat('EID_Floor_White', '#e9eaea', 0.0, 0.6)
WALL = mat('EID_Wall', '#e6e6e2', 0.0, 0.8)
WIN = mat('EID_Window', '#b9c6d2', 0.0, 0.2, emit='#dfe7ef', estr=0.9)
STRUCT = mat('EID_Steel_Structure', '#3e444c', 0.5, 0.55)
LAMP = mat('EID_Lamp', '#ffffff', 0.0, 0.3, emit='#fff8ee', estr=6.0)
PAINT = mat('EID_Machine_White', '#e4e6e8', 0.0, 0.4, coat=0.2)
NAVY = mat('EID_Machine_Navy', '#2c3c6c', 0.1, 0.45, coat=0.2)
GREY = mat('EID_Machine_Grey', '#8c9196', 0.3, 0.5)
DARK = mat('EID_Graphite', '#2b2e33', 0.3, 0.5)
STAIN = mat('EID_Stainless', '#b3b8bc', 1.0, 0.3)
STEEL = mat('EID_Steel', '#9aa0a5', 1.0, 0.42)
RUBBER = mat('EID_Rubber', '#1b1c1e', 0.0, 0.8)
BENCH = mat('EID_Bench_Top', '#dcdcd8', 0.0, 0.55)
GLASS = mat('EID_Glass', '#dfe8ee', 0.0, 0.05, alpha=0.22)
AMBER = mat('EID_Liquid_Amber', '#cf8a1d', 0.0, 0.12, alpha=0.78)
NICKEL = mat('EID_Liquid_Nickel', '#4f8a6e', 0.0, 0.1, alpha=0.82)
CLOUD = mat('EID_Liquid_Cloud', '#c4c9ce', 0.0, 0.2, alpha=0.6)
SETTLE = mat('EID_Liquid_Settled', '#5b6066', 0.0, 0.5, alpha=0.9)
GRIT = mat('EID_Diamond_Grit', '#3d4146', 0.6, 0.35)
SCREEN = mat('EID_Screen', '#16233d', 0.1, 0.15, emit='#2c3c6c', estr=0.7)
CHAMP = mat('EID_Champagne', '#d8d1c3', 0.2, 0.45)
PP = mat('EID_PP', '#ecebe5', 0.0, 0.55)          # polypropylene: acid-resistant tanks, sinks, carboys
PPG = mat('EID_PP_Grey', '#a9adaf', 0.0, 0.6)
YEL = mat('EID_Safety_Yellow', '#e0ad12', 0.0, 0.45, coat=0.2)
GRN = mat('EID_Safety_Green', '#1d7a4c', 0.0, 0.4, emit='#2fa86a', estr=0.6)

STATIC = {i: [] for i in range(-1, 7)}   # -1 = hall
MOVING = []
BAY = -1


def keep(o):
    STATIC[BAY].append(o)
    return o


def bx(size3, pos3, m, bevel=0.0, rot=(0, 0, 0)):
    return keep(box('b', S(*size3), T(*pos3), m, bevel, 2, rot))


def vcyl(r, y0, y1, x, z, m, segs=32, chamfer=0.0, r_top=None):
    """Vertical cylinder (three Y axis) at (x, z) from y0 to y1."""
    return keep(cyl('c', r, y0, y1, T(x, 0, z), 'z', segs, m, chamfer, r_top))


def xcyl(r, x0, x1, y, z, m, segs=32, chamfer=0.0):
    """Cylinder along three X."""
    return keep(cyl('c', r, x0, x1, T(0, y, z), 'x', segs, m, chamfer))


def lathe(profile, x, y, z, m, segs=32):
    return keep(revolve('r', profile, T(x, y, z), 'z', segs, m))


def legs(x, z, w, d, h, m=STRUCT, t=0.05):
    for sx in (-1, 1):
        for sz in (-1, 1):
            bx((t, h, t), (x + sx * (w / 2 - t / 2), h / 2, z + sz * (d / 2 - t / 2)), m)


def bench(x, z, w, d, h=0.9, top=BENCH, body=PAINT, shelf=False):
    bx((w, 0.04, d), (x, h - 0.02, z), top, 0.006)
    bx((w - 0.04, h - 0.16, d - 0.06), (x, (h - 0.16) / 2 + 0.1, z), body, 0.01)
    bx((w - 0.1, 0.1, d - 0.12), (x, 0.05, z), DARK)
    if shelf:
        for sx in (-1, 1):
            bx((0.04, 0.9, 0.04), (x + sx * (w / 2 - 0.04), h + 0.45, z - d / 2 + 0.06), STEEL)
        bx((w, 0.03, 0.34), (x, h + 0.6, z - d / 2 + 0.2), STAIN, 0.004)


def moving(o, name):
    o.name = name
    if o.data:
        o.data.name = name
    MOVING.append(o)
    return o


def mk(name, parts):
    return moving(join(parts, name), name)


# ------------------------------------------------------------------ hall
BAY = -1
X0, X1 = BAY_X[0] - BAY_W / 2 - 0.5, BAY_X[-1] + BAY_W / 2 + 0.5
bx((X1 - X0 + 2, 0.2, 14), ((X0 + X1) / 2, -0.1, 0), FLOOR)
for i, x in enumerate(BAY_X):
    bx((BAY_W - 0.6, 0.01, 7.6), (x, 0.005, -1.0), EPOXY)
    # navy zone outline
    for (sx, sz, px, pz) in ((BAY_W - 0.6, 0.06, x, 2.77), (BAY_W - 0.6, 0.06, x, -4.77), (0.06, 7.6, x - (BAY_W - 0.6) / 2, -1.0), (0.06, 7.6, x + (BAY_W - 0.6) / 2, -1.0)):
        bx((sx, 0.012, sz), (px, 0.016, pz), NAVYL)
# aisle edge lines (dashed)
d = X0 + 0.4
while d < X1 - 0.8:
    bx((0.9, 0.012, 0.07), (d + 0.45, 0.004, 2.05), LINEW)
    bx((0.9, 0.012, 0.07), (d + 0.45, 0.004, 4.35), LINEW)
    d += 1.6
# back wall + window band
bx((X1 - X0, 6.4, 0.2), ((X0 + X1) / 2, 3.2, -5.1), WALL)
bx((X1 - X0 - 1, 0.9, 0.05), ((X0 + X1) / 2, 5.2, -4.98), WIN)
# end wall (left) low, the right end stays open
bx((0.2, 6.4, 8.4), (X0, 3.2, -0.9), WALL)
# columns + roof trusses at each bay boundary
for k in range(8):
    x = BAY_X[0] - BAY_W / 2 + BAY_W * k
    for z in (-4.85, 2.9):
        bx((0.28, 6.6, 0.28), (x, 3.3, z), STRUCT)
    bx((0.22, 0.5, 8.2), (x, 6.75, -1.0), STRUCT)
    bx((0.12, 0.12, 8.2), (x, 6.35, -1.0), STRUCT)
for z in (-4.85, -1.0, 2.9):
    bx((X1 - X0, 0.18, 0.18), ((X0 + X1) / 2, 6.95, z), STRUCT)
# glass partitions between bays (back half only, so the aisle stays open)
for k in range(1, 7):
    x = BAY_X[0] - BAY_W / 2 + BAY_W * k
    bx((0.03, 2.3, 5.6), (x, 1.15, -2.2), GLASS)
    bx((0.06, 0.06, 5.6), (x, 2.3, -2.2), STEEL)
    bx((0.06, 2.3, 0.06), (x, 1.15, 0.6), STEEL)
# wall panel seams + a navy skirting band along the back wall
for k in range(int((X1 - X0) / 1.75)):
    bx((0.03, 6.0, 0.02), (X0 + 0.9 + k * 1.75, 3.0, -4.99), mat('EID_Wall_Seam', '#d3d4d0', 0.0, 0.8))
bx((X1 - X0, 0.5, 0.03), ((X0 + X1) / 2, 0.25, -4.985), NAVYL)
# department numbers painted on each bay floor, readable from the aisle
for i, x in enumerate(BAY_X):
    bpy.ops.object.text_add(location=T(x + 1.75, 0.03, 1.55))
    tx = bpy.context.object
    tx.data.body = f'{i + 1:02d}'
    tx.data.size = 0.95
    tx.data.align_x = 'LEFT'
    bpy.ops.object.convert(target='MESH')
    setmat(tx, NAVYL)
    keep(tx)
# lamps: two linear fittings per bay
for x in BAY_X:
    for z in (-3.0, 0.2):
        bx((2.4, 0.06, 0.16), (x, 4.6, z), LAMP)
        for sx in (-1, 1):
            bx((0.01, 1.9, 0.01), (x + sx * 1.1, 5.6, z), STEEL)

# ------------------------------------------------------------------ 01 Crushing & Tumbling
BAY = 0
x0 = BAY_X[0]
for k, dx in enumerate((-2.0, 0.0, 2.0)):
    x = x0 + dx; z = -1.4
    # frame table
    legs(x, z, 1.3, 0.8, 0.72)
    bx((1.32, 0.06, 0.82), (x, 0.75, z), GREY, 0.01)
    # motor + belt guard
    bx((0.34, 0.26, 0.3), (x - 0.4, 0.91, z + 0.18), NAVY, 0.02)
    # roller bearings
    for sz in (-0.16, 0.16):
        xcyl(0.035, -0.32, 0.38, 0.86, z + sz, STEEL).location.x += x
    # jar: horizontal steel pot with a bolted lid, turns on the rollers
    jar = [cyl('j', 0.17, -0.28, 0.28, T(0, 0, 0), 'x', 40, STAIN, chamfer=0.015)]
    jar.append(cyl('jl', 0.185, 0.27, 0.31, T(0, 0, 0), 'x', 40, STEEL, chamfer=0.006))
    for b in range(6):
        t = TAU * b / 6
        jar.append(cyl('jb', 0.012, 0.3, 0.33, T(0, 0.13 * math.sin(t), 0.13 * math.cos(t)), 'x', 8, DARK))
    j = mk(f'MILL_JAR_{k}', jar); j.location = T(x + 0.05, 1.04, z)
    # flywheel
    wh = [tube('w', 0.3, 0.34, -0.03, 0.03, T(0, 0, 0), 'x', 56, DARK)]
    wh.append(cyl('wh', 0.06, -0.05, 0.05, T(0, 0, 0), 'x', 24, STEEL))
    for s in range(5):
        t = TAU * s / 5
        o = box('sp', S(0.04, 0.03, 0.3), T(0, 0.15 * math.sin(t), 0.15 * math.cos(t)), DARK)
        o.rotation_euler = (0, 0, 0); o.rotation_euler.x = -t
        wh.append(o)
    w = mk(f'MILL_WHEEL_{k}', wh); w.location = T(x - 0.72, 1.05, z + 0.18)
# tumbling barrels on A-frames at the back
for k, dx in enumerate((-1.4, 1.4)):
    x = x0 + dx; z = -3.6
    for sx in (-0.7, 0.7):
        bx((0.07, 1.3, 0.07), (x + sx, 0.65, z - 0.3), STRUCT, rot=T(0, 0, 0))
        bx((0.07, 1.3, 0.07), (x + sx, 0.65, z + 0.3), STRUCT)
        bx((0.07, 0.07, 0.7), (x + sx, 1.28, z), STRUCT)
    bx((0.4, 0.4, 0.36), (x - 1.0, 0.2, z), NAVY, 0.02)
    b = [cyl('tb', 0.48, -0.55, 0.55, T(0, 0, 0), 'x', 6, NAVY, chamfer=0.02)]
    b.append(box('hatch', S(0.4, 0.02, 0.3), T(0, 0.43, 0), STEEL, 0.01))
    for sx in (-0.56, 0.56):
        b.append(cyl('ax', 0.05, sx - 0.05, sx + 0.05, T(0, 0, 0), 'x', 16, STEEL))
    tb = mk(f'TUMBLER_{k}', b); tb.location = T(x, 1.3, z)
# raw material drums
for k in range(4):
    vcyl(0.28, 0, 0.88, x0 + 2.4 + (k % 2) * 0.62, -3.5 + (k // 2) * 0.62, DARK, 28, 0.02)

# ------------------------------------------------------------------ 02 Chemical Cleaning
BAY = 1
x0 = BAY_X[1]
# hot acid baths: two tiers of stirrer hotplates with flasks, under a full-length extraction canopy
bench(x0 + 0.3, -3.9, 4.6, 0.75, top=PPG, body=PP)
for tier, (y, zz) in enumerate(((0.9, -3.95), (1.92, -4.05))):
    if tier:
        bx((4.6, 0.04, 0.5), (x0 + 0.3, y - 0.02, -4.0), PPG)
        for sx in (-2.25, 0, 2.25):
            bx((0.05, 1.05, 0.05), (x0 + 0.3 + sx, 1.42, -3.8), PP)
            bx((0.05, 1.05, 0.05), (x0 + 0.3 + sx, 1.42, -4.22), PP)
    for k in range(6):
        x = x0 - 1.6 + k * 0.76
        bx((0.2, 0.1, 0.26), (x, y + 0.05, zz), PAINT, 0.012)
        bx((0.15, 0.005, 0.15), (x, y + 0.101, zz), DARK)
        # conical flask: glass shell + amber charge
        lathe([(0, 0), (0.095, 0), (0.1, 0.012), (0.05, 0.16), (0.022, 0.2), (0.022, 0.26), (0.026, 0.27)], x, y + 0.1, zz, GLASS, 28)
        lathe([(0, 0.004), (0.092, 0.004), (0.068, 0.1), (0, 0.1)], x, y + 0.1, zz, AMBER, 28)
# extraction canopy over the bench, ducted up through the roof
bx((4.8, 0.32, 0.95), (x0 + 0.3, 2.86, -3.95), PP, 0.02)
bx((4.8, 0.04, 0.95), (x0 + 0.3, 2.69, -3.95), PPG)
bx((4.8, 0.5, 0.04), (x0 + 0.3, 2.45, -3.47), PP)
for sx in (-1.5, 1.5):
    vcyl(0.13, 3.0, 4.6, x0 + 0.3 + sx, -4.0, PPG, 20)
# fume hood on the left
hx = x0 - 2.55
bx((1.4, 0.9, 0.85), (hx, 0.45, -3.75), PP, 0.01)
bx((1.42, 0.05, 0.87), (hx, 0.92, -3.75), PPG)
bx((1.4, 1.3, 0.08), (hx, 1.6, -4.15), PAINT)
for sx in (-0.68, 0.68):
    bx((0.06, 1.3, 0.85), (hx + sx, 1.6, -3.75), PAINT)
bx((1.4, 0.36, 0.85), (hx, 2.42, -3.75), PAINT, 0.01)
bx((1.26, 0.62, 0.02), (hx, 1.6, -3.33), GLASS)
bx((1.3, 0.05, 0.04), (hx, 1.29, -3.32), NAVY)
vcyl(0.12, 2.6, 4.6, hx, -3.9, PPG, 20)
# acid-resistant wash island: polypropylene body, sink and gooseneck taps
bench(x0 + 0.6, -0.9, 2.6, 0.9, top=PP, body=PP)
bx((0.72, 0.012, 0.52), (x0 + 1.3, 0.902, -0.9), PPG)
bx((0.6, 0.004, 0.4), (x0 + 1.3, 0.91, -0.9), DARK)
for dx in (-0.15, 0.15):
    vcyl(0.018, 0.9, 1.28, x0 + 1.3 + dx, -1.25, PP, 12)
    bx((0.03, 0.03, 0.2), (x0 + 1.3 + dx, 1.28, -1.16), PP)
    vcyl(0.012, 1.2, 1.28, x0 + 1.3 + dx, -1.07, PP, 10)
for k in range(4):
    lathe([(0, 0), (0.09, 0), (0.095, 0.012), (0.048, 0.15), (0.02, 0.19), (0.02, 0.25)], x0 - 0.3 + k * 0.3, 0.9, -0.85, GLASS, 24)
# acid store: ventilated polypropylene cabinet, waste carboys beside it
ax_ = x0 - 2.55
bx((1.0, 1.15, 0.55), (ax_, 0.575, -1.1), PP, 0.015)
bx((0.005, 1.0, 0.5), (ax_, 0.6, -0.822), PPG)
for dx in (-0.06, 0.06):
    bx((0.03, 0.22, 0.03), (ax_ + dx, 0.75, -0.81), DARK)
bx((0.22, 0.22, 0.005), (ax_, 1.0, -0.821), YEL)
vcyl(0.06, 1.15, 1.6, ax_ + 0.3, -1.2, PPG, 16)
for k in range(3):
    cx_ = ax_ - 0.32 + k * 0.32
    bx((0.24, 0.36, 0.2), (cx_, 0.18, -0.45), PP, 0.03)
    vcyl(0.035, 0.36, 0.42, cx_ + 0.06, -0.45, NAVY, 12)

# ------------------------------------------------------------------ 03 Nickel Coating
BAY = 2
x0 = BAY_X[2]
# loose grit cannot hang in a basket: it is coated in stirred, heated reactors, then rinsed on a filter
REACT_X = [x0 - 1.75, x0, x0 + 1.75]
for k, x in enumerate(REACT_X):
    z = -2.3
    # stand: four legs and a top frame round the vessel
    legs(x, z, 1.12, 1.12, 0.84, STRUCT, 0.06)
    for (sx, sz, px, pz) in ((1.12, 0.06, 0, 0.53), (1.12, 0.06, 0, -0.53), (0.06, 1.12, 0.53, 0), (0.06, 1.12, -0.53, 0)):
        bx((sx, 0.07, sz), (x + px, 0.84, z + pz), STRUCT)
    # polypropylene vessel with a cone bottom and a drain valve; open top with the bath showing
    lathe([(0, 0.34), (0.08, 0.34), (0.44, 0.64), (0.47, 0.68), (0.47, 1.36), (0, 1.36)], x, 0, z, PP, 48)
    vcyl(0.452, 1.36, 1.372, x, z, NICKEL if k < 2 else CLOUD, 48)
    keep(tube('rim', 0.452, 0.49, 1.3, 1.46, T(x, 0, z), 'z', 48, PPG))
    bx((0.96, 0.05, 0.03), (x, 1.0, z + 0.47), NAVY)
    vcyl(0.035, 0.16, 0.34, x, z, PPG, 16)
    xcyl(0.03, x - 0.02, x + 0.3, 0.2, z, STAIN, 12)
    bx((0.06, 0.12, 0.06), (x + 0.16, 0.28, z), DARK)
    # bridge across the rim carrying the stirrer drive
    for sx in (-0.53, 0.53):
        bx((0.06, 0.7, 0.06), (x + sx, 1.19, z), STRUCT)
    bx((1.12, 0.08, 0.14), (x, 1.56, z), STRUCT)
    bx((0.22, 0.14, 0.22), (x, 1.67, z), DARK, 0.015)
    vcyl(0.11, 1.74, 2.06, x, z, NAVY, 28, 0.01)
    vcyl(0.115, 2.06, 2.1, x, z, DARK, 28)
    # temperature and pH probes dipping into the bath
    for (dx, dz) in ((0.3, -0.2), (-0.28, -0.24)):
        vcyl(0.012, 1.0, 1.66, x + dx, z + dz, DARK, 10)
        vcyl(0.022, 1.58, 1.66, x + dx, z + dz, NAVY, 12)
    # stirrer: shaft, two-blade impeller and a bolted coupling, spun by the site
    st = [cyl('st', 0.018, 0.66, 1.52, T(0, 0, 0), 'z', 16, STEEL),
          box('bl', S(0.34, 0.03, 0.07), T(0, 0.72, 0), STEEL, 0.004),
          box('bl2', S(0.07, 0.03, 0.34), T(0, 0.9, 0), STEEL, 0.004),
          cyl('cp', 0.05, 1.44, 1.52, T(0, 0, 0), 'z', 20, DARK)]
    for sx in (-1, 1):
        st.append(box('bo', S(0.022, 0.04, 0.022), T(0.05 * sx, 1.48, 0), STEEL))
    M = mk(f'STIRRER_{k}', st); M.location = T(x, 0, z)
    # heater and controller on the front of the stand
    bx((0.34, 0.4, 0.12), (x + 0.36, 0.5, z + 0.62), NAVY, 0.012)
    bx((0.18, 0.08, 0.005), (x + 0.36, 0.6, z + 0.682), SCREEN)
    bx((0.04, 0.04, 0.02), (x + 0.28, 0.42, z + 0.69), GRN)
# heating-jacket water loop along the back of the reactors
xcyl(0.028, REACT_X[0], REACT_X[2], 0.95, -2.95, STAIN, 12)
for x in REACT_X:
    vcyl(0.024, 0.95, 1.12, x, -2.95, STAIN, 12)
    bx((0.05, 0.05, 0.22), (x, 1.12, -2.85), STAIN)
# rinse filter: small vessel on legs with a filter plate and a receiver below
fx, fz = x0 + 1.15, -0.55
legs(fx, fz, 0.6, 0.6, 0.7, STRUCT, 0.04)
bx((0.6, 0.05, 0.6), (fx, 0.7, fz), STRUCT)
lathe([(0, 0.62), (0.12, 0.62), (0.28, 0.76), (0.3, 0.8), (0.3, 1.16), (0, 1.16)], fx, 0, fz, PP, 36)
keep(tube('frim', 0.27, 0.31, 1.12, 1.2, T(fx, 0, fz), 'z', 36, PPG))
vcyl(0.272, 1.14, 1.15, fx, fz, CLOUD, 36)
vcyl(0.17, 0.0, 0.42, fx, fz, PP, 28, 0.02)
vcyl(0.02, 0.42, 0.62, fx, fz, PPG, 10)
# weighing bench: balance and beakers of coated grit
bench(x0 - 1.3, -0.55, 1.7, 0.7)
bx((0.3, 0.08, 0.34), (x0 - 1.75, 0.94, -0.58), PAINT, 0.01)
vcyl(0.09, 0.98, 0.99, x0 - 1.75, -0.6, STAIN, 24)
bx((0.12, 0.05, 0.005), (x0 - 1.75, 0.95, -0.408), SCREEN)
for k in range(3):
    bx_ = x0 - 1.3 + k * 0.26
    lathe([(0, 0), (0.07, 0), (0.07, 0.14), (0.074, 0.15)], bx_, 0.9, -0.55, GLASS, 24)
    vcyl(0.066, 0.905, 0.95, bx_, -0.55, GRIT, 24)
# drying oven
bx((1.0, 1.6, 0.8), (x0 + 2.3, 0.8, -4.0), PAINT, 0.02)
bx((0.8, 1.1, 0.02), (x0 + 2.3, 0.9, -3.59), DARK)
bx((0.05, 0.4, 0.04), (x0 + 2.65, 0.95, -3.56), STEEL)
bx((0.18, 0.08, 0.005), (x0 + 2.3, 1.5, -3.595), SCREEN)
# chemical dosing drums
for k in range(3):
    vcyl(0.22, 0, 0.7, x0 - 2.6 + k * 0.5, -4.1, NAVY if k == 1 else PP, 24, 0.02)

# ------------------------------------------------------------------ 04 Mesh Sorting & Tabling
BAY = 3
x0 = BAY_X[3]
bench(x0, -3.85, 5.6, 0.8, h=0.75, top=STEEL)
for k in range(4):
    x = x0 - 2.1 + k * 1.4; z = -3.85
    vcyl(0.26, 0.75, 0.87, x, z, NAVY, 40, 0.015)
    for sx in (-0.2, 0.2):
        vcyl(0.016, 0.87, 1.62, x + sx, z, STEEL, 12)
    bx((0.5, 0.04, 0.08), (x, 1.62, z), STEEL, 0.006)
    vcyl(0.03, 1.5, 1.66, x, z, DARK, 12)
    # stack: pan + six test sieves (stainless frames, dark mesh)
    parts = [cyl('pan', 0.2, 0, 0.05, T(0, 0, 0), 'z', 40, STAIN, 0.006)]
    for s in range(6):
        y = 0.05 + s * 0.085
        parts.append(tube('sv', 0.185, 0.2, y, y + 0.08, T(0, 0, 0), 'z', 40, STAIN))
        parts.append(cyl('mesh', 0.186, y + 0.01, y + 0.012, T(0, 0, 0), 'z', 40, DARK))
    parts.append(cyl('lid', 0.205, 0.565, 0.59, T(0, 0, 0), 'z', 40, STEEL, 0.006))
    sv = mk(f'SIEVE_{k}', parts); sv.location = T(x, 0.88, z)
# shape-sorting tables: frame, inclined deck that shakes, feed hopper, collecting trays
for k, dx in enumerate((-1.6, 1.6)):
    x = x0 + dx; z = -0.9
    legs(x, z, 1.8, 1.1, 0.8)
    bx((1.82, 0.05, 1.12), (x, 0.8, z), GREY)
    bx((0.5, 0.3, 0.6), (x - 0.4, 0.97, z), NAVY, 0.02)
    deck = [box('dk', S(1.6, 0.03, 1.0), T(0, 0, 0), STAIN, 0.006)]
    for r in range(9):
        deck.append(box('rib', S(0.012, 0.012, 0.98), T(-0.7 + r * 0.175, 0.02, 0), STEEL))
    deck.append(box('grit', S(1.1, 0.006, 0.6), T(0.1, 0.019, 0.05), GRIT))
    dk = mk(f'TABLE_{k}', deck); dk.location = T(x, 1.17, z)
    dk.rotation_euler = (math.radians(4), math.radians(-6), 0)
    lathe([(0.02, 0), (0.18, 0.28), (0.18, 0.4)], x + 0.6, 1.25, z - 0.3, STAIN, 24)
    for sz in (-0.62, 0.62):
        bx((1.4, 0.08, 0.16), (x, 0.88, z + sz), STAIN, 0.008)

# ------------------------------------------------------------------ 05 Micron Grading
BAY = 4
x0 = BAY_X[4]
bench(x0 - 0.2, -3.9, 4.6, 0.75)
for k in range(8):
    x = x0 - 2.1 + k * 0.54
    # sedimentation cylinder: glass, settled layer at the bottom, cloudy suspension above
    keep(tube('cg', 0.085, 0.092, 0.9, 1.95, T(x, 0, -3.9), 'z', 28, GLASS))
    vcyl(0.08, 0.9, 0.9 + 0.04 + 0.02 * (k % 3), x, -3.9, SETTLE, 24)
    vcyl(0.08, 0.96 + 0.02 * (k % 3), 1.55 + 0.04 * (k % 4), x, -3.9, CLOUD, 24)
    vcyl(0.11, 0.9, 0.92, x, -3.9, DARK, 24)
bx((4.4, 0.04, 0.06), (x0 - 0.2, 1.7, -3.82), STEEL)
# settling tanks: conical bottoms on legs
for k, dx in enumerate((-1.8, -0.4)):
    x = x0 + dx; z = -1.6
    lathe([(0.04, 0.55), (0.5, 1.15), (0.5, 2.0), (0.52, 2.02), (0, 2.02)], x, 0, z, STAIN, 40)
    for a in range(3):
        t = TAU * a / 3 + 0.4
        bx((0.06, 1.2, 0.06), (x + 0.45 * math.cos(t), 0.6, z + 0.45 * math.sin(t)), STRUCT)
    vcyl(0.03, 0.2, 0.55, x, z, STEEL, 12)
# island bench with a benchtop centrifuge (lid open)
bench(x0 + 1.6, -0.9, 2.2, 0.9)
cx, cz = x0 + 1.6, -0.9
keep(lathe([(0, 0), (0.3, 0), (0.32, 0.03), (0.32, 0.34), (0.26, 0.36), (0.24, 0.34), (0.24, 0.06), (0, 0.06)], cx, 0.9, cz, PAINT, 48))
bx((0.2, 0.08, 0.02), (cx, 1.06, cz + 0.315), SCREEN)
lid = keep(cyl('lid', 0.3, 0, 0.05, T(0, 0, 0), 'z', 48, NAVY, 0.01))
lid.location = T(cx, 1.42, cz - 0.42); lid.rotation_euler.x = math.radians(-80)
rot = [cyl('hub', 0.05, 0, 0.06, T(0, 0, 0), 'z', 24, STEEL)]
for a in range(6):
    t = TAU * a / 6
    o = cyl('bkt', 0.035, -0.06, 0.06, T(0.15 * math.cos(t), 0.02, 0.15 * math.sin(t)), 'z', 16, STAIN)
    rot.append(o)
    arm = box('arm', S(0.15, 0.02, 0.03), T(0.075 * math.cos(t), 0.03, 0.075 * math.sin(t)), STEEL)
    arm.rotation_euler.z = t
    rot.append(arm)
R = mk('ROTOR_A', rot); R.location = T(cx, 1.12, cz)

# ------------------------------------------------------------------ 06 Sub-Micron Grading
BAY = 5
x0 = BAY_X[5]
for k, dx in enumerate((-1.8, 0.0)):
    x = x0 + dx; z = -1.4
    # floor-standing high-speed centrifuge, lid hinged open
    bx((0.95, 0.95, 0.8), (x, 0.475, z), PAINT, 0.03)
    bx((0.97, 0.08, 0.82), (x, 0.04, z), DARK)
    bx((0.3, 0.12, 0.02), (x + 0.2, 0.8, z + 0.41), SCREEN)
    bx((0.97, 0.02, 0.06), (x, 0.6, z + 0.41), NAVY)
    keep(tube('bowl', 0.3, 0.33, 0.6, 0.96, T(x, 0, z - 0.02), 'z', 48, STEEL))
    lid = keep(box('lid', S(0.95, 0.06, 0.8), T(0, 0, 0), PAINT, 0.02))
    lid.location = T(x, 1.32, z - 0.62); lid.rotation_euler.x = math.radians(-75)
    rot = [cyl('rc', 0.24, 0, 0.1, T(0, 0, 0), 'z', 40, STAIN, 0.01), cyl('rn', 0.05, 0.1, 0.16, T(0, 0, 0), 'z', 20, DARK)]
    for a in range(8):
        t = TAU * a / 8
        rot.append(cyl('h', 0.028, 0.098, 0.102, T(0.17 * math.cos(t), 0, 0.17 * math.sin(t)), 'z', 12, DARK))
    R = mk(f'ROTOR_B{k}', rot); R.location = T(x, 0.84, z - 0.02)
# column rack: smaller cylinders for the finest fractions
bench(x0 + 1.9, -3.9, 2.8, 0.75)
for k in range(10):
    x = x0 + 0.75 + (k % 5) * 0.5; z = -3.75 - (k // 5) * 0.3
    keep(tube('cg', 0.05, 0.055, 0.9, 1.6, T(x, 0, z), 'z', 20, GLASS))
    vcyl(0.048, 0.9, 1.4 + 0.03 * (k % 4), x, z, CLOUD, 16)
# laminar flow cabinet
bx((1.6, 0.9, 0.75), (x0 - 1.6, 0.45, -3.85), PAINT, 0.01)
bx((1.62, 0.04, 0.77), (x0 - 1.6, 0.92, -3.85), STAIN)
bx((1.6, 1.0, 0.08), (x0 - 1.6, 1.45, -4.2), PAINT)
for sx in (-0.78, 0.78):
    bx((0.04, 1.0, 0.75), (x0 - 1.6 + sx, 1.45, -3.85), GLASS)
bx((1.6, 0.4, 0.75), (x0 - 1.6, 2.15, -3.85), PAINT, 0.01)
bx((1.5, 0.08, 0.005), (x0 - 1.6, 2.15, -3.47), NAVY)

# ------------------------------------------------------------------ 07 QC Mesh, QC Micron
BAY = 6
x0 = BAY_X[6]
# QC Mesh bench (left): microscope, image-analysis monitor, balance, test sieves
bench(x0 - 1.7, -3.8, 2.8, 0.8)
mx = x0 - 2.4
bx((0.26, 0.05, 0.3), (mx, 0.925, -3.75), DARK, 0.01)
bx((0.06, 0.42, 0.08), (mx, 1.16, -3.86), DARK, 0.01)
vcyl(0.05, 1.0, 1.06, mx, -3.7, STEEL, 20)
keep(cyl('obj', 0.04, 0, 0.18, T(mx, 1.18, -3.72), (0, 0.3, -1), 20, DARK))
for sx in (-0.04, 0.04):
    keep(cyl('eye', 0.018, 0, 0.12, T(mx + sx, 1.34, -3.78), (0, 0.6, 0.8), 14, DARK))
bx((0.62, 0.38, 0.03), (x0 - 1.7, 1.25, -3.95), DARK, 0.008)
bx((0.58, 0.34, 0.005), (x0 - 1.7, 1.25, -3.934), SCREEN)
bx((0.05, 0.2, 0.05), (x0 - 1.7, 0.98, -3.98), STEEL)
bx((0.28, 0.1, 0.32), (x0 - 0.8, 0.85, -3.7), PAINT, 0.01)
vcyl(0.1, 0.9, 0.915, x0 - 0.8, -3.7, STAIN, 24)
for s in range(4):
    keep(tube('ts', 0.1, 0.11, 0.8 + s * 0.05, 0.84 + s * 0.05, T(x0 - 1.15, 0, -3.55), 'z', 28, STAIN))
# QC Micron (right): particle-size analyser with its dispersion unit, and an SEM with its console
bench(x0 + 1.4, -3.8, 2.4, 0.8)
ax = x0 + 1.0
bx((0.95, 0.42, 0.46), (ax, 1.01, -3.8), PAINT, 0.03)
bx((0.97, 0.05, 0.48), (ax, 1.03, -3.8), NAVY)
bx((0.3, 0.32, 0.32), (ax + 0.75, 0.96, -3.75), PAINT, 0.02)
keep(tube('bk', 0.075, 0.08, 1.12, 1.3, T(ax + 0.75, 0, -3.75), 'z', 24, GLASS))
vcyl(0.074, 1.12, 1.24, ax + 0.75, -3.75, CLOUD, 20)
# SEM: column on a desk-height chamber, console beside it
sx0, sz0 = x0 + 2.4, -1.2
bx((1.0, 0.85, 0.9), (sx0, 0.425, sz0), PAINT, 0.03)
bx((1.02, 0.04, 0.92), (sx0, 0.03, sz0), DARK)
vcyl(0.26, 0.85, 1.1, sx0, sz0, PAINT, 40, 0.02)
vcyl(0.17, 1.1, 1.95, sx0, sz0, PAINT, 36, 0.015)
vcyl(0.2, 1.95, 2.05, sx0, sz0, NAVY, 36, 0.01)
bx((0.26, 0.2, 0.05), (sx0, 0.95, sz0 + 0.46), STEEL, 0.01)
bench(x0 + 0.8, -0.9, 1.5, 0.8, h=0.75)
for k, dx in enumerate((-0.33, 0.33)):
    bx((0.6, 0.38, 0.03), (x0 + 0.8 + dx, 1.08, -1.2), DARK, 0.008)
    bx((0.56, 0.34, 0.005), (x0 + 0.8 + dx, 1.08, -1.183), SCREEN)
    bx((0.05, 0.14, 0.05), (x0 + 0.8 + dx, 0.82, -1.22), STEEL)
# retained-sample cabinet: open shelves of glass jars facing the aisle
cxs, czb = x0 - 1.3, 0.15
bx((1.6, 1.4, 0.04), (cxs, 0.7, czb), PAINT)
for sx in (-0.78, 0.78):
    bx((0.04, 1.4, 0.45), (cxs + sx, 0.7, czb + 0.22), PAINT)
bx((1.6, 0.04, 0.45), (cxs, 1.4, czb + 0.22), PAINT)
for r in range(3):
    y = 0.08 + r * 0.44
    bx((1.52, 0.02, 0.42), (cxs, y, czb + 0.22), STAIN)
    for c in range(7):
        x = cxs - 0.6 + c * 0.2
        keep(tube('jg', 0.05, 0.055, y + 0.01, y + 0.14, T(x, 0, czb + 0.26), 'z', 16, GLASS))
        vcyl(0.05, y + 0.01, y + 0.06 + 0.03 * ((r + c) % 3), x, czb + 0.26, GRIT if (r + c) % 2 else CLOUD, 14)
        vcyl(0.057, y + 0.14, y + 0.17, x, czb + 0.26, NAVY if c % 3 else DARK, 16)

# ------------------------------------------------------------------ plant services and safety details
BAY = -1
RED = mat('EID_Safety_Red', '#b3261e', 0.0, 0.4, coat=0.3)
GALV = mat('EID_Galv', '#a9aeb2', 0.8, 0.5)
# saw-cut joints in the concrete aisle
for zj in (6.75,):
    bx((X1 - X0, 0.004, 0.014), ((X0 + X1) / 2, 0.001, zj), DARK)
for k in range(8):
    xj = BAY_X[0] - BAY_W / 2 + BAY_W * k
    bx((0.014, 0.004, 4.1), (xj, 0.001, 4.95), DARK)
# cable tray along the back wall, a conduit drop and a control box in every bay
TY = 4.05
bx((X1 - X0 - 0.6, 0.02, 0.32), ((X0 + X1) / 2, TY, -4.72), GALV)
for zt in (-4.87, -4.57):
    bx((X1 - X0 - 0.6, 0.09, 0.015), ((X0 + X1) / 2, TY + 0.045, zt), GALV)
for x in BAY_X:
    cx = x + 2.25
    vcyl(0.022, 2.05, TY, cx, -4.93, GALV, 12)
    bx((0.42, 0.52, 0.16), (cx, 1.8, -4.9), GREY, 0.01)
    bx((0.12, 0.07, 0.01), (cx - 0.08, 1.95, -4.817), SCREEN)
    for b in range(3):
        bx((0.035, 0.035, 0.012), (cx + 0.06 + b * 0.05, 1.95, -4.817), NAVY if b else RED)
    for hy in range(4):
        bx((0.03, 0.03, 0.6), (cx - 0.2 + hy * 0.13, TY - 0.03, -4.72), STEEL)  # tray hangers
# sprinkler main under the roof, a head every few metres
xcyl(0.05, X0 + 0.5, X1 - 0.5, 6.05, 0.9, RED, 16)
xh = X0 + 1.5
while xh < X1 - 1:
    vcyl(0.014, 5.85, 6.0, xh, 0.9, RED, 8)
    vcyl(0.035, 5.8, 5.85, xh, 0.9, STEEL, 12, r_top=0.012)
    xh += 3.5
# fire extinguishers + signs on the back columns
for k in range(1, 7):
    xc = BAY_X[0] - BAY_W / 2 + BAY_W * k
    ex, ez = xc + 0.22, -4.6
    vcyl(0.085, 0.55, 1.02, ex, ez, RED, 24, 0.02)
    vcyl(0.05, 1.02, 1.07, ex, ez, RED, 16, r_top=0.03)
    vcyl(0.018, 1.07, 1.13, ex, ez, DARK, 10)
    bx((0.12, 0.02, 0.03), (ex + 0.05, 1.13, ez), DARK)
    bx((0.016, 0.36, 0.016), (ex - 0.095, 0.86, ez + 0.03), RUBBER)  # hose
    bx((0.2, 0.04, 0.05), (ex, 0.8, ez - 0.1), STEEL)                # wall bracket
    bx((0.22, 0.22, 0.01), (ex, 1.55, -4.7), RED)
    bx((0.12, 0.12, 0.004), (ex, 1.55, -4.693), PAINT)
# yellow bollards guarding the aisle columns
for k in range(8):
    xc = BAY_X[0] - BAY_W / 2 + BAY_W * k
    vcyl(0.07, 0.0, 1.05, xc, 3.25, YEL, 20, 0.02)
    vcyl(0.074, 0.62, 0.7, xc, 3.25, DARK, 20)
# exit door on the end wall
bx((0.05, 2.25, 1.1), (X0 + 0.11, 1.125, 0.9), GREY, 0.01)
bx((0.06, 2.35, 0.06), (X0 + 0.12, 1.175, 0.32), STRUCT)
bx((0.06, 2.35, 0.06), (X0 + 0.12, 1.175, 1.48), STRUCT)
bx((0.06, 0.06, 1.22), (X0 + 0.12, 2.32, 0.9), STRUCT)
bx((0.04, 0.05, 0.7), (X0 + 0.15, 1.05, 0.9), STEEL)             # push bar
bx((0.04, 0.16, 0.42), (X0 + 0.13, 2.6, 0.9), GRN)               # lit exit sign

BAY = 1
xs = BAY_X[1] + 2.95
# combination safety shower / eyewash in the chemical bay
vcyl(0.025, 0.0, 2.3, xs, -4.55, YEL, 12)
vcyl(0.17, 0.02, 0.05, xs, -4.55, YEL, 24)
bx((0.025, 0.025, 0.35), (xs, 2.3, -4.38), YEL)
vcyl(0.15, 2.18, 2.24, xs, -4.2, YEL, 24, r_top=0.05)
bx((0.025, 0.025, 0.28), (xs, 1.0, -4.42), YEL)
vcyl(0.13, 0.98, 1.06, xs, -4.27, YEL, 24, r_top=0.16)
bx((0.2, 0.2, 0.01), (xs, 2.55, -4.98), GRN)
# floor drains in the wet bays
for bi in (1, 2):
    BAY = bi
    dx, dz = BAY_X[bi] - 2.4, 1.9
    bx((0.6, 0.006, 0.3), (dx, 0.011, dz), DARK)
    for sl in range(7):
        bx((0.6, 0.004, 0.018), (dx, 0.016, dz - 0.12 + sl * 0.04), STEEL)

# ------------------------------------------------------------------ the batch tote (placed by the site)
BAY = -1
t = [box('tr', S(1.1, 0.06, 0.75), T(0, 0.3, 0), NAVY, 0.012)]
for sx in (-0.45, 0.45):
    for sz in (-0.3, 0.3):
        t.append(cyl('wh', 0.08, -0.03, 0.03, T(sx, 0.08, sz), '-y', 20, RUBBER))
        t.append(box('lg', S(0.04, 0.22, 0.04), T(sx, 0.19, sz), STEEL))
for sz in (-0.33, 0.33):
    t.append(box('hd', S(0.035, 0.75, 0.035), T(-0.53, 0.68, sz), STEEL))
t.append(box('hb', S(0.035, 0.035, 0.7), T(-0.53, 1.05, 0), STEEL))
# lidded stainless drum carrying the batch
t.append(cyl('drum', 0.3, 0.33, 0.95, T(0.08, 0, 0), 'z', 40, STAIN, 0.02))
for y in (0.45, 0.83):
    t.append(cyl('hoop', 0.31, y, y + 0.03, T(0.08, 0, 0), 'z', 40, STEEL))
t.append(cyl('lid', 0.315, 0.95, 0.99, T(0.08, 0, 0), 'z', 40, NAVY, 0.01))
t.append(box('tag', S(0.16, 0.12, 0.005), T(0.08, 0.68, 0.302), PAINT))
tote = mk('TOTE', t); tote.location = T(0, 0, 0)

# ------------------------------------------------------------------ merge + export
for k, objs in STATIC.items():
    if objs:
        join(objs, 'HALL' if k < 0 else f'BAY_{k}')
bpy.context.view_layer.update()
export_glb(os.path.join(OUT, 'plant.glb'))
print('exported', len(bpy.data.objects), 'objects;', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'), 'faces')

if RENDER:
    studio_render(os.path.join(OUT, 'plant_preview.png'), T(-34, 20, 28), T(0, 0, -1.5), lens=32, res=(1800, 900), samples=24)
    for i in (0, 2, 3, 6):
        sc = bpy.context.scene
        cam = sc.camera
        cam.location = T(BAY_X[i] + 1.5, 3.6, 6.5)
        d = Vector(T(BAY_X[i], 0.9, -1.8)) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(OUT, f'bay{i}.png')
        bpy.ops.render.render(write_still=True)
