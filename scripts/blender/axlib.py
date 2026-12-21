"""Shared Blender helpers for the AXIOM asset generators.

Units are metres, Blender Z up. glTF export converts (x, y, z) -> three.js (x, z, -y); helpers that write
three.js-space metadata (explode vectors, TCP offsets) call `to_three` so the web code never has to convert.
"""
import bpy, bmesh, math, json
from mathutils import Vector, Matrix

TAU = math.tau


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def col():
    return bpy.context.scene.collection


def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


_MATS = {}


def mat(name, hexcol, metal=0.0, rough=0.5, emit=None, estr=0.0, alpha=1.0, coat=0.0):
    """Principled material, cached by name. Names are the contract with lib/materials (web overrides by name)."""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(hexcol), 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.25
    if emit:
        b.inputs['Emission Color'].default_value = (*srgb(emit), 1)
        b.inputs['Emission Strength'].default_value = estr
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'BLENDED'
    _MATS[name] = m
    return m


def to_three(v):
    x, y, z = v
    return [round(x, 5), round(z, 5), round(-y, 5)]


def activate(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def setmat(o, m):
    o.data.materials.clear(); o.data.materials.append(m)
    return o


def link_mesh(name, bm, m=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); col().objects.link(o)
    if m:
        setmat(o, m)
    return o


# ------------------------------------------------------------------ frames
def frame(axis):
    """Orthonormal (a, u, v) with `a` the axis direction."""
    a = Vector(axis).normalized()
    t = Vector((0, 0, 1)) if abs(a.z) < 0.9 else Vector((1, 0, 0))
    u = a.cross(t).normalized(); v = a.cross(u).normalized()
    return a, u, v


AX = {'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1), '-x': (-1, 0, 0), '-y': (0, -1, 0), '-z': (0, 0, -1)}


# ------------------------------------------------------------------ primitives
def revolve(name, profile, center=(0, 0, 0), axis='z', segs=64, m=None, smooth_deg=40, phase=0.0, arc=TAU):
    """Lathe an open profile [(r, h), ...] around `axis` through `center`. r == 0 points become poles."""
    a, u, v = frame(AX[axis] if isinstance(axis, str) else axis)
    c = Vector(center); bm = bmesh.new(); rings = []
    full = abs(arc - TAU) < 1e-6
    n = segs if full else segs + 1
    for (r, h) in profile:
        if r < 1e-7:
            rings.append([bm.verts.new(c + a * h)])
            continue
        ring = []
        for k in range(n):
            t = phase + arc * k / segs
            ring.append(bm.verts.new(c + a * h + (u * math.cos(t) + v * math.sin(t)) * r))
        rings.append(ring)
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(segs if full else segs):
            k1 = (k + 1) % n if full else k + 1
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                bm.faces.new((A[0], B[k1], B[k]))
            elif len(B) == 1:
                bm.faces.new((A[k], A[k1], B[0]))
            else:
                bm.faces.new((A[k], A[k1], B[k1], B[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = link_mesh(name, bm, m)
    smooth(o, smooth_deg)
    return o


def cyl(name, r, h0, h1, center=(0, 0, 0), axis='z', segs=48, m=None, chamfer=0.0, r_top=None):
    """Solid cylinder along `axis` from h0 to h1 (relative to center) with optional edge chamfer."""
    rt = r if r_top is None else r_top
    c = chamfer
    if c > 0:
        prof = [(0, h0), (r - c, h0), (r, h0 + c), (rt, h1 - c), (rt - c, h1), (0, h1)]
    else:
        prof = [(0, h0), (r, h0), (rt, h1), (0, h1)]
    return revolve(name, prof, center, axis, segs, m)


def tube(name, r_in, r_out, h0, h1, center=(0, 0, 0), axis='z', segs=64, m=None, chamfer=0.0):
    c = chamfer
    prof = [(r_in + c, h0), (r_out - c, h0), (r_out, h0 + c), (r_out, h1 - c), (r_out - c, h1), (r_in + c, h1),
            (r_in, h1 - c), (r_in, h0 + c), (r_in + c, h0)] if c > 0 else \
        [(r_in, h0), (r_out, h0), (r_out, h1), (r_in, h1), (r_in, h0)]
    o = revolve(name, prof, center, axis, segs, m)
    weld(o)
    return o


def box(name, size, loc, m=None, bevel=0.0, segs=3, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    activate(o); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        bevel_mod(o, bevel, segs)
    if m:
        setmat(o, m)
    return o


def sphere(name, r, loc, m=None, seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.object; o.name = name
    if m:
        setmat(o, m)
    smooth(o)
    return o


def torus(name, R, r, center, axis='z', m=None, maj=64, mn=12):
    a = Vector(AX[axis] if isinstance(axis, str) else axis)
    rot = a.to_track_quat('Z', 'Y').to_euler()
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=center, rotation=rot,
                                     major_segments=maj, minor_segments=mn)
    o = bpy.context.object; o.name = name
    if m:
        setmat(o, m)
    smooth(o)
    return o


# ------------------------------------------------------------------ 2D outlines + extrusion
def _hull(pts):
    pts = sorted(set((round(p[0], 6), round(p[1], 6)) for p in pts))
    if len(pts) <= 2:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def circles_hull(circles, n=96, extra=()):
    """Convex outline around circles [(cx, cy, r)] (and extra points)."""
    pts = list(extra)
    for (cx, cy, r) in circles:
        for k in range(n):
            t = TAU * k / n
            pts.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return _hull(pts)


def rrect(w, h, r, cx=0.0, cy=0.0, n=8):
    pts = []
    for (sx, sy, a0) in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ox, oy = cx + sx * (w / 2 - r), cy + sy * (h / 2 - r)
        for k in range(n + 1):
            t = math.radians(a0 + 90 * k / n)
            pts.append((ox + r * math.cos(t), oy + r * math.sin(t)))
    return pts


def slab(name, outline, d0, d1, plane='xz', m=None, bevel=0.0, segs=4, bevel_angle=35):
    """Extrude a 2D outline. plane 'xz': outline (x, z), depth along Y; 'yz': (y, z) depth X; 'xy': (x, y) depth Z."""
    bm = bmesh.new()

    def P(p, d):
        a, b = p
        if plane == 'xz':
            return (a, d, b)
        if plane == 'yz':
            return (d, a, b)
        return (a, b, d)
    lo = [bm.verts.new(P(p, d0)) for p in outline]
    hi = [bm.verts.new(P(p, d1)) for p in outline]
    n = len(outline)
    for k in range(n):
        bm.faces.new((lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]))
    bm.faces.new(list(reversed(lo))); bm.faces.new(hi)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = link_mesh(name, bm, m)
    if bevel:
        bevel_mod(o, bevel, segs, bevel_angle)
    smooth(o, 30)
    return o


def gear(name, n, r_root, r_tip, r_bore, h0, h1, center=(0, 0, 0), axis='z', m=None, internal=False):
    """Spur gear (or internal ring gear) extruded along axis. Trapezoid teeth."""
    a, u, v = frame(AX[axis] if isinstance(axis, str) else axis)
    c = Vector(center); bm = bmesh.new()
    prof = []
    for k in range(n):
        t0 = TAU * k / n; dt = TAU / n
        for (f, r) in ((0.0, r_root), (0.18, r_tip), (0.5, r_tip), (0.68, r_root)):
            prof.append((t0 + f * dt, r))
    outer_r = r_bore if internal else None

    def ring(h, use_prof):
        if use_prof:
            return [bm.verts.new(c + a * h + (u * math.cos(t) + v * math.sin(t)) * r) for (t, r) in prof]
        return [bm.verts.new(c + a * h + (u * math.cos(t) + v * math.sin(t)) * r_bore) for (t, _) in prof]
    A0, A1 = ring(h0, True), ring(h1, True)
    B0, B1 = ring(h0, False), ring(h1, False)
    N = len(prof)
    for k in range(N):
        k1 = (k + 1) % N
        bm.faces.new((A0[k], A0[k1], A1[k1], A1[k]))
        bm.faces.new((B0[k1], B0[k], B1[k], B1[k1]))
        bm.faces.new((A0[k1], A0[k], B0[k], B0[k1]))
        bm.faces.new((A1[k], A1[k1], B1[k1], B1[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = link_mesh(name, bm, m)
    smooth(o, 25)
    return o


# ------------------------------------------------------------------ modifiers
def bevel_mod(o, w, segs=3, angle=35):
    b = o.modifiers.new('bv', 'BEVEL'); b.width = w; b.segments = segs
    b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle); b.harden_normals = False
    apply_mods(o)


def apply_mods(o):
    activate(o)
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


def weld(o, d=1e-5):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=d)
    bm.to_mesh(o.data); bm.free()


def cut(o, cutters, delete=True):
    """Boolean difference (exact). cutters: object or list (joined first)."""
    if not isinstance(cutters, (list, tuple)):
        cutters = [cutters]
    cutters = [c for c in cutters if c]
    if not cutters:
        return o
    cu = join(cutters, o.name + '_cut') if len(cutters) > 1 else cutters[0]
    b = o.modifiers.new('bool', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.solver = 'EXACT'; b.object = cu
    apply_mods(o)
    if delete:
        bpy.data.objects.remove(cu, do_unlink=True)
    return o


def unite(o, others):
    for x in others:
        b = o.modifiers.new('u', 'BOOLEAN'); b.operation = 'UNION'; b.solver = 'EXACT'; b.object = x
        apply_mods(o)
        bpy.data.objects.remove(x, do_unlink=True)
    return o


def smooth(o, deg=35):
    for p in o.data.polygons:
        p.use_smooth = True
    activate(o)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(deg))
    except Exception:
        pass
    return o


def weighted(o):
    """Weighted normals: flat faces stay flat next to bevels (the 'machined' look)."""
    activate(o)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    except Exception:
        pass
    w = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 50; w.mode = 'FACE_AREA'
    apply_mods(o)
    return o


def join(objs, name):
    objs = [o for o in objs if o]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.object; o.name = name; o.data.name = name
    return o


def set_origin(o, loc):
    loc = Vector(loc)
    o.data.transform(Matrix.Translation(-(loc - o.location)))
    o.location = loc
    return o


def empty(name, loc, parent=None, size=0.05):
    e = bpy.data.objects.new(name, None); e.empty_display_size = size; e.location = loc
    col().objects.link(e)
    if parent:
        parent_keep(e, parent)
    return e


def parent_keep(o, p):
    bpy.context.view_layer.update()
    mw = o.matrix_world.copy()
    o.parent = p; o.matrix_parent_inverse.identity(); o.matrix_world = mw
    return o


def meta(o, **kw):
    """Web metadata (glTF extras). Vectors must already be in three.js space."""
    o['ax'] = json.dumps(kw)
    return o


# ------------------------------------------------------------------ hardware
_BOLT = {}


def socket_bolt(name, loc, axis, r=0.005, h=0.005, m_head=None, m_hex=None):
    """Socket head cap screw head (visible part): chamfered head + dark hex recess."""
    a = Vector(AX[axis] if isinstance(axis, str) else axis).normalized()
    head = cyl(name, r, 0, h, loc, a, 20, m_head, chamfer=r * 0.18)
    hx = cyl(name + '_hex', r * 0.48, h - 0.0002, h + 0.00005, loc, a, 6, m_hex)
    return join([head, hx], name)


def hex_bolt(name, loc, axis, r=0.012, h=0.01, washer=0.0, m=None, m_w=None):
    a = Vector(AX[axis] if isinstance(axis, str) else axis).normalized()
    parts = []
    if washer:
        parts.append(tube(name + '_w', r * 0.55, washer, 0, 0.003, loc, a, 32, m_w or m))
        loc = Vector(loc) + a * 0.003
    parts.append(cyl(name + '_h', r, 0, h, loc, a, 6, m, chamfer=r * 0.12))
    parts.append(cyl(name + '_t', r * 0.5, h, h + r * 0.55, loc, a, 16, m, chamfer=r * 0.1))
    return join(parts, name)


def bolt_circle(prefix, n, R, center, axis, kind='socket', phase=0.0, **kw):
    a, u, v = frame(AX[axis] if isinstance(axis, str) else axis)
    out = []
    for k in range(n):
        t = phase + TAU * k / n
        p = Vector(center) + (u * math.cos(t) + v * math.sin(t)) * R
        if kind == 'socket':
            out.append(socket_bolt(f'{prefix}{k}', p, a, **kw))
        else:
            out.append(hex_bolt(f'{prefix}{k}', p, a, **kw))
    return out


def counterbores(prefix, n, R, center, axis, r=0.0062, depth=0.006, phase=0.0):
    """Cutters for recessed bolt pockets on a face whose normal is `axis` (pocket goes against the axis)."""
    a, u, v = frame(AX[axis] if isinstance(axis, str) else axis)
    out = []
    for k in range(n):
        t = phase + TAU * k / n
        p = Vector(center) + (u * math.cos(t) + v * math.sin(t)) * R
        out.append(cyl(f'{prefix}{k}', r, -depth, 0.01, p, a, 20))
    return out


def export_glb(path, objs=None):
    if objs is not None:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_extras=True, export_apply=True,
                              export_yup=True, use_selection=objs is not None, export_cameras=False,
                              export_lights=False, export_texcoords=False, export_normals=True,
                              export_attributes=False)


def studio_render(path, cam_loc, target, lens=50, res=(1600, 1000), samples=64, dark=False):
    """Quick Eevee preview: big softboxes + warm white world (for checking geometry, not for the site)."""
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.eevee.taa_render_samples = samples
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*srgb('#1a1c1e' if dark else '#e9e9e5'), 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col().objects.link(cam)
    cam.location = cam_loc; cam.data.lens = lens
    d = Vector(target) - Vector(cam_loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    for (loc, size, e) in (((2.5, -2.5, 3.0), 3.0, 900), ((-3, -1, 2.0), 3.0, 250), ((-1, 3, 3), 2.5, 400)):
        L = bpy.data.objects.new('L', bpy.data.lights.new('L', 'AREA')); col().objects.link(L)
        L.data.size = size; L.data.energy = e; L.location = loc
        dd = Vector((0, 0, 0.8)) - Vector(loc); L.rotation_euler = dd.to_track_quat('-Z', 'Y').to_euler()
    if not any(o.name == 'preview_floor' for o in bpy.data.objects):
        bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0)); fl = bpy.context.object; fl.name = 'preview_floor'
        setmat(fl, mat('preview_floor', '#2a2c2e' if dark else '#e4e4e0', 0, 0.6))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
