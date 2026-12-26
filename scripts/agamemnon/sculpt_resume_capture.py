"""Finish missing diagnostic PNGs from an existing frozen source blend.

Open the blend on Blender's command line, then run this script. No geometry or
saved blend is changed; already captured images are never overwritten.
"""
import sys
sys.dont_write_bytecode=True
import json
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from sculpt import point_at

out=Path(bpy.data.filepath).parent
inventory=json.loads((out/'sculpt-inventory.json').read_text())
scene=bpy.context.scene
camera=scene.camera
objects=[o for o in scene.objects if o.type=='MESH' and 'semantic_part' in o]
original_y=scene.render.resolution_y
scene.render.resolution_y=scene.render.resolution_x
camera.data.type='ORTHO'
views=[('helmet-front','helmet',(.10,-1,.15),.72),
       ('helmet-profile','helmet',(1,-.15,.08),.72),
       ('sword-hand','swordHand',(.18,-1,.30),.26),
       ('shield-hand','shieldHand',(-.91,.385,.22),.28),
       ('shield-reverse','shield',(-.91,.385,.14),1.10),
       ('feet','feet',(.32,-1,.35),.63),
       ('cloak-rear','cloak',(0,1,.12),1.85)]
written=[]
for name,part,direction,scale in views:
    variants=[False,True] if name in ('shield-hand','shield-reverse') else [False]
    points=[o.matrix_world@v.co for o in objects if o['semantic_part']==part for v in o.data.vertices]
    lo=Vector(tuple(min(p[i] for p in points) for i in range(3)))
    hi=Vector(tuple(max(p[i] for p in points) for i in range(3)))
    target=(lo+hi)*.5
    camera.location=target+Vector(direction).normalized()*4
    camera.data.ortho_scale=scale;point_at(camera,target)
    for isolated in variants:
        filename='inspection-'+name+('-isolated' if isolated else '')+'.png'
        output=out/filename
        if output.exists():continue
        visible={o:o.hide_render for o in objects}
        if isolated:
            for o in objects:o.hide_render=o['semantic_part'] not in ('shield','shieldHand','shieldArm')
        scene.render.filepath=str(output)
        bpy.ops.render.render(write_still=True)
        for o,hidden in visible.items():o.hide_render=hidden
        written.append(filename)
scene.render.resolution_y=original_y
camera.data.type='PERSP'
camera.location=inventory['camera']['position']
camera.data.lens=inventory['camera']['lens']
point_at(camera,inventory['camera']['target'])
if not (out/'material-reference.png').exists():
    scene.view_layers[0].material_override=None
    scene.render.filepath=str(out/'material-reference.png')
    bpy.ops.render.render(write_still=True)
    written.append('material-reference.png')
print('FROZEN_CAPTURE_COMPLETED '+json.dumps(written))
