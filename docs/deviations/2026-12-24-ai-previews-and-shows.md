# Deviation: AI previews and show tools

## Date
2026-12-24

## Original Plan
Section 11 lists `render_preview(screenId, profile, state)` giving a PNG from headless Chromium in an optional `-full`
image. Phase 5 left it out. The plan has no MCP tools for shows.

## What Changed
1. **`render_preview` also takes** a node for a close-up, a display's size, another theme or variant, and the
   published copy. Of the profile it takes the display shape only.
2. **Any installed Chrome or Chromium works**, not only the Docker image. The larger image is the `full` build target,
   chosen with `DISPLAYS_TARGET=full`; no `-full` tag is published.
3. **The app draws the picture** on its own `/preview` page from a snapshot the server puts there, so a change nobody
   has saved can be drawn.
4. **Fill with AI can look too**, with a `see` tool, when the server has a browser.
5. **New show tools:** `list_shows`, `create_show`, `switch_show` and `delete_show`. The last two need **AI may run the
   show**. Import and export stay in the editor; `list_shows` gives download addresses.

## Justification
- Small print cannot be read in a picture of a whole 4K screen, so close-ups matter more than exact profiles.
- Starting or copying a show changes nothing on the displays, like creating a screen. Switching changes all of them.
- Files do not fit in MCP tool calls.

## Impact
- `playwright-core` is a new server dependency. It is loaded on first use and downloads no browser.
- The browser tries its sandbox first and runs without it where the container forbids that. It only opens this server's
  page, and requests to any other address are blocked.
- Fill with AI uses somewhat more tokens when it looks.
