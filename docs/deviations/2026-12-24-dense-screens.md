# Deviation: denser screens, science and medical widgets, dividers

## Date
2026-12-24

## Original Plan
The plan's catalog has general widgets, and separators are theme decor (elbows, bars). Generated screens hold two to
five panels built from a few large readings each. Content packs describe systems by their readings and buttons only.

## What Changed
1. **Ten widgets**: `readout-list` and `divider`, and two new categories, `medical` (vital-signs, body-scan) and `science`
   (dna-helix, molecule, field-map, spectrogram, star-system), plus `sensor-sweep` among the scans.
2. **`divider` is a widget, not decor**, so it exists in every theme and survives a change of look. It takes the
   thickness its shape needs whatever its weight, and stands up in a tall box.
3. **`s-curve` archetype** (title, aside, nav, main, status), drawn by all four themes. Its aside, like the split's, stays
   as designed on a portrait display because it lies across the screen either way.
4. **Content packs**: recipes list `readings` for small print; new parts `readouts` and `divider`; any part can carry
   `from` (the density it appears at); new sections (astrometrics, laboratory, corvette medbay).
5. **Density**: normal screens now have up to four panels and two side panels, dense ones six and three, with a divider
   between the rows of the main area.
6. **Sparklines zoom** in on the range they cover instead of drawing the full scale, with a filled area and a grid.

## Justification
R asked for less blank space, more readouts, science and medical data, scans and more kinds of separator, the S-shape
among them. On 80 to 100 inch 4K panels the old layouts left large black areas around a few big numbers.

## Impact
Existing screens keep working. The same seed gives a different generated screen than before; screens already made keep
their content until regenerated. A sparkline shows shape rather than absolute level; use a gauge where level matters.
