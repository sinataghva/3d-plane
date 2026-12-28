"""Bake the Mistral studio pilot into airframe-local glTF fragments.

blender -b --factory-startup --python-exit-code 1 -P scripts/aircraft/rafalePilot.py -- Mistral.blend output
No modelling change to the original .blend. The three shared finishes are vertex
coloured. Only the Gulf variant carries the two embroidered sleeve identifiers.
"""
from pathlib import Path
import re
import sys

import bmesh
import bpy
from mathutils import Vector

HEAD = Vector((3.46, 0, 2.46))
# Per-part caps. Omit stitch geometry, fastener threads, lower body and the
# studio-only return bevels on the underside of the shell.
LIMITS = {
    "LA | helmet shell": 1840, "Liner": 284, "Shroud": 166,
    "Smoked flight visor": 1140, "Brow shroud": 1080,
    "Recess | crown slot": 64, "Receiver": 48, "Cable keeper": 12,
    "Tricolore": 28, "Visor clutch": 52, "Bayonet cover": 148,
    "Mask anchor": 12, "Receiver jaw": 12, "Face cup": 440,
    "Chin seal": 120, "Bridge": 100, "Adjustable web": 40,
    "Buckle": 12, "Buckle recess": 12, "Buckle roller": 12,
    "Snap": 32, "Button": 32, "Regulator": 58, "Feed collar": 58,
    "Loom keeper": 58, "Tenue · Combinaison": 426, "Tenue · Plastron": 488,
    "Tenue · Cagoule": 250, "Tenue · Col montant": 280, "Tenue · Brassière": 636,
    "Tenue · Bretelles": 510, "Tenue · Bouclerie": 240, "Tenue · Fermeture": 90,
    "Sleeve • flight coverall": 1170, "01.007 • patch": 190, "Mistral • name": 86,
    "Utility pocket": 98, "Flight glove • palm": 90,
}
# The display aircraft keeps its original porcelain shell and gold restraints.
DISPLAY_COLOURS = {
    "Cloud grey satin enamel": (.855, .855, .81),
    "Smoke | iridium": (.007, .032, .066),
    "Tenue · Harnais": (.63, .39, .09),
    "Tenue · Sanglage": (.48, .29, .064),
    "Regulator | grey": (.079, .094, .065),
}
BADGES = {"01.007 • patch": ("Provence", 128, 128), "Mistral • name": ("Mistral", 128, 32)}


def reduce_parts():
    parts = []
    for obj in sorted(bpy.context.scene.objects, key=lambda o: o.name):
        kind = re.sub(r"\.\d{3}$", "", obj.name)
        if kind not in LIMITS:
            continue
        if kind == "Visor clutch" and int(obj.name.partition(".")[2] or 0) % 8 not in (0, 2, 4, 5):
            continue
        if max((obj.matrix_world @ Vector(v)).z for v in obj.bound_box) < -.408:
            continue
        obj.modifiers.clear()
        # Film spheres have a pole vertex per meridian. Weld them before
        # reducing, otherwise edge collapse can pull the liner outside.
        if kind in {"Liner", "Shroud", "Bridge", "Chin seal", "Bayonet cover"}:
            mesh = bmesh.new()
            mesh.from_mesh(obj.data)
            bmesh.ops.remove_doubles(mesh, verts=mesh.verts[:], dist=1e-6)
            mesh.to_mesh(obj.data)
            mesh.free()
        obj.data.calc_loop_triangles()
        ratio = LIMITS[kind] / len(obj.data.loop_triangles)
        if ratio < 1:
            obj.modifiers.new("Flight", "DECIMATE").ratio = ratio
        parts.append((obj, kind))
    return parts


class Finish:
    def __init__(self, title, metal, rough, image=None):
        self.title = "Pilot " + title
        self.positions, self.faces, self.smooth = [], [], []
        self.colours, self.uv = [], []
        self.material = bpy.data.materials.new(self.title)
        if not self.material.node_tree:
            self.material.use_nodes = True
        tree = self.material.node_tree
        bs = tree.nodes.get("Principled BSDF")
        bs.inputs["Metallic"].default_value = metal
        bs.inputs["Roughness"].default_value = rough
        if image:
            node = tree.nodes.new("ShaderNodeTexImage")
            node.image = image
            node.extension = "EXTEND"
        else:
            node = tree.nodes.new("ShaderNodeVertexColor")
            node.layer_name = "COLOR_0"
        tree.links.new(node.outputs["Color"], bs.inputs["Base Color"])

    def append(self, obj, kind, rgb):
        mesh = obj.data
        index = {}
        vertices = [obj.matrix_world @ v.co for v in mesh.vertices]
        # Retain clearance of thin graphics above their faceted base.
        for point in vertices:
            if kind == "Tricolore":
                point.y *= 1.016
            elif kind in BADGES:
                point.y += .0015
            elif kind == "Recess | crown slot":
                point *= 1.012
        # Small hardware may collapse to duplicate faces during decimation.
        seen = set()
        cutoff = -.51 if kind == "Sleeve • flight coverall" else -.408
        for face in mesh.polygons:
            key = tuple(sorted(face.vertices))
            if key in seen or all(vertices[i].z < cutoff for i in key):
                continue
            seen.add(key)
            mapped = []
            for i in face.vertices:
                if i not in index:
                    index[i] = len(self.positions)
                    self.positions.append(vertices[i] + HEAD)
                    self.colours.append((*rgb, 1))
                mapped.append(index[i])
            self.faces.append(mapped)
            self.smooth.append(face.use_smooth)
            if kind in BADGES:
                self.uv.extend(tuple(mesh.uv_layers.active.data[i].uv) for i in face.loop_indices)

    def hose(self, obj):
        # The source has 40 samples per ring and 12 rings per corrugation.
        # Keep the crests and troughs so the ribbed silhouette stays intact.
        base = len(self.positions)
        for row in range(0, 481, 6):
            for col in range(0, 40, 4):
                p = obj.matrix_world @ obj.data.vertices[40 * row + col].co
                self.positions.append(HEAD + p)
                self.colours.append((.023, .028, .033, 1) if row % 12 == 0 else (.006, .007, .009, 1))
                if row:
                    i = base + (row // 6) * 10
                    a, b = i + col // 4, i + (col // 4 + 1) % 10
                    self.faces.append((a - 10, b - 10, b, a))
                    self.smooth.append(True)

    def emit(self):
        mesh = bpy.data.meshes.new(self.title)
        mesh.from_pydata(self.positions, [], self.faces)
        mesh.polygons.foreach_set("use_smooth", self.smooth)
        if self.uv:
            layer = mesh.uv_layers.new(name="Embroidery")
            for i, uv in enumerate(self.uv):
                layer.data[i].uv = uv
        else:
            layer = mesh.color_attributes.new(name="COLOR_0", type="BYTE_COLOR", domain="POINT")
            for i, colour in enumerate(self.colours):
                layer.data[i].color = colour
        mesh.materials.append(self.material)
        mesh.update()
        if mesh.validate():
            raise ValueError(f"{self.title} had invalid geometry")
        obj = bpy.data.objects.new(self.title, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj["airframe"] = "rafale"
        obj["joint"] = "Cockpit"
        obj.select_set(True)
        return obj


def bake(parts, variant, output):
    bpy.ops.object.select_all(action="DESELECT")
    shell = Finish("helmet", .2, .415)
    visor = Finish("visor", .72, .145)
    suit = Finish("harness", 0, .79)
    finishes = [shell, visor, suit]
    deps = bpy.context.evaluated_depsgraph_get()
    for part, kind in parts:
        obj = part.evaluated_get(deps)
        material = obj.data.materials[0]
        rgb = material.diffuse_color[:3]
        group = shell if part.parent.name == "Helmet" else suit
        if kind == "Smoked flight visor":
            group = visor
        if variant == "paris":
            if kind in BADGES:
                continue
            rgb = DISPLAY_COLOURS.get(material.name, rgb)
        elif kind in BADGES:
            title, w, h = BADGES[kind]
            image = next(n.image for n in material.node_tree.nodes if n.type == "TEX_IMAGE")
            image.scale(w, h)
            image.pack()
            group = Finish(title, 0, .8, image)
            finishes.append(group)
        group.append(obj, kind, rgb)
    shell.hose(bpy.data.objects["Corrugated line"])
    objects = [finish.emit() for finish in finishes]
    bpy.ops.export_scene.gltf(
        filepath=str(output / f"pilot-{variant}.glb"), use_selection=True,
        export_extras=True, export_animations=False, export_format="GLB",
        export_image_format="AUTO", export_yup=True
    )
    for obj in objects:
        mesh = obj.data
        material = mesh.materials[0]
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)
        bpy.data.materials.remove(material)


if __name__ == "__main__":
    source, output = [Path(p).resolve() for p in sys.argv[sys.argv.index("--") + 1:]]
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    parts = reduce_parts()
    for variant in ["paris", "gulf"]:
        bake(parts, variant, output)
