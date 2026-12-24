# Deviation: live list rows, ready-made screens and ship station widgets

## Date
2026-12-24

## Original Plan
A binding replaces one whole prop of a widget. The demo show is copied into an empty data directory once, and other
shows start from templates or the generator. Every inline ambient value is seeded by its own node and prop.

## What Changed
1. **Rows can be bound.** `readout-list` declares `liveRows`, and `bind` takes `rows:NAME`. A bound row gets a fourth cell
   for its level bar and no longer drifts.
2. **Ambient bindings can carry a `seed`.** The generator seeds each reading by its system and id, so every gauge and list
   row that shows it agrees.
3. **Ready-made screens.** `GET /api/ready-made` and two MCP tools offer the demo screens to any show, read from the seed
   that ships with the server. Bindings to signals the show lacks become ambient values; actions it cannot run go.
4. **Four widgets** (`transporter`, `power-flow`, `deck-plan`, `message-log`) and a transporter section.
5. **Generated screens lead with the recipe's first system** seven times out of ten, and a system's first panel favours
   its instrument.

## Justification
R asked to continue with denser screens and more kinds of them. Lists that ignored live values made dense screens
contradict themselves, and shows made earlier had no way to get new screens.

## Impact
Existing documents stay valid. The same generator seed gives a different screen than before. Shows that already exist
keep their screens; nothing is overwritten.
