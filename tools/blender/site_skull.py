"""Site skull model pipeline (headless Blender 5.2).

Run on the pristine work copy; it is never saved over:

  blender -b /home/adom/Documents/skull-work/site-skull.blend \
      --python tools/blender/site_skull.py -- \
      --stage final --out assets/models/skull.glb \
      [--save /home/adom/Documents/skull-work/site-skull-built.blend] \
      [--renders /some/dir]

Stages:
  t2     clean, fangs at the measured canine size (no stretch), jaw rig, export
  final  t2 plus the angry brow furrow and the stretched double vampire fangs

Blender axes: Z up, face toward -Y, +X is the subject's left. Units: metres.
The GLB is exported Y up, so three.js gets (x, y, z) = (X, Z, -Y).

Teeth note: Teeth_Upper / Teeth_Lower are fused arch shells (no separate crowns),
so the canines cannot be split off. Instead each fang is a new procedural mesh
placed at the canine position of the arch, and the canine bump of the original
shell under it is pressed up into the gum so no duplicate tooth shows.
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

WORK = '/home/adom/Documents/skull-work/site-skull.blend'
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BASELINE = os.path.join(REPO, 'tools', 'blender', 'model-baseline.json')
KEEP = ('Skull', 'Mandible', 'Teeth_Upper', 'Teeth_Lower')
JAW_REST = 0.14
MM = 0.001

# Canine sites on the arch: angle (deg) from straight ahead, measured around the
# arch centre (x=0, y=cy). Found from the tip profile of each arch shell
# (the arch corner where the front segment turns into the side segment).
UPPER_ARCH_CY, UPPER_CANINE_DEG = -62 * MM, 27.0
LOWER_ARCH_CY, LOWER_CANINE_DEG = -60 * MM, 21.0

# Look parameters for the final stage (see make_fangs / furrow_brow).
FINAL = dict(
    upper_ratio=2.4,      # upper fang length / measured canine length
    lower_ratio=0.6,      # lower fang length / upper fang length
    brow_drop=9.0 * MM,   # inner brow down
    brow_fwd=5.0 * MM,    # inner brow forward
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
    steps. The margin is the lowest sample whose hit is within 4 mm of the most
    forward hit in that window (the bottom edge of the brow ridge in profile).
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
        front = max(h[1] for h in hits)
        sel = [h for h in hits if h[1] >= front - 4.0]
        y, zf = min(sel, key=lambda h: h[0])
        res[key] = {'y': round(y, 2), 'z': round(zf, 2)}
    return res


# ---------------------------------------------------------------- brow

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def furrow_brow(drop, fwd):
    """Pull the inner ends of the brow ridges down and forward into an angry V.

    Weight = across(x) * height(z) * depth(y), all smooth, symmetric in x.
    across: 1 for |x| <= 13 mm, eases to 0 at |x| = 31 mm (lateral ends stay).
    height: centred on the measured inner margin height; full from 6 mm below to
            10 mm above it, easing to 0 at 24 mm below / 34 mm above. Wide below
            falloff keeps the displacement gradient < 1 so nothing folds.
    depth:  only the front shell (within 14 mm behind the brow front), easing to 0
            at 34 mm, so the orbit roof deep inside and the cranium stay put.
    """
    sk = obj('Skull')
    nm0 = nonmanifold(sk)
    before = brow_points(sk)
    zin = np.mean([before['R_in']['y'], before['L_in']['y']]) * MM
    yfront = -np.mean([before['R_in']['z'], before['L_in']['z']]) * MM
    v = verts_np(sk)
    ax = np.abs(v[:, 0])
    wx = 1 - smoothstep(13 * MM, 31 * MM, ax)
    dz = v[:, 2] - zin
    wz = np.where(dz < 0, smoothstep(-24 * MM, -6 * MM, dz), 1 - smoothstep(10 * MM, 34 * MM, dz))
    wy = 1 - smoothstep(yfront + 14 * MM, yfront + 34 * MM, v[:, 1])
    w = wx * wz * wy
    v[:, 2] -= drop * w
    v[:, 1] -= fwd * w
    set_verts_np(sk, v)
    after = brow_points(sk)
    nm1 = nonmanifold(sk)
    assert nm0 == nm1, (nm0, nm1)
    log('brow before', before); log('brow after', after); log('nonmanifold', nm0, nm1)
    return {'before': before, 'after': after}


# ---------------------------------------------------------------- fangs

ROOT = 0.9 * MM   # fang root hidden inside the gum, above the gumline origin


def fang_mesh(name, length, width, depth, down, lingual, bend, tilt, root=ROOT,
              nseg=20, nring=30):
    """Curved, tapered fang in local space, origin at the gumline.

    down: +1 grows toward -Z (upper), -1 toward +Z (lower).
    lingual: unit horizontal vector pointing into the mouth.
    bend: tip turning angle toward lingual (rad), growing with (s/L)^2.
    tilt: whole fang leans so the tip moves labially (rad).
    Profile: (1-u) * (1 + 0.45 u (1-u)) -> slightly convex sides, needle tip.
    """
    axis = Vector((0, 0, -down))
    lin = Vector(lingual).normalized()
    tan = axis.cross(lin).normalized()
    # centreline by integrating the heading
    steps = 400
    pts, heads = [Vector((0, 0, 0))], [axis.copy()]
    ds = length / steps
    for k in range(steps):
        u = (k + 0.5) / steps
        phi = bend * u * u - tilt
        h = axis * math.cos(phi) + lin * math.sin(phi)
        pts.append(pts[-1] + h * ds); heads.append(h)

    def at(u):
        i = min(int(u * steps), steps)
        return pts[i], heads[i]

    prof = lambda u: (1 - u) * (1 + 0.45 * u * (1 - u))
    us = [1 - (1 - k / nring) ** 1.35 for k in range(nring)]
    rings = []
    # root ring (inside gum) then crown rings
    p0, h0 = at(0.0)
    rings.append((p0 - axis * root, h0, 1.0))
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
            dd = depth / 2 * (1.0 if sa < 0 else 0.8)
            verts.append(p + t * (width / 2 * s * ca) + b * (dd * s * sa))
    tip_p, _ = at(1.0)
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
        spec_u = dict(width=8.0 * MM, depth=6.6 * MM, bend=math.radians(26), tilt=math.radians(4))
        spec_l = dict(width=6.2 * MM, depth=5.4 * MM, bend=math.radians(24), tilt=math.radians(2))

    made = []
    for tag in 'LR':
        for upper, site, L, spec, teeth in ((True, ups[tag], L_u, spec_u, obj('Teeth_Upper')),
                                             (False, lows[tag], L_l, spec_l, obj('Teeth_Lower'))):
            name = 'Fang_%s%s' % ('U' if upper else 'L', tag)
            out = site['out_dir']
            # fang sits on the arch, labial face 0.6 mm proud of the shell
            centre = site['labial'] - out * (spec['depth'] / 2 - 0.6 * MM)
            origin = Vector((centre.x, centre.y, site['gum_z']))
            # total length L (bbox) = crown below the gumline + ROOT hidden in the gum
            me = fang_mesh(name, L - ROOT, spec['width'], spec['depth'], 1 if upper else -1,
                           -out, spec['bend'], spec['tilt'])
            o = bpy.data.objects.new(name, me)
            bpy.context.scene.collection.objects.link(o)
            o.location = origin
            o.data.materials.append(teeth.data.materials[0])
            press_canine(teeth, origin, spec['width'] / 2 - 0.8 * MM, site['gum_z'], upper)
            made.append(o)
    return made


# ---------------------------------------------------------------- rig

def rig():
    md = obj('Mandible')
    v = verts_np(md)
    cs = []
    for s in (-1, 1):
        side = v[v[:, 0] * s > 0]
        top = side[side[:, 2] > side[:, 2].max() - 8 * MM]
        cs.append(top.mean(0))
    piv = Vector(((cs[0] + cs[1]) / 2).tolist())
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
    views = {'front': (0, -1, 0.04), 'threequarter': (math.sin(-0.55) * -1, -math.cos(0.55), 0.06),
             'profile': (1, -0.02, 0.03), 'mouth': (0.35, -1, -0.15)}
    for name, d in views.items():
        dv = Vector(d).normalized()
        cam.location = tgt + dv * 1.0
        cam.rotation_euler = (-dv).to_track_quat('-Z', 'Y').to_euler()
        cd.ortho_scale = 0.26 if name != 'mouth' else 0.11
        if name == 'mouth':
            cam.location = Vector((0, -0.09, -0.05)) + dv * 1.0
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
                'fangLen': 'local bbox extent along three.js Y (includes the 0.9 mm root inside the gum)',
                'brow': 'see brow_points() in site_skull.py and browPoints() in glb-contract.mjs',
            }}
    prepare()
    if stage == 'final':
        base['brow'] = furrow_brow(FINAL['brow_drop'], FINAL['brow_fwd'])
        base['look'] = {k: (round(v * 1000, 2) if k.startswith('brow') else v) for k, v in FINAL.items()}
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
