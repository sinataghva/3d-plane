"""Bake distant, rigid display aircraft from the current Blender exports."""
import bpy
import numpy as np
from pathlib import Path
base=Path(__file__).resolve().parents[2]/'public'
for name in ['f5','alpha','atlas']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(base/'aircraft'/(name+'.glb')))
    objects=[]
    textures={}
    paint=bpy.data.materials.new('Distant paint')
    paint.use_nodes=True
    attr=paint.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Paint'
    paint.node_tree.links.new(attr.outputs[0],paint.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    bpy.ops.object.select_all(action='DESELECT')
    for o in list(bpy.context.scene.objects):
        if o.type!='MESH':continue
        objects.append(o)
        o.select_set(True)
        transform=o.matrix_world.copy()
        o.parent=None
        o.matrix_world=transform
        g=o.data=o.data.copy()
        count=len(g.loops)
        colors=np.ones((count,4),dtype='f')
        for layer in g.color_attributes:
            if layer.domain=='POINT':
                raw=np.empty((len(g.vertices),4),dtype='f')
                layer.data.foreach_get('color',raw.ravel())
                colors*=raw[[l.vertex_index for l in g.loops]]
            elif layer.domain=='CORNER':layer.data.foreach_get('color',colors.ravel())
        for j,m in enumerate(g.materials):
            if not m or not m.node_tree:continue
            shader=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
            if not shader:continue
            mask=np.array([i for p in g.polygons if p.material_index==j for i in p.loop_indices],dtype=int)
            pin=shader.inputs['Base Color']
            if not pin.is_linked:colors[mask]*=list(pin.default_value)
            elif g.uv_layers.active:
                tex=next((n.image for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image and n.image.colorspace_settings.name=='sRGB'),None)
                if tex:
                    w,h=tex.size
                    if tex.name not in textures:
                        a=np.empty((h,w,4),dtype='f')
                        tex.pixels.foreach_get(a.ravel())
                        textures[tex.name]=a
                    uv=np.empty((count,2),dtype='f')
                    g.uv_layers.active.data.foreach_get('uv',uv.ravel())
                    x,y=(uv[mask]*[w,h]).astype(int).T
                    colors[mask]*=textures[tex.name][y%h,x%w]
        colors[:,3]=1
        while g.color_attributes:g.color_attributes.remove(g.color_attributes[0])
        while g.uv_layers:g.uv_layers.remove(g.uv_layers[0])
        g.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='CORNER').data.foreach_set('color',colors.ravel())
        g.materials.clear()
        g.materials.append(paint)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join()
    obj=objects[0]
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    mod=obj.modifiers.new('Distance','DECIMATE')
    mod.ratio=min(.32,5600/max(1,len(obj.data.polygons)))
    bpy.ops.export_scene.gltf(filepath=str(base/'scenery'/(name+'-far.glb')),export_format='GLB',use_selection=True,export_animations=False,export_apply=True)
