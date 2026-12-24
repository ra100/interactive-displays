# Deviation: several shows, show files and timed cues

## Date
2026-12-24

## Original Plan
Goal G2 and section 14 ask for shows as folders and "export/import a whole show as one `.zip` (show + screens +
library + assets)", without saying how a server moves between shows. The Phase 2 guide left "switching between shows"
for later. Section 12.3 wants a cue list that covers "scripted sequences"; the Phase 6 deviation left out timed
auto-follow.

## What Changed
1. **Switching happens in the running server**, from the editor's Shows dialog, without a restart. Displays keep their
   connection and get a new snapshot.
2. **A show file also holds revision history and published copies**, not runtime state or the trash.
3. **An import is always a new show.** It never replaces one with the same id and never goes on the displays by
   itself. The AI switches are off in it.
4. **Deleting a show moves it to `shows/.trash/`.**
5. **Timed cues** are a `follow` time on a cue: seconds until the next one runs. Blackout, Hold, GO and Back to top all
   stop the wait. A pending wait is not kept across a restart.
6. **Not included:** MCP tools for shows, and merging parts of one show into another.

## Justification
- Restarting a server on set to change shows would blank the operator console and depends on shell access.
- History and published copies make a restored backup behave exactly like the original.
- Import that overwrites is the one way to lose a show with a wrong click; a copy can be deleted afterwards.
- A file from elsewhere should not decide what AI may do on this server.
- Blackout is the panic button, so nothing timed may undo it.

## Impact
- `yazl` and `yauzl` are new server dependencies: Node has no zip support, and both stream, so shows with large videos
  need no extra memory.
- Assets are looked up in the active show per request instead of from a fixed folder.
- The data directory format and `PROTOCOL_VERSION` are unchanged; `follow` in cues and the overview is additive.
