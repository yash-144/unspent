import bpy,json,sys,math
from mathutils import Vector
out,res,tilt=sys.argv[sys.argv.index('--')+1:][:3]; tilt=float(tilt)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def lin(h): 
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; return [x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4 for x in c]+[1]
def mat(n,h,r):
    m=bpy.data.materials.new(n); m.use_nodes=True
    b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=lin(h); b.inputs['Roughness'].default_value=r
    return m
sh=json.load(open('shape.json')); root=bpy.data.objects.new('root',None); sc.collection.objects.link(root)
for n,h in(('body','#dfc6fb'),('tip','#ffe278')):
    p=sh[n]; q=[p[0]]
    for a in p[1:]:
        if math.dist(a,q[-1])>1.2: q.append(a)
    if math.dist(q[0],q[-1])<1.2: q.pop()
    c=bpy.data.curves.new(n,'CURVE'); c.dimensions='2D'; c.fill_mode='BOTH'
    sp=c.splines.new('POLY'); sp.points.add(len(q)-1); sp.use_cyclic_u=True
    for pt,(x,y) in zip(sp.points,q): pt.co=(x/100,y/100,0,1)
    c.extrude=.13; c.bevel_depth=.06; c.bevel_resolution=10; c.offset=-.06
    o=bpy.data.objects.new(n,c); sc.collection.objects.link(o); o.parent=root; o.data.materials.append(mat(n,h,.5)); o.location.z=.42
root.rotation_euler=(math.radians(-tilt),math.radians(tilt*.7),0)
bpy.ops.mesh.primitive_plane_add(size=200); bpy.context.object.data.materials.append(mat('bg','#351337',.9)); bpy.context.object.is_shadow_catcher=True; sc.render.film_transparent=True
cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); sc.collection.objects.link(cam); cam.location=(0,0,20); cd.type='ORTHO'; cd.ortho_scale=5.12; sc.camera=cam
def area(loc,size,e):
    l=bpy.data.lights.new('a','AREA'); l.size=size; l.energy=e; o=bpy.data.objects.new('a',l); o.location=loc
    o.rotation_euler=(Vector((0,0,0))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((-5,6,7),5,700); area((6,-3,8),8,150)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True
bg=next(x for x in w.node_tree.nodes if x.type=='BACKGROUND'); bg.inputs[0].default_value=(1,1,1,1); bg.inputs[1].default_value=.5
sc.render.engine='CYCLES'; sc.cycles.samples=64; sc.cycles.use_denoising=True
sc.view_settings.view_transform='Standard'; sc.render.resolution_x=sc.render.resolution_y=int(res)
sc.render.filepath=out; bpy.ops.render.render(write_still=True)
