# Deviation: countdowns and the change log

## Date
2026-12-24

## Original Plan
The plan has `countdown` as a format of the clock signal and widget with a fixed `target` time, and an audit log of who
changed what (editor, operator, generator, AI) without saying how they are told apart.

## What Changed
1. **A countdown is its own shared signal and widget**, with a length and commands instead of a target time. The server counts and every display follows it.
2. **Zero can run a cue** (`atZero`), so anything a cue can do can happen at zero. It does nothing in blackout.
3. **After a restart a countdown comes back held** at the time that was left.
4. **The change log names tools and displays, not people**: Operator, Editor, AI, Script, a display, or "By itself".
5. **It is capped at 500 entries per show**, merges repeats within a minute, and is left out of show copies and files.

## Justification
- A take starts when the director says so, not at a time of day.
- One count on the server keeps every display on the same second and lets cues, buttons and AI use one mechanism.
- Zero reached during a restart nobody was watching must not blow up the ship.
- There are no user accounts, only one shared token, so a person's name would be a guess. The tool's name comes from a
  header, which is fine for a crew looking back but is not proof of who did something.
- A log belongs to the server it happened on; a show file is handed to others.

## Impact
- New `activity.json` in each show's folder, and `countdowns` in the overview and in cues. Both are additive;
  `PROTOCOL_VERSION` is unchanged.
