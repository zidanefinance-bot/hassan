"""Zidane truck loaded with "2027". Usage: python scene.py out.png font.ttf [scale%] [samples]"""
import bpy, sys, math, os, random
from mathutils import Vector, noise
random.seed(7)
out, font = sys.argv[1:3]
pct = int(sys.argv[3]) if len(sys.argv) > 3 else 100
spp = int(sys.argv[4]) if len(sys.argv) > 4 else 64
HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c] + [1]
def mat(name, col, rough=.5, emit=0, metal=0, coat=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = lin(col); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = lin(col); b.inputs['Emission Strength'].default_value = emit
    return m
def decal(name, base, img, rough, sx, sy, cx=.5, cy=.5):
    """base colour with the wordmark printed at (cx,cy) in UV space, sx by sy wide"""
    m = mat(name, base, rough); nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1/sx, 1/sy, 1)
    mp.inputs['Location'].default_value = (.5-cx/sx, .5-cy/sy, 0)
    t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(HERE, 'assets', img)); t.extension = 'CLIP'
    mix = N('ShaderNodeMix'); mix.data_type = 'RGBA'
    a, c = [i for i in mix.inputs if i.type == 'RGBA']; a.default_value = lin(base)
    L(N('ShaderNodeTexCoord').outputs['UV'], mp.inputs[0]); L(mp.outputs[0], t.inputs[0])
    L(t.outputs['Alpha'], mix.inputs[0]); L(t.outputs['Color'], c)
    L(next(o for o in mix.outputs if o.type == 'RGBA'), b.inputs['Base Color'])
    return m
RED = mat('red', '#c22a2f', .32, coat=.5); REDD = mat('redd', '#9c2024', .4)
CREAM = mat('cream', '#f7f4ee', .8); DIGIT = mat('digit', '#fbf8f2', .28, coat=.3)
DARK = mat('dark', '#1a1a1a', .5); RUB = mat('rubber', '#141414', .8); STEEL = mat('steel', '#b9b6b0', .35, metal=1)
INNER = mat('inner', '#e9e2d6', .6); FLOOR = mat('ply', '#8a6742', .6)
LAMP = mat('lamp', '#ff3a22', .3, 2.2); AMB = mat('amber', '#ffb03a', .3, 2.5); STRIP = mat('strip', '#ffdca8', .5, 5)
KRAFT = mat('kraft', '#c79a66', .8); TAPE = mat('tape', '#e6d3b0', .35)
KLOGO = decal('klogo', '#c79a66', 'zidane-wordmark.png', .8, .62, .62*.395/.8, cy=.46)
BAG = decal('bag', '#c22a2f', 'zidane-wordmark-white.png', .36, .66, .66*.395*.62, cy=.36)
SACK = mat('sack', '#f1ece1', .75); STRIPE = mat('stripe', '#c22a2f', .7)

def box(x0, x1, y0, y1, z0, z1, m, bv=.012, front=None):
    v = [(x,y,z) for z in (z0,z1) for x,y in ((x0,y0),(x1,y0),(x1,y1),(x0,y1))]
    f = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    me = bpy.data.meshes.new('b'); me.from_pydata([(a-(x0+x1)/2, b-(y0+y1)/2, c-z0) for a,b,c in v], [], f)
    o = bpy.data.objects.new('b', me); sc.collection.objects.link(o); o.location = ((x0+x1)/2, (y0+y1)/2, z0)
    me.materials.append(m)
    if front:                                   # decal on the camera-facing side
        me.materials.append(front); me.polygons[2].material_index = 1
        uv = me.uv_layers.new()
        for li, c in zip(me.polygons[2].loop_indices, ((0,0),(1,0),(1,1),(0,1))): uv.data[li].uv = c
    if bv:
        md = o.modifiers.new('bv', 'BEVEL'); md.width = bv; md.segments = 3; md.limit_method = 'ANGLE'
    return o
def carton(x, y, z, w=.8, d=.6, h=.56, rot=0, logo=True):
    g = [box(x-w/2, x+w/2, y-d/2, y+d/2, z, z+h, KRAFT, .012, KLOGO if logo else None)]
    t = box(x-.05, x+.05, y-d/2-.003, y+d/2+.003, z+h*.80, z+h+.003, TAPE, 0); g.append(t)
    for o in g:
        off = o.location - Vector((x, y, o.location.z)); o.rotation_euler.z = rot
        o.location = Vector((x, y, o.location.z)) + Vector((off.x*math.cos(rot)-off.y*math.sin(rot), off.x*math.sin(rot)+off.y*math.cos(rot), 0))
def grid_mesh(P, nu, nv, m, uvf=None):
    v = [P(i/nu, j/nv) for j in range(nv+1) for i in range(nu)]
    f = [(j*nu+i, j*nu+(i+1)%nu, (j+1)*nu+(i+1)%nu, (j+1)*nu+i) for j in range(nv) for i in range(nu)]
    me = bpy.data.meshes.new('g'); me.from_pydata(v, [], f); me.materials.append(m)
    if uvf:
        uv = me.uv_layers.new()
        for l in me.loops: uv.data[l.index].uv = uvf(Vector(v[l.vertex_index]))
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new('g', me); sc.collection.objects.link(o)
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1
    return o
def bag(x, y, z, s=1, rot=0, seed=0):
    """standing red ration bag, tied at the neck"""
    prof = [(0,.80),(.03,.93),(.18,1.0),(.45,.99),(.62,.90),(.72,.66),(.79,.30),(.82,.20),(.85,.24),(.93,.44),(1,.52)]
    def w(t):
        for (a, p), (b, q) in zip(prof, prof[1:]):
            if t <= b:
                k = (t-a)/(b-a); k = k*k*(3-2*k); return p+(q-p)*k
        return prof[-1][1]
    def P(u, t):
        a = 2*math.pi*u; c, sn = math.cos(a), math.sin(a); e = .62 if t < .6 else .62+.38*min(1, (t-.6)/.2)
        r = w(t); X = r*.40*math.copysign(abs(c)**e, c); Y = r*.27*math.copysign(abs(sn)**e, sn)
        neck = max(0, min(1, (t-.55)/.25)); pl = 1+.13*neck*math.sin(a*11+seed)
        n = noise.noise(Vector((X*4+seed*3, Y*4, t*4)))*.035*(1-abs(2*t-.9)*.4) + noise.noise(Vector((X*11+seed, Y*11, t*7)))*.012
        return ((X*pl+n*c)*s, (Y*pl+n*sn)*s, (t*1.08+(.03*math.sin(a*3+seed) if t > .95 else 0))*s)
    o = grid_mesh(P, 120, 70, BAG, lambda v: (v.x/(.8*s)+.5, v.z/(1.08*s)) if v.y < 0 else (-5, -5))
    o.location = (x, y, z); o.rotation_euler.z = rot
    bpy.ops.mesh.primitive_torus_add(major_radius=.073*s, minor_radius=.016*s, location=(x, y, z+.885*s)); t = bpy.context.object
    t.scale = (1.15, .9, 1); t.data.materials.append(DIGIT); bpy.ops.object.shade_smooth()
def sack(x, y, z, w=.98, d=.62, h=.27, rot=0, seed=0):
    """filled white sack lying flat, red stripe down the middle"""
    n = 44
    for side in (1, -1):
        vs, fs = [], []
        for j in range(n+1):
            for i in range(n+1):
                u, v = 2*i/n-1, 2*j/n-1
                f = ((1-abs(u)**3.2)*(1-abs(v)**2.6))**.5
                k = noise.noise(Vector((u*2+seed, v*2, side)))*.10+noise.noise(Vector((u*6+seed, v*6, side)))*.03
                vs.append((u*w/2*(1-.05*abs(v)**4), v*d/2*(1-.05*abs(u)**4), side*h/2*f*(1+k)))
        for j in range(n):
            for i in range(n):
                q = (j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i); fs.append(q if side > 0 else q[::-1])
        me = bpy.data.meshes.new('s'); me.from_pydata(vs, [], fs); me.materials.append(SACK); me.materials.append(STRIPE)
        for p in me.polygons:
            p.use_smooth = True; cx = abs(p.center.x)/w
            p.material_index = 1 if .27 < cx < .33 else 0
        o = bpy.data.objects.new('s', me); sc.collection.objects.link(o); o.location = (x, y, z+h*.46); o.rotation_euler.z = rot

# --- truck, seen from behind (rear face at y=0, body runs away from camera)
B, W, T = .98, 1.28, 2.62        # deck height, half width, box height
L_ = 4.2
box(-W, W, 0, L_, B-.10, B, REDD); box(-W+.07, W-.07, .02, L_, B, B+.02, FLOOR, 0)
box(-W, -W+.07, 0, L_, B, B+T, RED); box(W-.07, W, 0, L_, B, B+T, RED)
box(-W, W, 0, L_, B+T-.07, B+T, RED); box(-W, W, L_-.07, L_, B, B+T, RED)
box(-W, W, -.03, .10, B+T-.02, B+T+.16, RED, .03)
box(-W+.075, -W+.085, .06, L_-.1, B+.02, B+T-.08, INNER, 0); box(W-.085, W-.075, .06, L_-.1, B+.02, B+T-.08, INNER, 0)
box(-W+.08, W-.08, L_-.09, L_-.08, B+.02, B+T-.08, INNER, 0)
for x in (-.95, -.32, .32, .95): box(x-.05, x+.05, -.05, -.02, B+T+.045, B+T+.095, AMB, .01)
box(-W+.12, W-.12, .16, .20, B+T-.10, B+T-.075, STRIP, 0)
# doors, swung open past 90 degrees
for s in (-1, 1):
    ang = math.radians(52)
    e = bpy.data.objects.new('hinge', None); sc.collection.objects.link(e); e.location = (s*W, -.02, B)
    e.rotation_euler.z = -s*ang
    parts = [box(0 if s > 0 else -1.24, 1.24 if s > 0 else 0, -.03, .03, .0, T, RED, .015),
             box(.07 if s > 0 else -1.17, 1.17 if s > 0 else -.07, -.042, -.03, .08, T-.08, INNER, .004)]
    for k in range(4):
        z = .42+k*.58; parts.append(box(.07 if s > 0 else -1.17, 1.17 if s > 0 else -.07, -.058, -.04, z, z+.05, STEEL, .004))
    for u in (.36, .88):
        parts.append(box(s*u-.018, s*u+.018, -.085, -.05, .05, T-.05, STEEL, .012))
        parts.append(box(s*u-.05, s*u+.05, -.11, -.05, 1.0, 1.10, DARK, .01))
    for o in parts: o.parent = e
# chassis, bumper, lights, wheels
box(-.55, .55, .3, 6.2, .62, B-.10, DARK); box(-W+.02, W-.02, -.06, .08, .60, .76, DARK, .03)
box(-W, W, -.02, .06, B-.10, B-.01, REDD, .01)
for s in (-1, 1):
    box(s*1.02-.15, s*1.02+.15, -.09, -.05, .635, .725, LAMP, .015); box(s*.80-.05, s*.80+.05, -.09, -.05, .635, .725, AMB, .015)
    for y in (1.35,):
        for dx in (.0, .30):
            bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=.43, depth=.26, location=(s*(1.10-dx), y, .43), rotation=(0, math.pi/2, 0))
            o = bpy.context.object; o.data.materials.append(RUB); md = o.modifiers.new('b', 'BEVEL'); md.width = .05; md.segments = 4; md.limit_method='ANGLE'; bpy.ops.object.shade_smooth_by_angle()
    box(s*.96-.24, s*.96+.24, .80, .82, .16, .62, RUB, 0)
box(-.36, .36, -.085, -.062, .60, .78, DIGIT, .01)
def text(body, size, loc, m, ext, bev=0):
    cu = bpy.data.curves.new(body, 'FONT'); cu.body = body; cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.size = size; cu.extrude = ext; cu.bevel_depth = bev; cu.bevel_resolution = 4; cu.align_x = 'CENTER'; cu.materials.append(m)
    o = bpy.data.objects.new(body, cu); sc.collection.objects.link(o); o.rotation_euler = (math.pi/2, 0, 0); o.location = loc
    return o
text('THANK YOU', .105, (0, -.088, .652), DARK, .003)

# --- the cargo -----------------------------------------------------------
def digits(body, z, h):
    o = text(body, 1, (0, .42, z), DIGIT, .20, .022); o.data.space_character = .97
    bpy.context.view_layer.update(); k = h/o.dimensions.y; o.data.size = k; bpy.context.view_layer.update()
    bb = [Vector(c) for c in o.bound_box]; o.location.z = z-min(c.y for c in bb)
    o.location.x = -(min(c.x for c in bb)+max(c.x for c in bb))/2
DH = 1.13
digits('27', B+.02, DH)
box(-1.12, 1.12, .16, .72, B+.02+DH, B+.07+DH, FLOOR, .008)     # plank between the two rows
digits('20', B+.07+DH, DH)
for c in range(3):                                 # wall of cartons behind the digits
    for k in range(4): carton(-.80+c*.80, 1.55, B+.02+k*.575, .78, .6, .565, logo=False)

# --- still waiting on the ground ----------------------------------------
bag(-1.72, -1.35, 0, 1.0, .16, 1); bag(-2.12, -.72, 0, 1.0, .3, 5); bag(-1.02, -1.95, 0, .96, .05, 9)
for k, (dx, r) in enumerate(((0, -.10), (.04, -.04), (-.03, -.13))): sack(1.93+dx, -1.05, k*.225, rot=r, seed=k*4)
carton(1.02, -1.80, 0, .80, .6, .56, .10)

# --- set: cream cyclorama ------------------------------------------------
pts = [(-14, 0), (7.5, 0)] + [(7.5+3*math.sin(t*math.pi/40), 3-3*math.cos(t*math.pi/40)) for t in range(1, 21)] + [(10.5, 16)]
me = bpy.data.meshes.new('cyc'); me.from_pydata([(x, y, z) for x in (-20, 20) for y, z in pts], [], [(i, i+len(pts), i+1+len(pts), i+1) for i in range(len(pts)-1)])
for p in me.polygons: p.use_smooth = True
me.materials.append(CREAM); o = bpy.data.objects.new('cyc', me); sc.collection.objects.link(o)

# --- light ---------------------------------------------------------------
def light(kind, e, loc, to, col, size, sy=None):
    l = bpy.data.lights.new(kind, kind); l.energy = e; l.color = col
    if kind == 'AREA':
        l.size = size
        if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    else: l.angle = size
    o = bpy.data.objects.new(kind, l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(to)-o.location).to_track_quat('-Z', 'Y').to_euler()
light('SUN', 1.95, (-4.6, -6.5, 6.4), (0, 0, 1), (1, .97, .93), .03)
light('AREA', 30, (0, .75, B+T-.12), (0, .75, 0), (1, .80, .52), 2.0, .5)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = lin('#fffaf4'); bg.inputs[1].default_value = .47

cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -13, 2.0); co.rotation_euler = (math.radians(90), 0, 0)
cam.sensor_fit = 'HORIZONTAL'; cam.lens = 36*13/5.6; cam.shift_y = .10
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = 1080; r.resolution_y = 1350; r.resolution_percentage = pct
sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.view_settings.view_transform = 'Standard'
r.image_settings.file_format = 'PNG'; r.filepath = out; bpy.ops.render.render(write_still=True)
