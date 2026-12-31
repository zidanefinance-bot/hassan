"""Fireworks made of groceries (transparent render). Usage: python fireworks.py out.png [scale%] [samples]
World units: 1 = 100px of the 1080x1350 layout, origin at its centre, camera looks along +Y."""
import bpy, sys, math, random
from mathutils import Vector, Matrix, noise
random.seed(11); R = random.random; G = random.gauss
out = sys.argv[1]; pct = int(sys.argv[2]) if len(sys.argv) > 2 else 100; spp = int(sys.argv[3]) if len(sys.argv) > 3 else 48
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c]+[1]
def mat(name, a, b, rough, emit):
    """colour varies per instance between a and b; slight self-glow so it reads as a firework"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes.new
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    r = N('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = lin(a); r.color_ramp.elements[1].color = lin(b)
    nt.links.new(N('ShaderNodeObjectInfo').outputs['Random'], r.inputs[0])
    nt.links.new(r.outputs[0], p.inputs['Base Color']); nt.links.new(r.outputs[0], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = emit; p.inputs['Roughness'].default_value = rough
    return m
def obj(name, v, f, mats, fm=None):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    for m in mats: me.materials.append(m)
    for i, p in enumerate(me.polygons): p.use_smooth = True; p.material_index = fm[i] if fm else 0
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def tube(P, nu, nv):
    return [P(i/nu, j/nv) for j in range(nv+1) for i in range(nu)], [(j*nu+i, j*nu+(i+1)%nu, (j+1)*nu+(i+1)%nu, (j+1)*nu+i) for j in range(nv) for i in range(nu)]
def blob(name, rx, ry, rz, m, bump=0, flat=0):
    def P(u, t):
        a, b = 2*math.pi*u, math.pi*(t*.998+.001); s = math.sin(b)
        v = Vector((s*math.cos(a), s*math.sin(a), -math.cos(b)))
        k = 1+bump*noise.noise(v*2.3); y = v.y*ry*k
        if flat and y < 0: y *= flat
        return (v.x*rx*k, y, v.z*rz*k)
    return obj(name, *tube(P, 18, 12), [m])
def chilli(name, m, stem, bend):
    def P(u, t):
        a = 2*math.pi*u
        if t < .16: r = .016+.004*math.sin(t*40)
        elif t < .22: r = .02+(t-.16)/.06*.052
        else: r = .074*(1-((t-.22)/.78)**2.1)**.8*(1+.05*math.sin(t*25))+.001
        r *= 1+.10*math.sin(a*3+t*5)*(t > .22); z = t*1.0-.5
        return (r*math.cos(a)+bend*(z*z-.1), r*math.sin(a), z)
    v, f = tube(P, 16, 40); return obj(name, v, f, [m, stem], [1 if i//16 < 8 else 0 for i in range(len(f))])
RED = mat('chilli', '#d9150f', '#8e0a0c', .22, .16); STEM = mat('stem', '#5d7a2a', '#3f5a1c', .5, .05)
CH = mat('chana', '#ffc02e', '#e8930f', .42, .22); RI = mat('rice', '#fff6e2', '#f1dfc0', .35, .20)
MA = mat('masoor', '#ff6a2a', '#d93f10', .45, .24); MO = mat('moong', '#8fb63a', '#4f7d1e', .38, .20); PI = mat('peas', '#e9c48a', '#c99a5a', .5, .12)
KIND = dict(chilli=chilli('c1', RED, STEM, .32), chilli2=chilli('c2', RED, STEM, -.55),
    chana=blob('ch', .070, .040, .058, CH, .12, .25), rice=blob('ri', .020, .018, .085, RI, .05), masoor=blob('ma', .052, .024, .052, MA, .08),
    moong=blob('mo', .032, .030, .045, MO, .06), peas=blob('pe', .075, .075, .080, PI, .35))
items = {k: [] for k in KIND}
def put(kind, p, d, s=1, jit=.35): items[kind].append((Vector(p), (Vector(d).normalized()+Vector((G(0, jit), G(0, jit), G(0, jit)))).normalized(), s))
def W(px, py, y=0): return Vector(((px-540)/100, y, (675-py)/100))
def fib(n):
    g = math.pi*(3-math.sqrt(5)); return [Vector((math.sqrt(1-z*z)*math.cos(g*i), math.sqrt(1-z*z)*math.sin(g*i), z)) for i in range(n) for z in [1-2*(i+.5)/n]]
def light(p, e, col, r=.25):
    l = bpy.data.lights.new('p', 'POINT'); l.energy = e; l.color = col; l.shadow_soft_size = r
    o = bpy.data.objects.new('p', l); sc.collection.objects.link(o); o.location = p
def burst(kind, c, rad, arms, per, s, jit, drop=.10, start=.22):
    """arms thin out towards the core and are packed at the tip, sagging slightly like a real shell"""
    for d in fib(arms):
        d = (d+Vector((G(0, .05), G(0, .05), G(0, .05)))).normalized(); L = rad*(.86+.22*R())
        for k in range(per):
            t = start+(1-start)*((k+R()*.8)/per)**.80; w = .012+.030*t
            p = c+d*L*t+Vector((G(0, w), G(0, w), G(0, w)-drop*rad*t**3)); q = d-Vector((0, 0, 3*drop*t*t))
            put(kind, p, q, s*(.62+.5*t)*(.85+.3*R()), jit)
# --- shells: groceries, centre in layout px, depth ---
A = W(550, 350, 1.0); burst('chana', A, 3.35, 120, 30, 1.0, .5); light(A, 420, (1, .72, .30))
B = W(215, 300, -.2)
for ring, (n, r, s) in enumerate(((78, 2.05, .92), (46, 1.25, .72), (22, .62, .5))):
    for i, d in enumerate(fib(n)): put('chilli2' if i % 3 == 0 else 'chilli', B+d*r*(.92+.16*R())-Vector((0, 0, .05*r)), d, s*(.9+.25*R()), .07)
light(B, 230, (1, .45, .22))
C = W(890, 250, .2); burst('rice', C, 2.30, 130, 30, 1.0, .10); light(C, 210, (1, .88, .68))
D = W(930, 610, -.3); burst('masoor', D, 1.65, 80, 20, .95, .5); light(D, 110, (1, .5, .2))
E_ = W(145, 640, -.2); burst('moong', E_, 1.55, 90, 22, 1.0, .3); light(E_, 110, (.85, 1, .5))
# --- rising trails from the bag mouth to each shell ---
M = W(545, 765, .4)
for tgt, kind, n in ((A, 'chana', 900), (B, 'chilli', 60), (C, 'rice', 800), (D, 'masoor', 420), (E_, 'moong', 460)):
    mid = Vector(((M.x*.75+tgt.x*.25), (M.y+tgt.y)/2, M.z*.35+tgt.z*.65))
    for i in range(n):
        t = R()**1.25; q = (1-t); p = M*q*q+mid*2*q*t+tgt*t*t; d = (mid-M)*2*q+(tgt-mid)*2*t; w = .30*q**1.5+.035
        if kind == 'chilli': put('chilli', p+Vector((G(0, w), G(0, w), G(0, w))), d, .5+.2*R(), .25)
        else: put(kind, p+Vector((G(0, w), G(0, w), G(0, w))), d, .75+.35*R(), .3)
for i in range(1500):                                  # fountain at the mouth
    a = G(0, .42); h = abs(G(0, 1.15)); k = random.choice(('chana', 'rice', 'masoor', 'moong', 'peas', 'rice', 'chana'))
    put(k, M+Vector((G(0, .9)*(.65+.3*h)*.8+a*h*.9, G(0, .35), h-.15)), (a, 0, 1), .8+.4*R(), .5)
for i in range(420):                                   # loose, drifting everywhere
    k = random.choice(('chana', 'rice', 'masoor', 'moong', 'peas')); put(k, W(R()*1080, R()*980, G(0, 1.6)), (G(0, 1), G(0, 1), G(0, 1)), .5+.5*R(), 1)
for px, py, k, s in ((60, 930, 'peas', 2.0), (985, 90, 'peas', 1.6), (1040, 420, 'chana', 2.2), (30, 455, 'rice', 2.2)):
    put(k, W(540+(px-540)*.62, 675+(py-675)*.62, -5.2), (G(0, 1), G(0, .4), G(0, 1)), s*.7, .2)      # out of focus, close to the lens
light(M+Vector((0, -.6, .5)), 120, (1, .7, .38), .4)

# instances: one small triangle-fan quad per grain, scaled by face area
for kind, lst in items.items():
    vs, fs = [], []
    for p, d, s in lst:
        x = d.orthogonal().normalized(); x.rotate(Matrix.Rotation(R()*6.283, 3, d)); y = d.cross(x); h = s/2
        n = len(vs); vs += [p-x*h-y*h, p+x*h-y*h, p+x*h+y*h, p-x*h+y*h]; fs.append((n, n+1, n+2, n+3))
    o = obj('inst_'+kind, vs, fs, []); o.instance_type = 'FACES'; o.use_instance_faces_scale = True; o.instance_faces_scale = 1
    o.show_instancer_for_render = False; KIND[kind].parent = o
print({k: len(v) for k, v in items.items()})
def area(loc, e, col, size):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.color = col; l.size = size
    o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area((-7, -9, 6), 900, (1, .93, .86), 3); area((8, 3, 3), 700, (1, .32, .25), 4)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = lin('#3a1210'); bg.inputs[1].default_value = .5
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -14, 0); co.rotation_euler = (math.pi/2, 0, 0); cam.sensor_fit = 'HORIZONTAL'; cam.lens = 36*14/10.8
cam.dof.use_dof = True; cam.dof.focus_distance = 14; cam.dof.aperture_fstop = .11
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = 1080; r.resolution_y = 1350; r.resolution_percentage = pct; r.film_transparent = True
sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.max_bounces = 4
sc.view_settings.view_transform = 'Standard'; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
r.filepath = out; bpy.ops.render.render(write_still=True)
