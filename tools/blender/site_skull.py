"""Site skull model pipeline (headless Blender 5.2).

Run on the pristine work copy; it is never saved over:

  blender -b /home/adom/Documents/skull-work/site-skull.blend \
      --python tools/blender/site_skull.py -- \
      --stage final --out assets/models/skull.glb \
      [--save /home/adom/Documents/skull-work/site-skull-built.blend] \
      [--renders /some/dir]

Stages:
  t2     clean, fangs at the measured canine size (no stretch), jaw rig, export
  final  t2 plus the stretched double vampire fangs. The brow stays neutral: the angry furrow is
         applied at runtime (see furrow_brow)

Blender axes: Z up, face toward -Y, +X is the subject's left. Units: metres.
The GLB is exported Y up, so three.js gets (x, y, z) = (X, Z, -Y).

Teeth note: Teeth_Upper / Teeth_Lower are fused arch shells (no separate crowns),
so the canines cannot be split off. Instead each fang is a new procedural mesh
(curved, tapered, needle tip) standing on the arch; it is wider than the low,
blobby canine bump of the shell, which it covers, so no duplicate tooth shows
(press_canine() exists to flatten that bump but is off: PRESS = False, it left
shards). Each pair is pushed labially just enough to clear the other jaw at the
rest pose (Mandible.rotation.x = JAW_REST), checked with BVH overlap tests.
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

WORK = '/home/adom/Documents/skull-work/site-skull.blend'
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BASELINE = os.path.join(REPO, 'tools', 'blender', 'model-baseline.json')
KEEP = ('Skull', 'Mandible', 'Teeth_Upper', 'Teeth_Lower')
JAW_REST = 0.24   # matches SKULL_TUNING.jawRest in assets/js/skull.js
MM = 0.001

# Canine sites on the arch: angle (deg) from straight ahead, measured around the
# arch centre (x=0, y=cy). Found from the tip profile of each arch shell
# (the arch corner where the front segment turns into the side segment).
UPPER_ARCH_CY, UPPER_CANINE_DEG = -62 * MM, 27.0
LOWER_ARCH_CY, LOWER_CANINE_DEG = -60 * MM, 18.0

# Look parameters for the final stage (see make_fangs / furrow_brow).
FINAL = dict(
    upper_ratio=3.3,      # upper fang length / measured canine length
    lower_ratio=0.68,     # lower fang length / upper fang length
    brow_drop=9.0 * MM,   # inner brow down
    brow_fwd=5.0 * MM,    # inner brow forward
    upper_deg=UPPER_CANINE_DEG,   # fang sites on the arch (deg from straight ahead):
    lower_deg=LOWER_CANINE_DEG,   # on the measured canines, which carve() then hides
    upper_w=(10.0 * MM, 7.6 * MM),   # fang base width, depth
    lower_w=(7.6 * MM, 6.0 * MM),
    upper_bend=30.0,      # deg the tip turns back into the mouth
    lower_bend=32.0,
)


def log(*a):
    print('[site_skull]', *a, flush=True)


def obj(n):
    return bpy.data.objects[n]


def verts_np(o, world=False):
    a = np.zeros(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', a)
    v = a.reshape(-1, 3)
    if world:
        m = np.array(o.matrix_world)
        v = v @ m[:3, :3].T + m[:3, 3]
    return v


def set_verts_np(o, v):
    o.data.vertices.foreach_set('co', v.reshape(-1))
    o.data.update()


def world_bvh(objs):
    vs, ps, off = [], [], 0
    for o in objs:
        mw = o.matrix_world
        vs += [mw @ v.co for v in o.data.vertices]
        ps += [[i + off for i in p.vertices] for p in o.data.polygons]
        off += len(o.data.vertices)
    return BVHTree.FromPolygons(vs, ps)


def nonmanifold(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    n = sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()
    return n


# ---------------------------------------------------------------- prepare

def prepare():
    assert bpy.data.filepath == WORK, bpy.data.filepath
    for o in list(bpy.data.objects):
        if o.name not in KEEP:
            bpy.data.objects.remove(o, do_unlink=True)
    for n in KEEP:
        o = obj(n)
        if o.data.shape_keys:
            for k in o.data.shape_keys.key_blocks:
                k.value = 0.0
            o.shape_key_clear()
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        # triangulate now so Blender measures exactly the triangles the GLB will have
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(o.data); bm.free()
        o.data.validate()          # drops one duplicate face the scan has in Skull
        for p in o.data.polygons:
            p.use_smooth = True
    log('prepared', [(n, len(obj(n).data.vertices)) for n in KEEP])


# ---------------------------------------------------------------- measuring

def arch_dir(deg, side):
    """Unit horizontal direction from the arch centre toward the labial side."""
    a = math.radians(deg) * side
    return Vector((math.sin(a), -math.cos(a), 0.0))


def canine_site(teeth, bone, cy, deg, side, upper):
    """Ray-cast the arch along the radial line at the canine angle.

    For each height z, a ray from outside the arch toward its centre records
    which mesh it meets first. Visible canine crown = the z span where the
    teeth shell is met first; its end next to the bone is the gumline.
    Returns dict(gum_z, tip_z, length, labial (Vector at mid crown), out_dir).
    """
    out = arch_dir(deg, side)
    bt, bb = world_bvh([teeth]), world_bvh([bone])
    centre = Vector((0, cy, 0))
    rows = []
    for i in range(0, 161):
        z = (-25 - i * 0.25) * MM
        o = centre + out * 0.2 + Vector((0, 0, z))
        ht = bt.ray_cast(o, -out); hb = bb.ray_cast(o, -out)
        dt = ht[3] if ht[0] else 1e9; db = hb[3] if hb[0] else 1e9
        if ht[0] and dt <= db + 0.05 * MM:
            rows.append((z, ht[0]))
    zs = [r[0] for r in rows]
    if upper:
        gum, tip = max(zs), min(zs)
    else:
        gum, tip = min(zs), max(zs)
    mid = (gum + tip) / 2
    lab = min(rows, key=lambda r: abs(r[0] - mid))[1]
    return dict(gum_z=gum, tip_z=tip, length=abs(gum - tip), labial=lab, out_dir=out)


def brow_points(skull):
    """Supraorbital margin at x = -35, -12, +12, +35 mm, from front ray casts.

    Rays along +Y (backward) at fixed x, z from 65 mm down to 15 mm in 0.25 mm
    steps. Find the most forward hit in that window, walk down from it, and stop
    at the first hit 4 mm or more behind it: the sample just above is the margin
    (the bottom edge of the brow ridge in profile).
    Returned in three.js axes, mm: y = Blender Z, z = -Blender Y.
    Mirrored exactly in tools/check/glb-contract.mjs.
    """
    bvh = world_bvh([skull])
    res = {}
    for key, x in (('R_lat', -35), ('R_in', -12), ('L_in', 12), ('L_lat', 35)):
        hits = []
        for i in range(0, 201):
            z = 65 - i * 0.25
            h = bvh.ray_cast(Vector((x * MM, -1.0, z * MM)), Vector((0, 1, 0)))
            if h[0]:
                hits.append((z, -h[0].y * 1000))   # (three y, three z) in mm
        fi = max(range(len(hits)), key=lambda i: hits[i][1])
        j = fi
        while j + 1 < len(hits) and hits[j + 1][1] > hits[fi][1] - 4.0:
            j += 1
        y, zf = hits[j]
        res[key] = {'y': round(y, 2), 'z': round(zf, 2)}
    return res


# ---------------------------------------------------------------- brow

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * t * (t * (6 * t - 15) + 10)    # smootherstep (C2)


def furrow_brow(drop, fwd, bake=False):
    """Pull the inner ends of the brow ridges down and forward into an angry V.

    The site does this at runtime (BROW in assets/js/skull-shaders.js, same weights), so the
    GLB ships with a neutral brow. By default this only measures: it applies the furrow, records
    the brow points before and after, and puts the vertices back. bake=True keeps it.

    Weight = across(x) * height(z) * depth(y), all C2-smooth, symmetric in x.
    across: 1 for 9 <= |x| <= 15 mm, eases to 0 at |x| = 31 mm (lateral ends stay)
            and to 0.4 at the midline (the glabella dips less than the inner
            brows, so the nasal bones are not crushed into a beak).
    height: centred on the measured inner margin height; full from 4 mm below to
            10 mm above it, easing to 0 at 26 mm below (16 mm on the midline, to
            spare the nasal bones) / 38 mm above. Wide falloffs
            keep the displacement gradient well under 1 so nothing folds or creases.
    depth:  only the front shell (within 12 mm behind the brow front), easing to 0
            at 40 mm, so the deep orbit roof and the cranium stay put.
    """
    sk = obj('Skull')
    nm0 = nonmanifold(sk)
    before = brow_points(sk)
    zin = np.mean([before['R_in']['y'], before['L_in']['y']]) * MM
    yfront = -np.mean([before['R_in']['z'], before['L_in']['z']]) * MM
    v = verts_np(sk)
    neutral = v.copy()
    ax = np.abs(v[:, 0])
    mid = smoothstep(0.0, 10 * MM, ax)                 # 0 on the midline, 1 from 10 mm out
    wx = (1 - smoothstep(15 * MM, 31 * MM, ax)) * (0.4 + 0.6 * mid)
    dz = v[:, 2] - zin
    low = -(16 + 10 * mid) * MM                         # nasal bones: shorter reach below
    t = np.clip((dz - low) / (-4 * MM - low), 0.0, 1.0)
    wz = np.where(dz < 0, t * t * t * (t * (6 * t - 15) + 10), 1 - smoothstep(10 * MM, 38 * MM, dz))
    wy = 1 - smoothstep(yfront + 12 * MM, yfront + 40 * MM, v[:, 1])
    w = wx * wz * wy
    v[:, 2] -= drop * w
    v[:, 1] -= fwd * w
    set_verts_np(sk, v)
    after = brow_points(sk)
    nm1 = nonmanifold(sk)
    assert nm0 == nm1, (nm0, nm1)
    log('brow before', before); log('brow after', after); log('nonmanifold', nm0, nm1)
    log('brow weight constants (mm): inner margin', round(zin * 1000, 4), 'front', round(-yfront * 1000, 4))
    if not bake:
        set_verts_np(sk, neutral)
    # innerY, frontZ: three.js axes, repeated as BROW_Y / BROW_Z in assets/js/skull-shaders.js
    return {'before': before, 'after': after, 'innerY': round(float(zin) * 1000, 4), 'frontZ': round(float(-yfront) * 1000, 4)}


# ---------------------------------------------------------------- fangs

PRESS = False
DEBUG = os.environ.get('SKULL_DEBUG') == '1'
ROOT = 2.5 * MM   # fang root hidden inside the bone, beyond the gumline origin


FLARE, FLARE_U = 0.22, 0.14   # gum collar: base widened by FLARE, easing out by u = FLARE_U
RINGS = {}   # fang name -> [(local ring centre, inner half-size)] for carve()


def fang_mesh(name, length, width, depth, down, lingual, bend, tilt, root=ROOT,
              nseg=20, nring=30, sink=0.0, sink_len=4.0 * MM, bend_dir=(0, 1, 0)):
    """Curved, tapered fang in local space, origin at the gumline.

    down: +1 grows toward -Z (upper), -1 toward +Z (lower).
    lingual: unit horizontal vector pointing into the mouth.
    bend: tip turning angle toward bend_dir (rad, default straight back, +Y), growing
          with (s/L)^2. Straight back, not radial, so the tip does not drift toward
          the midline where the lower arch sits further forward.
    tilt: whole fang leans so the tip moves labially (rad).
    Profile: (1-u)^1.12 * (1 + 0.6 u (1-u)) -> slightly convex sides, needle tip,
    times a gum collar that flares the base out (FLARE) so the fang meets the gum
    at a shallow angle, like a root, instead of standing on it as a cylinder.
    sink: the gum end leans lingually by this much, easing out over sink_len, so
    a fang that stands proud of the arch still grows out of the bone (no ledge).
    """
    axis = Vector((0, 0, -down))
    lin = Vector(lingual).normalized()
    tan = axis.cross(lin).normalized()
    bdir = Vector(bend_dir).normalized()
    # centreline by integrating the heading
    steps = 400
    pts, heads = [Vector((0, 0, 0))], [axis.copy()]
    ds = length / steps
    for k in range(steps):
        u = (k + 0.5) / steps
        phi = bend * u * u - tilt
        h = (axis * math.cos(phi) + bdir * math.sin(bend * u * u) - lin * math.sin(tilt)).normalized()
        pts.append(pts[-1] + h * ds); heads.append(h)

    def at(u):
        i = min(int(u * steps), steps)
        s_ = u * length
        k = max(0.0, 1.0 - s_ / sink_len) ** 2 if sink else 0.0
        return pts[i] + lin * (sink * k), heads[i]

    prof = lambda u: (1 - u) ** 1.12 * (1 + 0.6 * u * (1 - u)) * (1 + FLARE * max(0.0, 1 - u / FLARE_U) ** 2)
    us = [1 - (1 - k / nring) ** 1.35 for k in range(nring)]
    us = sorted(set(us + [0.03, 0.07]))   # extra rings to shape the collar
    rings = []
    # root ring (inside gum, wider still so the collar keeps flaring into the bone) then crown rings
    p0, h0 = at(0.0)
    rings.append((p0 - axis * root + lin * (sink * 0.15 + 0.8 * MM), h0, 1.06))
    for u in us:
        p, h = at(u)
        rings.append((p, h, prof(u)))
    verts, faces = [], []
    for p, h, s in rings:
        b = h.cross(tan).normalized()     # roughly lingual-labial in the ring plane
        t = tan
        for j in range(nseg):
            a = 2 * math.pi * j / nseg
            # labial side a bit fuller than lingual (flatter back face)
            ca, sa = math.cos(a), math.sin(a)
            dd = depth / 2 * (1.0 if sa > 0 else 0.8)   # b points labially
            verts.append(p + t * (width / 2 * s * ca) + b * (dd * s * sa))
    tip_p, _ = at(1.0)
    RINGS[name] = [(p.copy(), min(width / 2, depth / 2 * 0.8) * s) for p, h, s in rings[1:]] + [(tip_p.copy(), 0.0)]
    verts.append(rings[0][0])            # root cap centre
    verts.append(tip_p)                  # apex
    ci, ti = len(verts) - 2, len(verts) - 1
    nr = len(rings)
    for r in range(nr - 1):
        for j in range(nseg):
            a, b = r * nseg + j, r * nseg + (j + 1) % nseg
            faces.append((a, b, b + nseg, a + nseg))
    for j in range(nseg):
        faces.append((ci, (j + 1) % nseg, j))
        a, b = (nr - 1) * nseg + j, (nr - 1) * nseg + (j + 1) % nseg
        faces.append((a, b, ti))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate(); me.update()
    # consistent outward normals
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = True
    # vertex colour like the baked AO on the teeth: darker at the gum
    ca = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        u = min(1.0, abs(v.co.z) / max(length, 1e-6))
        g = 0.55 + 0.37 * min(1.0, u * 2.5)
        ca.data[i].color = (g, g * 0.99, g * 0.955, 1.0)
    me.color_attributes.active_color = ca
    return me


def carve(teeth, fang, gum_z, upper, reach=2.6 * MM, keep=0.72, ramp=(-0.3 * MM, 1.5 * MM)):
    """Hide the shell's own canine inside the fang that replaces it.

    The arch shell is one fused mesh, so the canine cannot be cut out. Instead the
    shell around the fang is squeezed horizontally toward the fang's centreline:
    within the fang's base half-size R the distance d maps to keep * r(z) (inside
    the fang at that height), and over the next `reach` it eases back to d.
    The map is radial and monotone, so the surface cannot fold (pressing the bump
    straight up into the gum did, and left shards). Below the gumline nothing moves;
    the weight ramps in over the first 1.5 mm of crown.
    """
    rings = [(fang.matrix_world @ p, r) for p, r in RINGS[fang.name]]
    sgn = -1 if upper else 1                      # crown direction along z
    R = max(r for _, r in rings[:3])
    base = rings[0][0]
    v = verts_np(teeth)
    ts = np.array([(p.z - gum_z) * sgn for p, _ in rings])
    moved = 0
    for i in range(len(v)):
        x, y, z = v[i]
        if math.hypot(x - base.x, y - base.y) > R + reach + 6 * MM:
            continue
        t = (z - gum_z) * sgn
        w = smoothstep(ramp[0], ramp[1], t)
        if w <= 0:
            continue
        k = int(np.clip(np.searchsorted(ts, t), 1, len(ts) - 1))
        f = float(np.clip((t - ts[k - 1]) / max(ts[k] - ts[k - 1], 1e-9), 0, 1))
        c = rings[k - 1][0].lerp(rings[k][0], f)
        r = rings[k - 1][1] * (1 - f) + rings[k][1] * f
        if t < ts[0]:
            c, r = rings[0][0], rings[0][1]
        dx, dy = x - c.x, y - c.y
        d = math.hypot(dx, dy)
        if d >= R + reach or d < 1e-9:
            continue
        rin = keep * r
        d2 = d * rin / R if d <= R else rin + (d - R) * (R + reach - rin) / reach
        d2 = d + (d2 - d) * w
        v[i, 0], v[i, 1] = c.x + dx * d2 / d, c.y + dy * d2 / d
        moved += 1
    set_verts_np(teeth, v)
    return moved


def eminence(bone, fang, gum_z, upper, out, cy, height, inset=0.0):
    """Raise a root ridge (canine eminence) in the bone above/below a fang.

    The fang is wider and stands further out than the scan's canine, so its gum
    end would stand proud of the bone as a ledge. Like a real canine root, the
    bone is swollen out to meet the fang's collar (`inset` behind it) at the
    gumline, fading out over `height` into the bone and to the sides.
    Only labial-facing bone vertices move, straight out along the arch radial.
    """
    me = fang.data
    mw = fang.matrix_world
    near = [mw @ v.co for v in me.vertices if abs(v.co.z) <= 0.8 * MM]
    rad = lambda p: (p - Vector((0, cy, p.z))).dot(out)
    collar_r = max(rad(p) for p in near)
    side = out.cross(Vector((0, 0, 1))).normalized()
    c = mw.translation
    half = max(abs((p - c).dot(side)) for p in near)
    sgn = 1 if upper else -1                       # into the bone along z
    v = verts_np(bone)
    nrm = np.zeros(len(v) * 3); bone.data.vertices.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3)
    o3 = np.array(out[:])
    t = (v[:, 2] - gum_z) * sgn
    q = np.abs((v - np.array(c[:])) @ np.array(side[:]))
    r = (v - np.array([0, cy, 0])) @ o3
    sel = (t > -1.5 * MM) & (t < height) & (q < half + 3 * MM) & (nrm @ o3 > -0.2) & (r > collar_r - 6 * MM)
    idx = np.nonzero(sel)[0]
    a = np.array([smoothstep(-1.5 * MM, 0.3 * MM, x) * (1 - smoothstep(1.2 * MM, height, x)) for x in t[idx]])
    a *= np.array([1 - smoothstep(0.45 * half, half + 3 * MM, x) for x in q[idx]])
    # fade (not cut) by facing and by depth, so no vertex jumps away from a neighbour
    a *= np.array([smoothstep(-0.2, 0.5, x) for x in nrm[idx] @ o3])
    a *= np.array([1 - smoothstep(2.5 * MM, 5.5 * MM, x) for x in collar_r - r[idx]])
    push = np.maximum(0.0, collar_r - inset - r[idx]) * a
    v[idx] += push[:, None] * o3[None, :]
    moved = int((push > 1e-5).sum())
    # then wrap the bone round the collar on every side (the sides and back of a
    # fang wider than the scan's canine would otherwise show its root): bone that
    # faces away from the fang axis and sits inside the collar's outline is pushed
    # out to it, fading over the first `wrap` into the bone
    wrap = 4.0 * MM
    N = np.array([[p.x - c.x, p.y - c.y] for p in near])
    rel = v[:, :2] - np.array([c.x, c.y])
    d = np.hypot(rel[:, 0], rel[:, 1])
    t = (v[:, 2] - gum_z) * sgn
    sel = (t > -1.5 * MM) & (t < wrap) & (d < np.abs(N).max() * 1.5 + 3 * MM) & (d > 1e-6)
    for i in np.nonzero(sel)[0]:
        u = rel[i] / d[i]
        gap = float((N @ u).max()) - d[i]
        if gap <= 0:
            continue
        w = smoothstep(-1.5 * MM, 0.3 * MM, t[i]) * (1 - smoothstep(0.8 * MM, wrap, t[i]))
        w *= smoothstep(-0.2, 0.5, float(nrm[i, :2] @ u)) * (1 - smoothstep(2.0 * MM, 4.0 * MM, gap))
        v[i, :2] += u * gap * w
        moved += w > 1e-3
    set_verts_np(bone, v)
    return moved


def press_canine(teeth, centre, radius, gum_z, upper):
    """Press the original canine bump of the fused arch shell up into the gum."""
    v = verts_np(teeth)
    d = np.hypot(v[:, 0] - centre.x, v[:, 1] - centre.y)
    w = 1 - smoothstep(radius, radius + 2.0 * MM, d)
    tgt = gum_z + (0.6 * MM if upper else -0.6 * MM)
    beyond = (v[:, 2] < tgt) if upper else (v[:, 2] > tgt)
    w = np.where(beyond, w * 0.85, 0.0)
    v[:, 2] = v[:, 2] + (tgt - v[:, 2]) * w
    set_verts_np(teeth, v)


def make_fangs(stage, base):
    """Build Fang_UL/UR/LL/LR as separate objects with origin at the gumline."""
    ups, lows = {}, {}
    for side, tag in ((1, 'L'), (-1, 'R')):
        ups[tag] = canine_site(obj('Teeth_Upper'), obj('Skull'), UPPER_ARCH_CY, UPPER_CANINE_DEG, side, True)
        lows[tag] = canine_site(obj('Teeth_Lower'), obj('Mandible'), LOWER_ARCH_CY, LOWER_CANINE_DEG, side, False)
    can_u = float(np.mean([ups[t]['length'] for t in 'LR'])) * 1000
    can_l = float(np.mean([lows[t]['length'] for t in 'LR'])) * 1000
    base['canineLenUpper'] = round(can_u, 2)
    base['canineLenLower'] = round(can_l, 2)
    log('canine crowns (mm) upper', can_u, 'lower', can_l,
        {t: (round(ups[t]['gum_z'] * 1000, 1), round(ups[t]['tip_z'] * 1000, 1)) for t in 'LR'},
        {t: (round(lows[t]['gum_z'] * 1000, 1), round(lows[t]['tip_z'] * 1000, 1)) for t in 'LR'})

    if stage == 't2':
        L_u, L_l = can_u * MM, can_l * MM
        spec_u = dict(width=7.0 * MM, depth=6.0 * MM, bend=0.0, tilt=0.0)
        spec_l = dict(width=5.5 * MM, depth=5.0 * MM, bend=0.0, tilt=0.0)
    else:
        L_u = FINAL['upper_ratio'] * can_u * MM
        L_l = FINAL['lower_ratio'] * L_u
        spec_u = dict(width=FINAL['upper_w'][0], depth=FINAL['upper_w'][1], bend=math.radians(FINAL['upper_bend']), tilt=0.0)
        spec_l = dict(width=FINAL['lower_w'][0], depth=FINAL['lower_w'][1], bend=math.radians(FINAL['lower_bend']), tilt=0.0)
        # place the fangs at the look sites (canine lengths above stay measured at the canines)
        for side, tag in ((1, 'L'), (-1, 'R')):
            ups[tag] = canine_site(obj('Teeth_Upper'), obj('Skull'), UPPER_ARCH_CY, FINAL['upper_deg'], side, True)
            lows[tag] = canine_site(obj('Teeth_Lower'), obj('Mandible'), LOWER_ARCH_CY, FINAL['lower_deg'], side, False)

    # The scan is a little asymmetric (left/right gumlines differ by up to 4 mm);
    # mirror one averaged site per arch so the fangs read as a matched pair.
    for sites in (ups, lows):
        gum = float(np.mean([sites[t]['gum_z'] for t in 'LR']))
        ax = float(np.mean([abs(sites[t]['labial'].x) for t in 'LR']))
        ay = float(np.mean([sites[t]['labial'].y for t in 'LR']))
        az = float(np.mean([sites[t]['labial'].z for t in 'LR']))
        for t, sx in (('L', 1), ('R', -1)):
            sites[t]['gum_z'] = gum
            sites[t]['labial'] = Vector((sx * ax, ay, az))

    piv = jaw_pivot()
    R = Matrix.Translation(piv) @ Matrix.Rotation(JAW_REST, 4, 'X') @ Matrix.Translation(-piv)
    fixed_lo = rest_bvh([obj('Mandible'), obj('Teeth_Lower')], R)
    fixed_up = rest_bvh([obj('Skull'), obj('Teeth_Upper')], Matrix.Identity(4))

    def build(upper, proud):
        site_spec = (ups, L_u, spec_u, obj('Teeth_Upper')) if upper else (lows, L_l, spec_l, obj('Teeth_Lower'))
        sites, L, spec, teeth = site_spec
        objs = []
        for tag in 'LR':
            site = sites[tag]
            name = 'Fang_%s%s' % ('U' if upper else 'L', tag)
            old = bpy.data.objects.get(name)
            if old:
                me_old = old.data
                bpy.data.objects.remove(old, do_unlink=True)
                bpy.data.meshes.remove(me_old)
            out = site['out_dir']
            # fang sits on the arch, labial face `proud` in front of the shell
            centre = site['labial'] - out * (spec['depth'] / 2 - proud)
            origin = Vector((centre.x, centre.y, site['gum_z']))
            # total length L (bbox) = crown below the gumline + ROOT hidden in the gum
            me = fang_mesh(name, L - ROOT, spec['width'], spec['depth'], 1 if upper else -1,
                           -out, spec['bend'], spec['tilt'], sink=0.5 * MM)
            o = bpy.data.objects.new(name, me)
            bpy.context.scene.collection.objects.link(o)
            o.location = origin
            o.data.materials.append(teeth.data.materials[0])
            objs.append(o)
        bpy.context.view_layer.update()
        return objs

    # push each pair labially (symmetric) until it clears the other jaw at rest
    chosen = {}
    for upper in (True, False):
        for proud in [x * MM for x in (0.6, 1.0, 1.4, 1.8, 2.2, 2.6, 3.0, 3.5, 4.0)]:
            objs = build(upper, proud)
            if upper:
                ov = [(o, rest_bvh([o], Matrix.Identity(4)).overlap(fixed_lo)) for o in objs]
                hits = sum(len(x) for _, x in ov)
                if hits and DEBUG:
                    for o, x in ov:
                        for i, j in x[:3]:
                            c = o.matrix_world @ o.data.polygons[i].center
                            log('  hit', o.name, 'proud', round(proud * 1000, 1), [round(t * 1000, 1) for t in c])
            else:
                hits = sum(len(rest_bvh([o], R).overlap(fixed_up)) for o in objs)
                ufs = rest_bvh([obj('Fang_UL'), obj('Fang_UR')], Matrix.Identity(4))
                hits += sum(len(rest_bvh([o], R).overlap(ufs)) for o in objs)
            if not hits:
                break
        chosen['upper' if upper else 'lower'] = round(proud * 1000, 2)
    log('fangs proud of the arch (mm)', chosen, 'lengths (mm)', round(L_u * 1000, 2), round(L_l * 1000, 2))
    base['fangProudMm'] = chosen
    for tag in 'LR':
        for upper, sites in ((True, ups), (False, lows)):
            o = obj('Fang_%s%s' % ('U' if upper else 'L', tag))
            n = eminence(obj('Skull' if upper else 'Mandible'), o, sites[tag]['gum_z'], upper,
                         sites[tag]['out_dir'], UPPER_ARCH_CY if upper else LOWER_ARCH_CY,
                         height=(10.0 if upper else 8.0) * MM)
            log('eminence under', o.name, n, 'bone vertices')
            # the bone mesh has its own tooth-shaped layer just behind the shell's
            # crowns, so it is squeezed into the fang too
            for part in (('Teeth_Upper', 'Skull') if upper else ('Teeth_Lower', 'Mandible')):
                n = carve(obj(part), o, sites[tag]['gum_z'], upper,
                          ramp=(-0.3 * MM, 1.5 * MM) if part.startswith('Teeth') else (0.8 * MM, 2.6 * MM))
                log('carved', o.name, part, n, 'vertices')
    if PRESS:
        for tag in 'LR':
            for upper, site, spec, teeth in ((True, ups[tag], spec_u, obj('Teeth_Upper')),
                                             (False, lows[tag], spec_l, obj('Teeth_Lower'))):
                o = obj('Fang_%s%s' % ('U' if upper else 'L', tag))
                press_canine(teeth, o.location, spec['width'] / 2 - 0.8 * MM, site['gum_z'], upper)


def rest_bvh(objs, M):
    vs, ps, off = [], [], 0
    for o in objs:
        mw = M @ o.matrix_world
        vs += [mw @ v.co for v in o.data.vertices]
        ps += [[i + off for i in p.vertices] for p in o.data.polygons]
        off += len(o.data.vertices)
    return BVHTree.FromPolygons(vs, ps)


def jaw_pivot():
    """Midpoint of the two condyle heads: centroid of the Mandible vertices in
    the top 8 mm on each side of x = 0."""
    md = obj('Mandible')
    v = verts_np(md, world=True)
    cs = []
    for s in (-1, 1):
        side = v[v[:, 0] * s > 0]
        top = side[side[:, 2] > side[:, 2].max() - 8 * MM]
        cs.append(top.mean(0))
    return Vector(((cs[0] + cs[1]) / 2).tolist())


# ---------------------------------------------------------------- rig

def rig():
    md = obj('Mandible')
    piv = jaw_pivot()
    md.data.transform(Matrix.Translation(-piv))
    md.location = piv
    head = bpy.data.objects.new('Head', None)
    bpy.context.scene.collection.objects.link(head)
    head.empty_display_size = 0.05

    def parent(child, par):
        mw = child.matrix_world.copy()
        child.parent = par
        child.matrix_parent_inverse = Matrix.Identity(4)
        child.matrix_world = mw

    bpy.context.view_layer.update()
    for n in ('Teeth_Lower', 'Fang_LL', 'Fang_LR'):
        parent(obj(n), md)
    for n in ('Skull', 'Teeth_Upper', 'Fang_UL', 'Fang_UR', 'Mandible'):
        parent(obj(n), head)
    bpy.context.view_layer.update()
    log('jaw pivot (mm)', [round(c * 1000, 2) for c in piv])
    return piv


def overlap_report(jaw=JAW_REST):
    md = obj('Mandible')
    md.rotation_euler.x = jaw
    bpy.context.view_layer.update()
    T = {n: world_bvh([obj(n)]) for n in ('Skull', 'Mandible', 'Teeth_Upper', 'Teeth_Lower',
                                            'Fang_UL', 'Fang_UR', 'Fang_LL', 'Fang_LR')}
    pairs = [(f, o) for f in ('Fang_UL', 'Fang_UR') for o in ('Mandible', 'Teeth_Lower', 'Fang_LL', 'Fang_LR')]
    pairs += [(f, o) for f in ('Fang_LL', 'Fang_LR') for o in ('Skull', 'Teeth_Upper')]
    bad = {'%s/%s' % (a, b): len(T[a].overlap(T[b])) for a, b in pairs}
    bad = {k: v for k, v in bad.items() if v}
    md.rotation_euler.x = 0.0
    bpy.context.view_layer.update()
    return bad


# ---------------------------------------------------------------- export

def export(path):
    bpy.ops.object.select_all(action='DESELECT')
    for n in ('Head', 'Skull', 'Teeth_Upper', 'Mandible', 'Teeth_Lower',
              'Fang_UL', 'Fang_UR', 'Fang_LL', 'Fang_LR'):
        obj(n).select_set(True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    extra = {}
    if 'export_meshopt_compression_enable' in props:
        extra['export_meshopt_compression_enable'] = True
    if 'export_vertex_color' in props:
        extra['export_vertex_color'] = 'ACTIVE'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_morph=False, export_apply=False, export_yup=True,
                              export_image_format='NONE', export_cameras=False,
                              export_lights=False, **extra)
    log('exported', path, round(os.path.getsize(path) / 1024), 'KB', 'meshopt' in str(extra))
    if 'export_meshopt_compression_enable' not in props:
        raise SystemExit('meshopt export not available: compress with gltf-transform')


def tri_count():
    n = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n


# ---------------------------------------------------------------- renders

def render_views(outdir, prefix, jaw=JAW_REST, res=900):
    import mathutils
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'SINGLE'; sh.single_color = (0.82, 0.82, 0.8)
    sh.show_cavity = True; sh.cavity_type = 'BOTH'
    sc.render.resolution_x = res; sc.render.resolution_y = int(res * 1.15)
    sc.render.image_settings.file_format = 'PNG'
    obj('Mandible').rotation_euler.x = jaw
    bpy.context.view_layer.update()
    cd = bpy.data.cameras.new('_cam'); cam = bpy.data.objects.new('_cam', cd)
    sc.collection.objects.link(cam); sc.camera = cam
    cd.type = 'ORTHO'; cd.ortho_scale = 0.26; cd.clip_start = 0.01; cd.clip_end = 5
    tgt = Vector((0, -0.02, -0.005))
    files = []
    # name: (view direction from the target, target, ortho scale)
    views = {'front': ((0, -1, 0.04), tgt, 0.26),
             'threequarter': (((math.sin(0.55), -math.cos(0.55), 0.06)), tgt, 0.26),
             'profile': ((1, -0.02, 0.03), tgt, 0.26),
             'mouth': ((0.3, -1, 0.05), (0, -0.09, -0.05), 0.11),
             'brow': ((0.15, -1, 0.1), (0, -0.09, 0.03), 0.12),
             'browside': ((1, 0, 0), (0, -0.09, 0.03), 0.08)}
    for name, (d, t, scale) in views.items():
        dv = Vector(d).normalized()
        cam.location = Vector(t) + dv * 1.0
        cam.rotation_euler = (-dv).to_track_quat('-Z', 'Y').to_euler()
        cd.ortho_scale = scale
        f = os.path.join(outdir, '%s-%s.png' % (prefix, name))
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        files.append(f)
    bpy.data.objects.remove(cam, do_unlink=True)
    obj('Mandible').rotation_euler.x = 0.0
    bpy.context.view_layer.update()
    return files


# ---------------------------------------------------------------- main

def build(stage, out, save=None, renders=None):
    assert bpy.data.filepath == WORK, 'open the work copy first: %s' % bpy.data.filepath
    base = {'canineLenUpper': None, 'canineLenLower': None, 'brow': None,
            'method': {
                'canineLen': 'visible crown height (mm) at the canine site of each arch shell: '
                             'rays toward the arch centre along the radial line at %.0f deg (upper) / '
                             '%.0f deg (lower) from straight ahead, every 0.25 mm in height; the span '
                             'where the teeth shell is hit before the bone; mean of left and right.'
                             % (UPPER_CANINE_DEG, LOWER_CANINE_DEG),
                'fangLen': 'local bbox extent along three.js Y (includes the 2.5 mm root inside the bone)',
                'brow': 'see brow_points() in site_skull.py and browPoints() in glb-contract.mjs',
            }}
    prepare()
    if stage == 'final':
        base['brow'] = furrow_brow(FINAL['brow_drop'], FINAL['brow_fwd'])
        base['look'] = {k: (round(v * 1000, 2) if k.startswith('brow') else ([round(x * 1000, 2) for x in v] if isinstance(v, tuple) else v)) for k, v in FINAL.items()}
    make_fangs(stage, base)
    rig()
    bad = overlap_report()
    log('overlaps at jaw rest', bad or 'none')
    base['overlapsAtRest'] = bad
    log('triangles', tri_count())
    with open(BASELINE, 'w') as f:
        json.dump(base, f, indent=2)
    if renders:
        os.makedirs(renders, exist_ok=True)
        log('renders', render_views(renders, stage))
    export(out)
    if save:
        assert os.path.abspath(save) != WORK
        bpy.ops.wm.save_as_mainfile(filepath=save, copy=True)
        log('saved copy', save)
    if bad:
        raise SystemExit('fang overlap at jaw rest: %s' % bad)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--stage', default='final', choices=('t2', 'final'))
    ap.add_argument('--out', default=os.path.join(REPO, 'assets', 'models', 'skull.glb'))
    ap.add_argument('--save')
    ap.add_argument('--renders')
    a = ap.parse_args(argv)
    build(a.stage, os.path.abspath(a.out), a.save, a.renders)
