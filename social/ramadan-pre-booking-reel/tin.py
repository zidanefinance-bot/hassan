"""Chaand se pehle: seen from the bottom of an empty flour tin.  python tin.py <open 0..1> <hand 0/1> <out.png> [w] [spp]"""
import sys, math, numpy as np
import os; os.chdir('/tmp/claude-0/s/889291220374/scratchpad/dua/b'); sys.path.insert(0, os.getcwd())
import kit as K, bpy, hand as HD
from mathutils import Matrix, Vector
op, hn, out = float(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; W = int(sys.argv[4]) if len(sys.argv) > 4 else 540; spp = int(sys.argv[5]) if len(sys.argv) > 5 else 48
sc = K.reset(); R, H = 1.5, 4.3
# ---- the tin: ribbed steel, flour dust left low on the wall
m, t, b = K.pbr('steel', (.60, .60, .58), .33, metal=1.0)
n = K.noise(t, 3.0, 8, .62, mscale=(1.6, 1.6, .10)); r = K.ramp(t, n.outputs[0], [(.28, (.47, .455, .43)), (.52, (.60, .59, .565)), (.78, (.69, .68, .66))]); t.links.new(r.outputs[0], b.inputs['Base Color'])
rr = K.ramp(t, n.outputs[0], [(.3, (.52, .52, .52)), (.7, (.24, .24, .24))]); t.links.new(rr.outputs[0], b.inputs['Roughness']); n2 = K.noise(t, 26, 5, .6, mscale=(1, 1, .2)); K.bump(t, b, n2.outputs[0], .10, .01)
z = np.linspace(0, H, 900); rib = np.zeros_like(z)
for c in (.55, .95, 1.75, 2.15, 2.95, 3.35): rib += .042 * np.exp(-((z - c) / .055) ** 2)
prof = [(.001, 0), (R - .06, 0), (R - .015, .015)] + [(R - q, zz) for zz, q in zip(z[6:], rib[6:])] + [(R + .01, H + .03), (R + .05, H + .045), (R + .08, H + .01), (R + .08, H - .05)]
K.lathe('tin', prof, m, 256)
a0 = 2.35; s = [((R - .012) * math.cos(a0 + d), (R - .012) * math.sin(a0 + d), zz) for zz in (0, H) for d in (-.022, .022)]; seam = K.mesh('seam', s, [(0, 1, 3, 2)], m, smooth=False); so = seam.modifiers.new('s', 'SOLIDIFY'); so.thickness = .03; so.offset = 0
# ---- the lid slides away: the gap it leaves is a crescent
ld, _, _ = K.pbr('lid', (.42, .41, .39), .42, metal=1.0); RL = 1.535; d = np.array([-.80, -.60]) * (op * 3.3)
lid = K.lathe('lid', [(.001, 0), (RL - .30, 0), (RL - .27, .03), (RL - .03, .03), (RL, 0), (RL + .02, .02), (RL + .02, .12), (.001, .12)], ld, 256); lid.location = (d[0], d[1], H + .052)
# ---- outside: one warm kitchen bulb and the ceiling it lights
em = bpy.data.materials.new('sky'); em.use_nodes = True; tt = em.node_tree; tt.nodes.clear(); o = tt.nodes.new('ShaderNodeOutputMaterial'); e = tt.nodes.new('ShaderNodeEmission'); g = tt.nodes.new('ShaderNodeTexCoord'); l = K.N(tt, 'ShaderNodeVectorMath', operation='LENGTH'); tt.links.new(g.outputs['Object'], l.inputs[0]); mr = K.N(tt, 'ShaderNodeMath', operation='DIVIDE'); mr.inputs[1].default_value = 7; tt.links.new(l.outputs['Value'], mr.inputs[0]); rp = K.ramp(tt, mr.outputs[0], [(0, (1., .93, .80)), (.45, (1., .86, .66)), (1, (.62, .42, .25))]); tt.links.new(rp.outputs[0], e.inputs[0]); lp = K.N(tt, 'ShaderNodeLightPath'); mm = K.N(tt, 'ShaderNodeMapRange'); mm.inputs[3].default_value = float(os.environ.get('AMB', 1.2)); mm.inputs[4].default_value = float(os.environ.get('SEE', 9)); tt.links.new(lp.outputs['Is Camera Ray'], mm.inputs[0]); tt.links.new(mm.outputs[0], e.inputs[1]); tt.links.new(e.outputs[0], o.inputs[0])
K.mesh('ceil', [(-12, -12, 0), (12, -12, 0), (12, 12, 0), (-12, 12, 0)], [(0, 1, 2, 3)], em, smooth=False).location = (0, 0, 11)
la = bpy.data.lights.new('bulb', 'AREA'); la.shape = 'DISK'; la.size = .9; la.energy = float(os.environ.get('BULB', 700)); la.color = (1, .80, .55); lo = bpy.data.objects.new('bulb', la); sc.collection.objects.link(lo); lo.location = (2.6, 2.4, 9.0); lo.rotation_euler = (Vector((2.6, 2.4, 9.0)) - Vector((-.4, -.3, 1.6))).to_track_quat('Z', 'Y').to_euler(); lo.visible_camera = False
# ---- Ammi's hand, feeling for what is not there
if hn:
    v, tip = HD.pose([(.10, .16, .10), (.06, .14, .08), (.10, .18, .10), (.16, .22, .12)], (-.42, .10, -.05, -.05), (-.16, -.03, .12, .28)); P, T = HD.arm(v); P = np.asarray(P, float); c = P[:, 2].min(); q = P * 10.
    sk, ts, bs = K.pbr('skin', K.lin('#9a6547'), .5, sss=.12, sssr=(.12, .05, .03)); nn = K.noise(ts, 9, 5, .6); K.bump(ts, bs, nn.outputs[0], .10, .02)
    gm = K.pbr('bangle', K.lin('#b3131f'), .12, coat=.8)[0]; gd = K.pbr('gold', (.95, .66, .24), .22, metal=1.)[0]
    v0, t0 = HD.arm(v, sleeve=False, bangles=False); q = np.asarray(v0, float) * 10; ob = K.mesh('hand', q, t0, sk); kids = []
    for i, zz in enumerate((.098, .108, .118, .128)):
        pv, pt = HD.torus((.0345 + .003 * np.sin(i * 2), -.012 - .002 * np.cos(i * 3), zz), (.05 * np.sin(i), .06 * np.cos(i * 2), 1), .0400, .0021, 72, 12); kids.append(K.mesh('bg', np.asarray(pv) * 10, pt, gd if i in (0, 3) else gm))
    sl = K.pbr('sleeve', K.lin('#7d1f2b'), .9, sheen=.4)[0]
    for q0, q1, r0, r1 in (((.035, -.012, .185), (.032, -.012, .27), .055, .062), ((.032, -.012, .27), (.03, -.012, .62), .062, .082)): pv, pt = HD.tube(q0, q1, r0, r1, 40); kids.append(K.mesh('sl', np.asarray(pv) * 10, pt, sl))
    bpy.context.view_layer.objects.active = ob; w = ob.modifiers.new('w', 'WELD'); w.merge_threshold = .004; su = ob.modifiers.new('s', 'SUBSURF'); su.levels = su.render_levels = 1
    tips = np.array([tip(f + '-tip') for f in HD.FG]).mean(0) * 10; pass
    ob.matrix_world = Matrix.Translation((-.20, -.22, 2.05)) @ Matrix.Rotation(math.radians(-44), 4, 'Z') @ Matrix.Rotation(math.radians(62), 4, 'Y') @ Matrix.Translation(-Vector(tips * .55))
    for kd in kids: kd.matrix_world = ob.matrix_world.copy()
# ---- camera on the bottom, looking up
cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); sc.collection.objects.link(co); co.location = (0, 0, .10); co.rotation_euler = (math.pi, 0, 0); cd.sensor_fit = 'HORIZONTAL'; cd.angle_x = math.radians(60); cd.shift_y = -.24; cd.clip_start = .01; sc.camera = co
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.samples = spp; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03; cy.use_denoising = True; cy.max_bounces = 7; cy.diffuse_bounces = 3; cy.glossy_bounces = 6; cy.sample_clamp_indirect = 4; cy.device = 'CPU'
sc.render.resolution_x = W; sc.render.resolution_y = W * 16 // 9; sc.render.resolution_percentage = 100; sc.view_settings.exposure = float(os.environ.get('EV', 0)); sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception as ex: print(ex)
sc.render.filepath = out; sc.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
