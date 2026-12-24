"""The feature edges of the line-art objects in three dimensions, for the turning view: creases sharper than
`CREASE_DEGREES` and open borders, chained and simplified, each segment with the normals of the two faces that
meet along it (the view draws a segment only while one of them faces the viewer). Runs with the `bpy` module:

    python blender_turn.py model.blend norway.config.json out/

Writes out/turn.json in Blender coordinates; build.py moves it into the ship frame.
"""

import json
import math
import os
import sys

import bpy  # noqa: I001 (bpy first: it makes bmesh importable)
import bmesh
from mathutils import Vector

CREASE_DEGREES = 40  # faces meeting at more than this make an edge
SIMPLIFY = 0.6  # metres a simplified chain may stray from the edges it stands for
SHORTEST = 6.0  # metres; shorter chains are dropped

blend, config_path, out = sys.argv[1:4]
config = json.load(open(config_path))
os.makedirs(out, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend, load_ui=False)
depsgraph = bpy.context.evaluated_depsgraph_get()


def joined(names):
    """World-space bmesh of objects with their modifiers applied, close vertices merged."""
    result = bmesh.new()
    for name in names:
        source = bpy.data.objects[name]
        evaluated = source.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        mesh.transform(source.matrix_world)
        result.from_mesh(mesh)
        evaluated.to_mesh_clear()
    bmesh.ops.remove_doubles(result, verts=result.verts, dist=0.02)
    result.normal_update()
    return result


def simplify(points, tolerance):
    """Douglas-Peucker on 3D points; returns the indices kept."""
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        a, b = points[first], points[last]
        ab = b - a
        span = ab.length_squared
        worst, at = -1.0, first
        for index in range(first + 1, last):
            p = points[index] - a
            d = (p - ab * (p.dot(ab) / span)).length if span > 1e-12 else p.length
            if d > worst:
                worst, at = d, index
        if worst > tolerance:
            keep.add(at)
            stack += [(first, at), (at, last)]
    return sorted(keep)


def normals(edge):
    """The normals of the faces either side of an edge; an open border repeats its one face."""
    faces = [face.normal for face in edge.link_faces if face.normal.length > 0.5]
    if not faces:
        return Vector((0, 0, 1)), Vector((0, 0, -1))
    if len(faces) == 1:
        return faces[0], faces[0]
    return faces[0], faces[1]


def feature_chains(names):
    mesh = joined(names)
    crease = math.radians(CREASE_DEGREES)
    selected = set()
    for edge in mesh.edges:
        faces = edge.link_faces
        if len(faces) != 2:
            if len(faces) == 1:
                selected.add(edge)
        elif faces[0].normal.length > 0.5 and faces[1].normal.length > 0.5 and faces[0].normal.angle(faces[1].normal, 0) > crease:
            selected.add(edge)
    around = {}
    for edge in selected:
        for vertex in edge.verts:
            around.setdefault(vertex, []).append(edge)
    used = set()

    def walk(vertex, edge):
        points, edges = [vertex.co.copy()], []
        while True:
            used.add(edge)
            edges.append(edge)
            vertex = edge.other_vert(vertex)
            points.append(vertex.co.copy())
            onward = [other for other in around[vertex] if other not in used]
            if len(around[vertex]) != 2 or not onward:
                return points, edges
            edge = onward[0]

    chains = []
    for vertex, edges in around.items():
        if len(edges) != 2:
            chains += [walk(vertex, edge) for edge in edges if edge not in used]
    chains += [walk(edge.verts[0], edge) for edge in selected if edge not in used]

    result = []
    for points, edges in chains:
        if sum((points[i + 1] - points[i]).length for i in range(len(points) - 1)) < SHORTEST:
            continue
        kept = simplify(points, SIMPLIFY)
        segments = []
        for first, last in zip(kept, kept[1:]):
            # A simplified segment takes the normals of the edge at its middle.
            middle = edges[(first + last - 1) // 2]
            n1, n2 = normals(middle)
            segments.append([list(n1), list(n2)])
        result.append({"points": [list(points[i]) for i in kept], "normals": segments})
    mesh.free()
    return result


edges = feature_chains(config["lineart"])
print("edges", len(edges), "chains,", sum(len(chain["normals"]) for chain in edges), "segments")
json.dump({"edges": edges}, open(os.path.join(out, "turn.json"), "w"))
