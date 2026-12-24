"""Mazar-e-Quaid on a Zidane-red set. Usage: python scene.py out.png font.ttf [scale%] [samples]"""
import bpy, sys, math
from mathutils import Vector
out, font = sys.argv[1:3]
pct = int(sys.argv[3]) if len(sys.argv) > 3 else 100
spp = int(sys.argv[4]) if len(sys.argv) > 4 else 160
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c] + [1]

def mat(name, col, rough=.6, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = col; b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = col; b.inputs['Emission Strength'].default_value = emit
    return m, b
RED, _ = mat('red', lin('#c22a2f'), .75)
WHITE, wb = mat('marble', lin('#f4efe6'), .38)
DOME, _ = mat('dome', lin('#f7f3ec'), .32)
COPPER, _ = mat('grille', lin('#7a3a1c'), .45)
# marble: faint veins + panel joints
nt = WHITE.node_tree; N = nt.nodes.new; L = nt.links.new
tc = N('ShaderNodeTexCoord'); noise = N('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 5.5; noise.inputs['Detail'].default_value = 9; noise.inputs['Distortion'].default_value = 1.6
ramp = N('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = .36; ramp.color_ramp.elements[1].position = .56
ramp.color_ramp.elements[0].color = lin('#e6e0d5'); ramp.color_ramp.elements[1].color = lin('#f6f2ea')
L(tc.outputs['Object'], noise.inputs['Vector']); L(noise.outputs[0], ramp.inputs[0]); 
def joints(m, b, base):
    """thin horizontal/vertical cladding joints from object coordinates"""
    nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    sep = N('ShaderNodeSeparateXYZ'); L(N('ShaderNodeTexCoord').outputs['Object'], sep.inputs[0])
    lines = []
    for ax, step in (('Z', .136), ('X', .20)):
        f = N('ShaderNodeMath'); f.operation = 'PINGPONG'; f.inputs[1].default_value = step/2; L(sep.outputs[ax], f.inputs[0])
        g = N('ShaderNodeMath'); g.operation = 'LESS_THAN'; g.inputs[1].default_value = .0022; L(f.outputs[0], g.inputs[0]); lines.append(g)
    mx = N('ShaderNodeMath'); mx.operation = 'MAXIMUM'; L(lines[0].outputs[0], mx.inputs[0]); L(lines[1].outputs[0], mx.inputs[1])
    k = N('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = .42; L(mx.outputs[0], k.inputs[0])
    mix = N('ShaderNodeMix'); mix.data_type = 'RGBA'
    cin = [i for i in mix.inputs if i.type == 'RGBA']; cout = next(o for o in mix.outputs if o.type == 'RGBA')
    L(k.outputs[0], mix.inputs[0]); L(base, cin[0]); cin[1].default_value = lin('#8d7f70'); L(cout, b.inputs['Base Color'])
joints(WHITE, wb, ramp.outputs[0])

def mesh(name, v, f, m):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.validate(); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if m: me.materials.append(m)
    return o
def frustum(name, hb, ht, z0, z1, m, cy=0):
    v = [(x*h, y*h+cy, z) for z, h in ((z0, hb), (z1, ht)) for x, y in ((-1,-1),(1,-1),(1,1),(-1,1))]
    return mesh(name, v, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], m)
def box(name, x0, x1, y0, y1, z0, z1, m):
    v = [(x,y,z) for z in (z0,z1) for x,y in ((x0,y0),(x1,y0),(x1,y1),(x0,y1))]
    return mesh(name, v, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], m)
def arch_pts(w, spring, h, n=20):
    """pointed arch outline: straight jambs, then two arcs meeting at the apex"""
    r = (h-spring); R = (w*w + r*r)/(2*w)            # arc centre on the spring line
    a = math.asin(min(1, r/R)) if R > r else math.pi/2
    right = [(w-R+R*math.cos(a*i/n), spring+R*math.sin(a*i/n)) for i in range(n+1)]
    left = [(-x, z) for x, z in reversed(right[:-1])]
    return [(-w, -.02), (w, -.02)] + right + left
def prism(name, pts, y0, y1, m, rot=False):
    n = len(pts); v = [(x, y, z) for y in (y0, y1) for x, z in pts]
    if rot: v = [(-y, x, z) for x, y, z in v]
    f = [tuple(range(n)), tuple(range(2*n-1, n-1, -1))] + [(i+n, (i+1)%n+n, (i+1)%n, i) for i in range(n)]
    return mesh(name, v, f, m)
def cut(o, c):
    md = o.modifiers.new('b', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; md.object = c
    c.hide_render = True; c.hide_viewport = False
def bevel(o, w, s=3):
    md = o.modifiers.new('bv', 'BEVEL'); md.width = w; md.segments = s; md.limit_method = 'ANGLE'

# --- the mausoleum -------------------------------------------------------
H = 1.36
body = frustum('body', 1.0, .93, 0, H, WHITE)
cut(body, box('cav', -.72, .72, -.72, .72, .03, H-.22, None))
A = arch_pts(.235, .36, .80)
cut(body, prism('a1', A, -1.3, 0, None))   # front arch only: the interior stays closed and glows
cut(body, box('n1', -.40, .40, -1.3, 1.3, H-.12, H+.2, None)); cut(body, box('n2', -1.3, 1.3, -.40, .40, H-.12, H+.2, None))
cut(body, box('roof', -.84, .84, -.84, .84, H-.17, H+.2, None))
bevel(body, .006, 2)
bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=.775, depth=.32, location=(0,0,H-.04)); drum = bpy.context.object
drum.data.materials.append(DOME); bpy.ops.object.shade_smooth_by_angle()
for k in range(32):                                    # small drum openings
    a = 2*math.pi*(k+.5)/32
    bpy.ops.mesh.primitive_cube_add(size=1, location=(.772*math.cos(a), .772*math.sin(a), H+.015), rotation=(0,0,a))
    o = bpy.context.object; o.scale = (.03, .05, .10); o.data.materials.append(COPPER)
bpy.ops.mesh.primitive_uv_sphere_add(segments=160, ring_count=100, radius=.775, location=(0,0,H+.12)); dome = bpy.context.object
dome.scale = (1,1,1.02); dome.data.materials.append(DOME); bpy.ops.object.shade_smooth()
# copper lattice set back inside the front arch
for i in range(-9, 10):
    for s in (1, -1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(i*.075, -.80, .40), rotation=(0, s*math.radians(38), 0))
        o = bpy.context.object; o.scale = (.010, .012, 1.35); o.data.materials.append(COPPER)
        md = o.modifiers.new('i', 'BOOLEAN'); md.operation = 'INTERSECT'; md.solver = 'EXACT'
        if 'clip' not in bpy.data.objects:
            c = prism('clip', arch_pts(.245, .36, .81), -.9, -.7, None); c.hide_render = True
        md.object = bpy.data.objects['clip']

# --- terrace and steps ---------------------------------------------------
def slab(hx, y0, z0, z1, m):
    o = box('slab', -hx, hx, y0, 3.2, z0, z1, m); bevel(o, .008, 2)
slab(1.22, -1.22, -.05, 0, WHITE)
slab(1.95, -1.75, -.13, -.05, WHITE)
for i in range(5):
    slab(2.25+i*.30, -1.98-i*.20, -.13-(i+1)*.075, -.13-i*.075, RED)
floor_z = -.13-5*.075
box('floor', -14, 14, -16, 6, floor_z-.1, floor_z, RED)

# --- wall with the 150 in relief ----------------------------------------
WY = 3.2
box('wall', -14, 14, WY, WY+.2, floor_z-.1, 16, RED)
cu = bpy.data.curves.new('150', 'FONT'); cu.body = '150'; cu.font = bpy.data.fonts.load(font)
cu.size = 4.3; cu.extrude = .16; cu.bevel_depth = .025; cu.bevel_resolution = 3; cu.space_character = .93
cu.align_x = 'CENTER'; cu.materials.append(RED)
t = bpy.data.objects.new('150', cu); sc.collection.objects.link(t)
t.rotation_euler = (math.pi/2, 0, 0); t.location = (0, WY-.15, 1.66)

# --- light ---------------------------------------------------------------
def aim(o, p): o.rotation_euler = (Vector(p)-o.location).to_track_quat('-Z', 'Y').to_euler()
def light(kind, e, loc, to, col, size):
    l = bpy.data.lights.new(kind, kind); l.energy = e; l.color = col
    if kind == 'AREA': l.size = size
    elif kind == 'SUN': l.angle = size
    else: l.shadow_soft_size = size
    o = bpy.data.objects.new(kind, l); sc.collection.objects.link(o); o.location = loc
    if kind != 'POINT': aim(o, to)
light('SUN', 3.5, (-6.6, -5.2, 5.6), (0, 0, .4), (1, .96, .90), .02)
light('AREA', 45, (5, -8, 5), (0, 0, 1), (1, .80, .76), 6)
light('POINT', 20, (0, -.1, .5), None, (1, .60, .26), .18)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = lin('#ffe9e4'); bg.inputs[1].default_value = .20

# --- camera --------------------------------------------------------------
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -15, 2.1); co.rotation_euler = (math.radians(90), 0, 0)
cam.sensor_fit = 'HORIZONTAL'; cam.lens = 36*15/5.7; cam.shift_y = -.20
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = 1080; r.resolution_y = 1350; r.resolution_percentage = pct
sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.view_settings.view_transform = 'Standard'
r.image_settings.file_format = 'PNG'; r.filepath = out; bpy.ops.render.render(write_still=True)
