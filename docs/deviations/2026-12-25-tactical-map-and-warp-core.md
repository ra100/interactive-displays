# Deviation: tactical map, warp core close-up and ready room

## Date
2026-12-25

## Original Plan
The plan's catalog has no strategic map and draws the warp core as a small pulsing column. A content pack's vocabulary holds
words, codes and phrases.

## What Changed
1. **`tactical-map` widget**: held space with borders, a neutral zone, systems, fleets and a war plan (none, advance,
   incursion) with live progress. Borders are worked out from the node id and the names of the powers are props.
2. **`warp-core` widget**: a close-up beside the existing `reactor`, with live level and containment.
3. Both are laid out in pixels for their measured box (`useBox`), not in a fixed drawing that is scaled.
4. **Packs may name `powers` and `places`** in their vocabulary. Three Starship sections: tactical map, warp core, ready room.

## Justification
R asked for a ready room, a warp core and a tactical map with factions, borders and war plans. A fixed drawing would leave blank
space beside it on a wide panel.

## Impact
Existing documents stay valid. Generated Tactical and Engineering screens and the corvette's Sensors may show the new widgets, so
some seeds give a different screen than before.
