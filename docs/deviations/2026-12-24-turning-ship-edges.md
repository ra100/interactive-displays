# Deviation: the turning ship view draws the model's edges with hidden lines removed

## Date
2026-12-24

## Original Plan
The ship schematic's turning view (`view: "turn"`, see `2026-10-17-ship-schematic.md`) was a lines plan:
stations, waterlines and buttocks cut through the hull, projected in SVG, with the loops on the far side drawn
fainter. Ship data was budgeted at about 200 KB per class.

## What Changed
1. **Data.** `sections` (the lines plan) is replaced by `turn`: the feature edges of the line-art objects in three
   dimensions (creases sharper than 40° and open borders), each segment with the normals of the two faces that
   meet along it, and a closed shell of the hull of about 2,400 triangles. Both are packed into strings of
   zigzag integers, five bits a character. `tools/ships/blender_turn.py` traces the edges; `build.py` makes the
   shell (marching cubes on the depth hull, then quadric decimation with `fast-simplification`) and packs both.
   The `sections` entry of a ship config is gone.
2. **Drawing.** Each frame the shell is drawn into a 160-column depth buffer, and each edge is split into short
   pieces that are bright where one of its faces turns towards the viewer and the shell does not hide it, faint
   otherwise. The edges go on a canvas under the SVG (markers, labels, shield rings and conduits stay SVG); the
   theme's stroke for them is read from the `hull-near` and `hull-far` paths, so themes still style them in CSS.
3. **Tools.** `blender_lineart.py` allows scripts to run, since `bpy` 5.3 skips Freestyle style modules
   otherwise. `preview.py` draws the turning edges.

## Justification
The lines plan read as a wire cage, not as the ship. The model's own edges with hidden lines removed look like the
flat views turned in space and are recognisable at every angle. About 7,000 edge segments change every frame, so a
canvas avoids rebuilding and re-parsing 150 KB of SVG path data 20 times a second.

## Impact
`norway.json` grows from 180 KB to 270 KB (55 KB to 117 KB compressed), so the display bundle grows by about
60 KB compressed; the skill's size target is now 300 KB a class. A frame of the turning view takes a few
milliseconds of script. Saved screens are unchanged: the widget's props are the same.
