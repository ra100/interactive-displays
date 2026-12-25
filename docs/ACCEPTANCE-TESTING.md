# Acceptance testing

Manual checks for each phase of the v2 rebuild. Automated coverage runs in CI (`pnpm test`, `pnpm test:e2e`,
Docker smoke test); these steps are for a person with real displays.

Report problems or ideas as a GitHub issue (label `v2`) or in the project thread, with the display type,
browser, the URL you opened and a photo or screenshot if possible.

## HTTPS and displays that start without the server (optional)

A show runs on plain HTTP without any of this. Quick check of that default: disconnect the set's router from the internet, open
`http://<server-ip>:3010/d/test`, `/operator` and `/builder`, and switch to red alert.

### Setup

Follow [https.md](https.md) with your domain, then open two displays at `https://<domain>/d/engineering-1` and
`https://<domain>/d/viewscreen-1`. Without a domain, checks 2 to 6 also work in a browser on the server itself, at
`http://localhost:3010`.

### Checks

1. **Certificate.** The padlock shows a valid Let's Encrypt certificate. `http://<domain>/d` goes to HTTPS, and QR codes on
   `/operator` carry the domain.
2. **Reload without the server.** `docker compose stop displays`, then reload both displays. Each comes back with its screen
   and a `RECONNECTING` badge, and the viewscreen's video plays.
3. **Power cycle.** Switch a display off and on, still without the server. Same result.
4. **State.** Start the server, go to red alert, stop it and reload a display: it comes back in red alert.
5. **No late presses.** Without the server, press a button that changes the show state. Start the server: the state does not change.
6. **Return.** `docker compose start displays`: the badge goes within a few seconds and cues work again.
7. **Network.** Unplug the network from a display instead of stopping the server, and repeat check 2.

### Known limitations

- Buttons that open another screen need the server.
- Shared values and countdowns stand still without the server.
- A display must have been open once over HTTPS, for a few seconds, before it can start by itself.

## Tactical map, warp core and ready room

### Setup

Add the screens to your show with **New screen**, **Or add a finished screen** (a new data directory has them). Open a 4K
display, `/operator` and `/builder`.

### Checks

1. **Tactical map.** Six powers with borders, the hatched neutral zone and named systems. Three of our fleets follow their
   arrows into the opponent's space over a minute or so, then back. No name covers another.
2. **Red alert on the tactical map.** The plan turns into an incursion: the opponent's groups come at us and five of our systems
   pulse. The powers and systems stay where they were.
3. **Warp core.** Pulses run from both injectors to the crystal and plasma leaves on both sides. *Core output* on the operator page
   sets the pace. In red alert the containment field breaks up, and the close-up and the Containment panel agree.
4. **Ready room.** Warp, hull, shields and core output follow the show. *Tactical map* and *Warp core* open those screens,
   as does *Warp core* on Main engineering.
5. **Your own map.** In the editor select the map: change **Factions**, **Systems**, **War plan**, **Fleets** and
   **Contested**, and link **Progress** to an operator slider to move the fleets by hand.
6. **Generate.** *Tactical map*, *Warp core* and *Ready room* are in the list of sections.
7. **Looks.** Switch to Holo HUD and Terminal; turn a display to portrait.

### Known limitations

- Borders come from the part's id, so a copy of the map gets other borders. They cannot be drawn by hand.
- A small map leaves out systems that do not fit; under about 180 by 120 pixels it names only the powers.

## Ship stations, live lists and finished screens

### Setup

Any show will do; a new one (empty data directory) also has the new demo screens. Open a 4K display, `/operator` and
`/builder`.

### Checks

1. **Finished screens.** In `/builder` press **New screen** and scroll to **Or add a finished screen**. Pick
   *Transporter room*: name and id fill in. Press **Create and edit**, publish it and put it on a display. In a show
   without the demo signals the readings still move.
2. **New screens.** Look at *Transporter room*, *Security office* and *Communications*: people form and fade on the
   pads, crew walk the corridors of deck 8, energy runs along the relay lines, and the logs keep scrolling.
3. **Refilled screens.** *Bridge operations*, *Main engineering*, *Operations*, *Tactical*, *Long range sensors* and
   *Ship schematic* (new data directory) have no large black areas left, and their buttons do what they did.
4. **States.** Red alert on *Security office*: three contacts turn into intruders, sections seal, urgent lines top the
   log. *Damaged* on *Main engineering*: three loads lose power and read OFF.
5. **Live lists.** On *Bridge operations*, Core output in the small list follows the same value as Main engineering.
   In the editor select a **Readout list**, open **Live value**, choose a row under **Make a row live**, and link it to
   Shields: moving the operator's slider moves the row and its bar. The other rows drift as before.
6. **Generate.** Generate *Transporter room* and *Security* a few times: most takes lead with the pads or the deck plan.
   A reading that shows in several panels has the same value in all of them.
7. **Looks.** Switch to Holo HUD and Terminal; the new widgets follow.

### Known limitations

- Finished screens that need uploaded files (*Viewscreen*) are not offered.
- Buttons on a finished screen that go to a screen this show does not have do nothing until you add it; the editor
  warns about them.
- Renaming a row that follows a live value stops it from following; the inspector shows it as *no such row*.
- An existing show keeps its own older demo screens. Add the refilled one as a finished screen under a new id.

## Denser screens, science and medical

### Setup

Start with an empty data directory to get the new demo screens (in an existing show, add them with **New
screen**). Open a 4K display, `/operator` and `/builder`.

### Checks

1. **New demo screens.** Put *Sickbay*, *Stellar cartography* and *Science laboratory* on a display. Each is full of
   readings, scans and separators; nothing overlaps or is cut off. The S-curve on the first two runs down the left,
   across, and down into the navigation on the right.
2. **States.** Red alert on *Sickbay*: the heart rate climbs, more of the body scan is marked as injured, and some rows
   in the lists turn red and flash.
3. **Looks.** Switch the show to Holo HUD and then Terminal: the S-curve becomes a thin line with cut corners, then a
   double rule with square corners; dividers follow.
4. **Generate.** In `/builder` press **Generate** and try *Medical*, *Laboratory* and *Astrometrics* at Normal and Dense.
   Dense screens have six panels with lists in most of them. Try the *Patrol corvette* pack's *Medbay* too.
5. **Dividers.** In the editor add a **Divider** between two panels and go through its shapes; tick **Flip**. Put one
   in a row: it stands up.
6. **Readout list.** Add one, edit its rows, and make the panel narrower: reference numbers go first, then the bars.
7. **Portrait.** Turn a display showing *Sickbay*: the navigation becomes a band and the panels stack.

### Known limitations

- Readings in a list drift around the values you typed unless you make a row live.
- Long names in narrow lists are cut with an ellipsis.

## AI sees screens and manages shows

### Setup

Run the server on a machine with Chrome or Chromium installed. With Docker, put `DISPLAYS_TARGET=full` in `.env` and
run `docker compose up -d --build`. Connect an MCP client (see README, AI and MCP) and open `/operator` and one display.

### Checks

1. **Look.** Ask "show me the engineering screen and tell me what looks wrong". It gets a picture and talks about what
   is really on it. The displays do not change, and the operator console shows no extra display.
2. **Edit and look again.** Ask it to fill the empty part of that screen and check the result. It edits, looks, and
   corrects itself. The draft follows live in `/builder`; displays wait for Publish.
3. **Other conditions.** Ask how the screen looks in red alert, in the Holo HUD, or on a portrait panel.
4. **Fill with AI.** With `ANTHROPIC_API_KEY` set, use Fill with AI in the editor. It can now look at its own proposal
   before you see it.
5. **Shows.** Ask which shows there are, then for a copy of this one called *Night shoot*. It appears under **Shows** in
   `/builder` and the displays do not change.
6. **Switching.** Ask it to switch to *Night shoot*: refused. Turn on **AI may run the show** in `/operator` and ask
   again: every display switches. Ask it to delete the show that is running: refused.
7. **No browser.** On a server without one (the standard Docker image) ask for a picture: it says what to install.

### Known limitations

- The first picture takes a few seconds while the browser starts; later ones about a second.
- Moving parts are frozen in a picture, and a video may show only its first frame or poster.
- In another state, shared values stay what they are now.
- AI works on the running show only; to edit another one it has to switch to it.

## Countdowns and the change log

### Setup

Start the server with the demo show. Open `/builder`, `/operator` and `/d/engineering-1`.

### Checks

1. **Make a countdown.** In `/builder` open **Signals** and press **Add signal**. Name it *Auto-destruct*, set
   **Value** to **Counts down**, **Seconds** to `30` and **At zero** to **Run cue: Hull breach**, then save.
2. **Show it.** Edit *Main engineering*, add a **Countdown** widget, and under Live values let its Seconds follow
   *Auto-destruct*. Publish. The display shows `00:30` and does not move yet.
3. **Run it.** In `/operator` the countdown is at the top of Live values. Press **Start**: console and display count
   together. **Hold** stops it, **Start** carries on, **Reset** goes back to `00:30`.
4. **Zero.** Let it run out. The last ten seconds pulse, and at `00:00` the show goes to Damaged by itself.
5. **Blackout wins.** Start it again and press **Blackout** before zero: the displays stay dark.
6. **From a panel.** Give a button the action **Run a countdown** with **Start**, publish, and press it on the
   display.
7. **In a cue.** Start the countdown and record a cue from what is on air. Running that cue starts the countdown from
   the top; **Back to top** resets it.
8. **What changed.** At the bottom of `/operator` press **What changed**. The steps above are listed, newest first,
   each with the tool or display it came from. A dragged slider is one line with a count.
9. **Restart** the server in the middle of a countdown: it comes back held at the time that was left, and the change
   log is still there.

### Known limitations

- The change log names the tool (Operator, Editor, AI, Script) or the display, not a person: there are no user
  accounts. It keeps the last 500 changes of each show and has no undo; use a screen's History for that.
- Generated screens do not contain countdowns.

## Several shows, show files and timed cues

### Setup

Start the server with any data directory. Open `/builder`, `/operator` and one or two displays.

### Checks

1. **Timed beat.** In the operator's cues type `3` in **Next cue after** under *Top of scene* and `5` under
   *Contact*, pressing Enter after each. Press **GO** once: Contact comes 3 seconds later and First hit 5 seconds
   after that, with a countdown next to GO. First hit has no delay, so the show then waits for GO.
2. **Taking over.** Press **Back to top** and GO again. During the countdown press **Hold**: nothing more happens
   until GO. Repeat and press GO during the countdown: the next cue runs at once and only once. Repeat and press
   **Blackout** during the countdown: the displays stay dark.
3. **Backup.** In `/builder` open **Shows** and press **Download** on the running show. The `.zip` holds
   `show.json`, `screens/`, `published/` and `assets/`.
4. **Import.** Press **Import a show file** and pick that file. A second show appears with "(imported)" in its
   name. The displays do not change. Do the same on another machine to move a show there.
5. **Switch.** Change the state and a live value, then press **Switch to** on the imported show and confirm. Every
   display, the library and the operator console change to it at once. Edit and publish a screen in it, then switch
   back: the first show has its own screens, state and values as you left them.
6. **Empty show.** Type a name and press **Create empty show**, then switch to it. Displays say NO SCREEN ASSIGNED;
   generate a screen, publish it and assign it.
7. **Restart** the server: it opens the show that ran last.
8. **Wrong file.** Import any other `.zip`, or a photo renamed to `.zip`: the dialog says why it was refused and no
   show is added.
9. **Delete.** The running show cannot be deleted. Another one can: its folder moves to `data/shows/.trash/`.

### Known limitations

- A timed cue that is waiting is dropped by a server restart; GO carries on from the last cue run.
- Show files are at most 2 GB, and 100 MB for each image or video. They hold the whole show and, like every read,
  can be downloaded without the editor token by anyone on the network.
- An imported show has both AI switches off, whatever they were in the original.
- The current state and live values are not part of a show file.

## Scripted interactions between displays

### Setup

Start the server on a fresh data directory (or copy `tactical.json` from
`packages/server/seed/shows/demo/screens/`). Open `/d/tactical-1`, `/d/viewscreen-1` and `/d/engineering-1`,
ideally on three real panels, and `/operator`. Turn sounds on in the operator's Look section to hear them.

### Checks

1. **The demo beat.** On Tactical press **Photon torpedoes**. Tactical beeps; the viewscreen's **Replay** button
   flashes and the sensor feed starts again from the top; 1.5 seconds later Engineering sounds the alert and moves
   to the master systems display. Its Back button returns it to Main engineering.
2. **Editor.** Open Tactical in the editor and select Photon torpedoes. Each action shows **Runs on** and **Wait
   (seconds)**. Change the trigger's displays and screens: the summary line under Runs on follows. The Control list
   offers only controls that do something on the screens it reaches.
3. **Build your own.** On the bridge screen give **Sensor sweep** a Play a sound action that runs on **Every other
   display**, and a Go to screen (Ship schematic) for **Displays and screens I choose** → Tactical 1 with a wait of
   2. Publish, press it on `/d/test`: every other display beeps, and Tactical moves two seconds later.
4. **Use a control elsewhere.** Add **Use a control on another display** to a button and pick a control on another
   screen (for example Engineering's Core eject). Pressing it flashes Core eject on Engineering and puts the show
   in the damaged state.
5. **Display buttons off.** In the operator console switch off display buttons. Actions that reach other displays
   do nothing; navigating this display still works. Switch them back on.
6. **Dropped beats.** Give an action a wait of 30, press it, then press **Back to top** in the operator's cues:
   the delayed action never runs.
7. **Loops.** Make two controls on two displays trigger each other: pressing one flashes each a few times and
   stops.

### Known limitations

- Delayed actions are kept in memory: a server restart drops any that have not run, and the operator console does
  not list them yet.
- The editor's Control and Video lists come from the screens the chosen displays show now; a display that will be
  on another screen later can be targeted by screen instead.
- A trigger presses a control without a value, so a slider or toggle reached this way runs only actions that set a
  fixed value.

## Ship schematic

### Setup

Start the server on a fresh data directory (or copy `schematic.json` and `tactical.json` from
`packages/server/seed/shows/demo/screens/`) and open `/operator` and a display at `/d/<id>`, ideally on a real
4K panel.

### Checks

1. **Master systems display.** Assign **Ship schematic** to a display. The port profile, dorsal and forward
   views and the turning ship all show the Norway class; each sweeps in behind a scan line when the screen
   appears; labels never overlap and are as big as the text around them.
2. **Tactical.** Move the operator's **Shield strength** slider: the dorsal bubble on the master systems display
   and on **Tactical** follows it, thinning and turning amber below 50 and red below 25, and SHIELDS shows the
   value. At 0 the bubble is dashed.
3. **Red alert.** Phaser arrays and the torpedo launcher light and pulse and WEAPONS ARMED shows; the launcher,
   on the ship's belly, stays see-through from above.
4. **Damaged.** Every ship view turns to damage control: nacelles and impulse blink, the shuttlebay goes dark, the
   readouts count damaged and offline systems, and the status line reports the breach.
5. **Power.** On the port profile, power flows along dashed conduits from the warp core; it follows the
   `warp.output` signal, slower when power is low, and stops at 0 (CORE OFFLINE).
6. **Bow up.** In the editor, put a dorsal view in a box taller than wide (a narrow grid column or the aside):
   the ship stands bow up with port on the left and the labels stay upright. Widen the box and it turns back.
7. **Other looks.** Switch to Holo HUD and Terminal: the same screens redraw in that look.
8. **Editor.** Add a **Ship schematic** from the Add panel (Tactical): change View, Mode, and type systems one per
   line in Highlight, Damaged or Offline (bridge, deflector, warp-core, nacelles, impulse, phasers, torpedoes,
   shuttlebay); a misspelt system is refused. Bind Shields or Power to a signal.
9. **Generate.** Generate Tactical or Main engineering a few times: some seeds include the ship, following the
   shields or the core's power.
10. **Turning view.** Watch the turning ship in the master systems display's side panel for a full turn (40 s).
    It reads as the Norway class at every angle: saucer, pylons and nacelles drawn as line art, with the edges on
    the far side and underneath faint, never drawn bright through the hull. It turns smoothly on a 4K panel (no
    stutter), and two displays showing it agree on the angle. Check it in Holo HUD (glowing) and Terminal too.

### Known limitations

- One ship class so far (Norway). Other classes need a model and a run of `tools/ships` (see the `ships` skill).
- The warp core and the power conduits are placed by hand in the extraction config; the model has no interior.
- The display bundle carries every class's data (about 117 KB compressed each, half of it the turning view).
- The turning view hides edges behind a coarse shell of the hull, so an edge right at a silhouette can flicker
  between bright and faint as the ship turns.

## Instruments and panels

### Setup

Start the server on a fresh data directory (or copy the new demo screens `weapons-control`, `conn` and
`astrometrics` from `packages/server/seed/shows/demo/screens/`) and open `/operator` and a display at `/d/<id>`,
ideally on a real 4K panel.

### Checks

1. **Demo screens.** Assign **Weapons control**, **Helm control** and **Astrometrics** to a display. Every panel
   has a title, the sweeps and bars divide the screen into sections, nothing overflows, and buttons are 1–2 cm.
2. **Live values.** Shields, bank charge, bearings, the star chart's ship, the waveform and spectrum all move on
   their own. On Helm, the warp buttons set the warp ladder (the `warp.factor` signal) and the operator's slider
   moves it too.
3. **Red alert.** Set the state to red alert: shields drop and turn amber or red, banks show ARMED, torpedo
   tubes load, the target locks (TARGET LOCKED, a name and a closer range) and the status line changes. Back to
   normal, everything returns.
4. **Other looks.** Switch the theme to Holo HUD and Terminal in the operator's Look: the same screens redraw
   in that look, with panel titles visible.
5. **Gallery.** `/gallery?theme=lcars` (then `hud`, `crt`) shows the eleven new elements in every slot without
   errors; small slots stay readable or simplify.
6. **Editor.** In `/builder`, the Add panel has **Scans and graphs**, **Tactical** and **Navigation** groups and a
   **Panel** layout. Add a panel, drop an element into its main slot and a text into its title, and change its
   **Shape** in the Inspector: the chrome changes in the preview.
7. **Generate.** Generate the Tactical, Helm and Science sections (and the corvette and freighter packs): screens
   now include instruments inside panels, and the same seed gives the same screen.

## Portrait displays rearrange the screen

### Setup

Start the server (`pnpm build && pnpm start`). Use a display you can turn (a TV on a rotating mount, a tablet, or
a desktop browser window you can resize from wide to tall). All seeded screens are 16:9.

### Checks

1. **Bridge.** Open `/d/test` wide, then turn the display (or make the window taller than it is wide). Without a
   reload the nav column becomes a band of blocks under the title, the sweep becomes a slim bracket and the
   readouts take the full width. Turn it back: the nav column returns.
2. **Buttons stay buttons.** On the turned bridge, the nav blocks are still about 2 cm tall on the panel and their
   labels read; press one to check it still works.
3. **Tactical** (`/d/tactical-1`). Portrait: the shields panel moves below weapons behind a horizontal bar, with
   its heading on top and its gauges side by side.
4. **Operations** (`/d/ops-1`) and **Sensors** (`/d/science-1`). Portrait: nav becomes a band; the console's sensor
   net drops to the bottom; the split keeps its upper summary panel and puts the nav band above the scanner.
5. **Engineering** (`/d/engineering-1`). Portrait: the three-panel grid turns, so the EPS column becomes a band
   along the bottom.
6. **Other looks.** Repeat 1 and 4 with `?theme=hud`, `?theme=crt` and `?theme=base`, or switch the Look in the
   operator console: each has its own portrait frames.
7. **Editor preview.** Open a screen in `/builder`, press **9:16**. The preview shows the rearranged screen and a
   note under it. Clicking selects parts; dragging, edge handles and the quick layout buttons are off there.
   Press **16:9** to edit the layout again.
8. **Per part.** In 9:16, select the frame and set **Arrangement** to **Keep as designed**: the preview draws the
   landscape chrome again. Select a row of panels and choose **Lay out in a row**: it stays a row on portrait.
   Tick **Hidden on a portrait display** on a part: it disappears only in 9:16. Publish and turn a real display to
   see the same. Undo reverses each change.
9. **Per screen.** In **Screen** settings untick **Rearrange on a display turned the other way**: a turned display
   stretches the landscape layout as before.
10. **Portrait screens.** Generate a screen with the 9:16 shape (Generate dialog) and show it on a wide display:
    its columns of panels become rows and its frame draws landscape chrome.

### Edge cases worth trying

- A screen with `fit: contain` letterboxes to its own shape and is never rearranged.
- Drag a part in the outline while previewing 9:16: the outline still moves it in the designed arrangement.
- A canvas keeps its hand-placed picture when turned; only stacks and grids inside its parts rearrange.

### Known limitations

- Rearranging is rule-based: a part it gets wrong needs its **Arrangement** set by hand; there is no separate
  portrait copy of a screen to draw freely.
- Drag-and-drop and resizing work only in the screen's own shape.

## Drag-and-drop layout in the editor

### Setup

Start the server (`pnpm dev`, or `pnpm build && pnpm start`), open `/builder`, make a **New screen** from the
**Sidebar** template (or any screen) and open it in the editor. A mouse or trackpad is enough.

### Checks

1. **Drop into an empty slot.** Drag **Button** from the Add panel over the preview. A dashed outline and a label
   ("Into nav") show where it will go, and empty slots are drawn with a faint dashed border. Drop it: the button
   appears there and is selected.
2. **Drop between parts.** Drag two more buttons just below the first one. The orange line shows the position;
   the outline lists the buttons in that order.
3. **Grid cells.** On the **Layouts** tab drag **Grid 2×2** into main, then drag a Gauge, a Readout, a Bar graph
   and a Status matrix into its four cells. Each cell lights up under the pointer. Dropping on a taken cell puts
   the new part before the one there instead of on top of it.
4. **Move.** Click a part in the preview and drag its orange selection box somewhere else: into another slot,
   between other parts, into a grid cell. A short click (no drag) still selects the part under the pointer.
5. **Widths.** Select a button in a row or column. Drag the orange bar between it and its neighbour: both resize,
   a chip shows the shares (for example `1.5 : 0.5`), and the Inspector's **Size share** shows the new value.
6. **Grid lines.** Select the grid. Drag a column or row line: the chip shows the tracks (for example
   `1.3fr 0.7fr`). Select a part in the grid and drag the blue tab on its right or bottom edge to span more cells.
7. **Quick buttons.** With a part selected, try **+ Copy**, **In row**, **In column** and **Delete** on the small
   toolbar above it. With the grid selected try **+ Col**, **− Col**, **+ Row**, **− Row**; parts in a removed
   column move back inside. With a stack selected, **To row / To column** flips it.
8. **Undo.** Every drag, resize and quick button is one step of **Undo** (Ctrl+Z).
9. **Canvas.** On a canvas, dragging a part from the Add panel drops it centred on the pointer; moving and resizing
   with the corner handles works as before.
10. **Displays.** Publish and open the screen on a display (`/d/<id>`): it looks like the preview, without the
    dashed empty-slot borders or any handles.
11. **Outline.** Dragging rows in the outline, and from the Add panel into the outline, still works.
## LCARS references and real button sizes

### Setup

A fresh data directory gets two new demo screens and displays: **Operations** on `ops-1` and **Long range
sensors** on `science-1`. An existing data directory keeps its show; create the screens from the **Console** and
**Split frame** templates in `/builder` instead. You need `/operator` on a laptop or phone, at least one real 4K
panel, and a tape measure or ruler.

### Buttons at their real size

| # | Step | Expected |
|---|---|---|
| 1 | In `/operator` → **Look**, set **Panel** to your panel's diagonal (for example 85″) and leave **Buttons** at 1.5 cm | Every display redraws within a second |
| 2 | Open `/d/test` fullscreen on the 4K panel and measure a button in the main area and a block in the left column | The main button is about 1.5 cm tall; the column blocks are about 2 cm. Within 2 mm either way |
| 3 | Set **Buttons** to 2 cm, then 1 cm | Buttons grow to about 2 cm, then shrink to about 1 cm. Titles, readouts and the frame do not change |
| 4 | Change **Size** to 50% and back to 70% | Text and the frame shrink and grow; buttons stay the same height |
| 5 | On a display card, set **Panel** to 13″ and open that display on a laptop or tablet | Buttons on that display are about 1.5 cm on its own screen; the 4K panel is unchanged. Set it back to **Show panel** |
| 6 | Press buttons on the panel with a fingertip, in the nav column, the toolbar and the main area | Each press lands on the button you aimed at and flashes; nothing next to it fires |
| 7 | Open `/builder`, a screen with buttons, and its preview | The preview shows buttons in proportion to the rest of the screen, small as on the panel |

### New LCARS layouts and pieces

| # | Step | Expected |
|---|---|---|
| 1 | Open `/d/ops-1` on the 4K panel | A console: sweep and blocks on the left, a row of small pill buttons under the title, segmented bars, readouts, gauges, lamp rows, a data cascade and a sensor scope behind a divider on the right |
| 2 | Open `/d/science-1` | The split frame: an upper frame with summary readouts sweeping down into a segmented bar, a gap, and a lower frame sweeping up into the nav column; a large scope with a turning sweep and blinking contacts |
| 3 | Press **Sensors** on Operations, then **Operations** on Long range sensors | Each moves that display to the other screen |
| 4 | Set red alert, then damaged, then normal | Both screens restyle like the other LCARS screens |
| 5 | In **Look**, try the variants **Deep Space Nine**, **Voyager** and **Lower Decks** | Each recolours every display; text stays readable on black |
| 6 | Switch the theme to **Holo HUD**, then **Terminal** | Both screens keep their layout in the new look; segments become a scale or a rule, the scope a reticle or a radar |
| 7 | Open `/gallery?theme=lcars` | Five frames (Sidebar, Header and main, Dashboard, Split frame, Console) and six decor pieces, including Segments and Sensor scope, with no dashed fallback boxes |
| 8 | In `/builder`, **New screen** → **Split frame** and **Console**, then **Generate** a few Starship sections | The templates are valid; some generated screens use the new layouts |

## Phase 6: a second look and show tooling

### Setup

Any Phase 5 data directory works; a fresh one gets the demo show with five cues. You need:

- `/operator` open on a laptop or phone;
- `/builder` open on a laptop;
- at least one real 4K panel at `/d/<name>`, and ideally a second display.

Older shows start at 70% size the first time this version loads them. On the panels, use Chrome or Chromium. For
a kiosk, open `/d/<name>?fullscreen` and touch once, or use **Install app** from the browser menu.

### The Phase 6 exit check

"An existing show re-skinned to the new theme looks native, and generated screens in that theme look designed for
it."

| # | Step | Expected |
|---|---|---|
| 1 | In `/operator` → **Look**, set Theme to **Holo HUD** | Every display redraws in the HUD within a second. No LCARS shapes are left: LCARS bars and brackets are drawn as HUD scales and corner marks |
| 2 | Walk through every screen in the HUD on a panel, then set red alert, damaged and blackout | Each screen reads as a HUD design, not as LCARS with new colours. Text fits, nothing overlaps, and the states look like HUD alerts |
| 3 | Try the **Amber visor** and **Stealth white** variants, then Theme **Terminal** with its variants | Every display follows each change |
| 4 | With the theme on HUD, open `/builder` → **Generate** | The **Patrol corvette** sections are listed first |
| 5 | Generate Cockpit, Weapons and Sensors, publish them and put them on a panel | They look designed for the HUD. Their buttons work and they react to red alert |
| 6 | Set the theme to Terminal and generate from **Deep-space freighter** | The same holds in the terminal look |

### Sizing for the 4K panels

| Step | Expected |
|---|---|
| Look at a screen from where the camera and actors will be | Text and buttons are a sensible size; 70% is the default |
| **Look → Size**: try 50% and 100% | Every display resizes at once. Buttons keep a button's height and are never smaller than a fingertip |
| On one display's card, set **Size** to 100%, then back to **Show size** | Only that display changes |
| In the editor, select a panel and set **Size** to 60% in the inspector | Only that panel and what is inside it shrink; Undo puts it back |
| Generate a screen | At sizes below 80% the dialog starts at **Dense**, so more parts fit on the large panel |

### Cues

| Step | Expected |
|---|---|
| In **Cues**, press **GO** | **Top of scene** runs and is marked green. **Next** shows **Contact** with its note |
| Press **GO** again, then the space bar | Yellow alert, then red alert. Shields drop to 40 on every display that shows them |
| Press **Run** on **Hull breach** | Damaged; the corridor panel switches to the ship schematic |
| Press **Back to top** | Nothing on the displays changes, and **Next** is **Top of scene** again |
| Set a state and a value by hand, type a name and press **Record what is on air** | A new cue at the end of the list; running it later brings that state, those values and the current screens back |
| Move a cue up or down, delete one | The list updates on every operator console |
| Restart the server mid-scene | **GO** carries on from the last cue that ran |
| In the editor, give a button the action **Run a cue**, publish it and press it on a display | The cue runs; with **Display buttons run the show** off, it does not |
| Ask an MCP client (with **AI may run the show** on) to "run the next cue" | It runs, the same as GO |

### Sounds and kiosk

| Step | Expected |
|---|---|
| Turn on display sounds, set **Look → Sounds** to LCARS while the theme is HUD, then change state | The displays play LCARS chirps |
| Leave the mouse still on a display for 3 seconds | The cursor disappears, and comes back when the mouse moves |
| Long-press on a display | No menu or text selection appears |
| Press **F** on a display with a keyboard, or open `/d/<name>?fullscreen` and touch once | It goes fullscreen |
| Leave a display idle for longer than its screen-off timeout | The screen stays on (wake lock) |
| On a tablet, choose **Add to Home Screen** or **Install app** on `/d/<name>`, then open the icon | It opens fullscreen on that same display |

## Phase 5: AI and MCP

### Setup

Any Phase 4 data directory works. You need:

- the server reachable from the computer running your MCP client;
- Claude Code, Claude Desktop or another MCP client;
- `/builder` and `/operator` open in a browser;
- one display at `/d/<any-name>`.

For Fill with AI, start the server with `ANTHROPIC_API_KEY` set (Docker: put it in `.env`). The MCP part needs no
key.

Connect Claude Code:

```bash
claude mcp add --transport http displays http://<server>:3010/mcp
# with EDITOR_TOKEN set:
claude mcp add --transport http displays http://<server>:3010/mcp --header "Authorization: Bearer <token>"
```

In Claude Desktop, add a custom connector with the same URL.

### The Phase 5 exit check

"From Claude Desktop/Code, 'environmental screen, keep my header' produces a lint-clean draft that appears live in
the editor."

| # | Step | Expected |
|---|---|---|
| 1 | Ask the client: "What can you do with this display system?" | It lists the screens, sections and tools (it read the catalog, theme and recipes) |
| 2 | Open the Engineering screen in `/builder`. Ask: "Make an environmental screen and keep the header from engineering" | A new Environmental draft appears in the library, with Engineering's header; the client reports no lint warnings |
| 3 | Open the new screen in the editor, then ask the client to change its title or add a panel | The editor shows the change within a second, without a reload; Undo in the editor takes it back |
| 4 | Ask it to publish the screen | It says the operator has not allowed it and names the **AI may publish** switch |
| 5 | Turn on **AI may publish** in `/operator`, ask again | The screen is published; assign it to your display to see it |
| 6 | Ask it to set red alert | Refused until **AI may run the show** is on; then every display switches |
| 7 | Lock a panel in the editor, ask the client to regenerate the screen | Everything except the locked panel changes |

### More MCP checks

| Step | Expected |
|---|---|
| Ask for a suite ("an overview and one screen per system for medical") | Four linked screens; on a display their nav buttons move between them |
| Use the `new-section-recipe` prompt for "shuttle bay" | The client writes and saves a recipe; the Generate dialog in `/builder` lists Shuttle bay after a reload, and generated screens react to red alert |
| Ask it to edit a locked node | It gets an error saying the node is locked and nothing changes |
| With `EDITOR_TOKEN` set, connect without the header | The client cannot connect (401) |

### Fill with AI

| Step | Expected |
|---|---|
| Open the editor without `ANTHROPIC_API_KEY` | No **Fill with AI** button |
| With the key, press **Fill with AI**, pick "Fill the placeholders" or type a brief, press **Ask** | "Working…", then a preview of the proposed screen and a sentence about what changed; the draft itself has not changed (its revision in the History tab is the same) |
| Press **Discard** | Nothing changes |
| Ask again and press **Apply** | The screen changes and saves; one **Undo** brings the old one back |
| Lock the title and ask it to rename the title | The proposal leaves the title alone |

## Phase 4: one-click generation

### Setup

Any Phase 3 data directory works; nothing new is seeded. A fresh one (`docker compose down -v`; from source,
delete `data/`) gives the demo show's states and signals, which generated screens use for red alert and for the
readings that follow a show value. You need a laptop for `/builder`, one display opened at `/d/<any-name>` and a
phone for `/operator`.

### The Phase 4 exit check

"Choosing Weapons yields a plausible, on-style, touch-safe screen in one click; a reroll differs; locked parts
survive."

| # | Step | Expected |
|---|---|---|
| 1 | In `/builder`, press **Generate**, choose **Tactical** | Three takes appear at once, each on another layout, with a weapons title, nav buttons (Shields, Phasers, Torpedoes…) and panels about shields, phasers, torpedoes or alert status |
| 2 | Press **Create and edit**, then **Publish**; assign the screen to your display in the operator console | The display shows it; every button is comfortably big enough to tap; numbers and gauges move by themselves |
| 3 | Set **Red alert** in the operator console | Shield readings drop to their alert range and turn red, lights flash, a RED ALERT banner appears and the bottom line changes to an alert message |
| 4 | Tap **Red alert**, **Yellow alert** or **Stand down** on the display (if the screen has the Alert status panel) | The whole show changes state |
| 5 | Back in the editor, select the title, tick **Locked**, press **Regenerate** | Everything except the title changes; the layout stays; a message says Undo brings the old screen back |
| 6 | Press **Undo** | The previous screen is back exactly |
| 7 | Select a panel (click a panel heading, then Esc), press **Reroll** | Only that panel changes, in the same place |

### Generate dialog

| Step | Expected |
|---|---|
| Change **Section**, **Density**, **Aspect** | The three takes update at once; dense has more panels and buttons than sparse; 9:16 leads with a stacked layout |
| Type a seed, or press **Roll** | The same seed always gives the same takes; Roll gives new ones |
| Pick a state in the box next to "Pick one" | The takes show how they look in that state |
| Tick **Also make a screen for each system**, create | The overview opens in the editor and the library shows one more screen per system; publish them all, put the overview on a display and tap its nav buttons: they move between the screens, and each system screen has an Overview button |

### Placeholders

1. In the editor, add a **Placeholder** from the Widgets list into the main area, and set its intent to a sentence
   such as "torpedo loading controls".
2. The Checks list says it is still a placeholder.
3. Press **Regenerate**: the placeholder becomes a panel about the matching system (here, the torpedo bays) in the
   same place.

### Edge cases worth trying

- Generate the same section twice: the second gets an id ending in `-2`.
- Lock a whole panel, regenerate several times: it never changes. Lock one widget inside a panel: the widget is kept (as its own panel) and the rest of the panel is regenerated.
- Lock the root (the whole screen): Regenerate leaves it alone.
- Generate in a show without red alert or damaged states: there is no banner and nothing changes per state.
- A screen whose section is not one of the nine (or none) has no Regenerate button.
- Switch the preview theme to Base: generated screens still look sensible.

### Known limitations (Phase 4)

- Generation runs in the browser; the server and MCP get it in Phase 5.
- One content pack (Starship). New sections are JSON files in `packages/content/src/trek/recipes/` and need a
  rebuild; saving recipes from the tools or from AI comes with Phase 5.
- Placeholders match by words, not meaning; AI fills them precisely in Phase 5.
- Danger buttons do not ask for confirmation on displays.
- Regenerating one screen of a suite keeps its nav wired only while the suite's screens keep their generated ids.

## Phase 3: living screens

### Setup

Start from a **fresh data directory** (`docker compose down -v`; from source, delete `data/`) so the demo show
gains its signals, the bound gauges and buttons, and the new Viewscreen screen with its sensor video. A Phase 2
data directory keeps its own show and screens, which have no signals or actions.

`http://<server>:3010/health` should say `"protocol":4`. You need: four displays opened at `/d/test`,
`/d/engineering-1`, `/d/tactical-1` and `/d/viewscreen-1`, a phone for `/operator` and a laptop for `/builder`.

Sound is off by default. To hear it, turn on "Sounds on displays" in the operator console and touch each display
once (browsers only play sound after a touch), or start the kiosk browser with
`--autoplay-policy=no-user-gesture-required`.

### The Phase 3 exit check

"A hand-built engineering screen animates believably, red alert visibly changes it, display buttons do something."

| # | Step | Expected |
|---|---|---|
| 1 | Watch `/d/engineering-1` for half a minute | Core output creeps between about 88 and 99%, the output trace draws a line, the EPS taps change in their decimals, grid load wanders, numbers scroll in the cascade, plasma bars pulse and relay lamps blink, each at its own pace. Nothing jumps or moves in step |
| 2 | Assign Main engineering to `/d/test` in the operator console and put it next to `/d/engineering-1` | Both show the same core output and the same EPS readings at the same moment (as long as both computers set their clocks from the network); assign Show default again afterwards |
| 3 | Set Red alert | Engineering turns red; a flashing RED ALERT banner appears above the core; core output climbs above 100% and the gauge turns to danger past 102; the text says "Core output at 104%" |
| 4 | Set Damaged | Brown palette; HULL BREACH banner; core output sinks to 35–75% and turns danger below 60; relays go red and busy |
| 5 | Set Normal | Everything settles back |

### Buttons on the displays

| # | Step | Expected |
|---|---|---|
| 1 | On `/d/test`, press Red alert | Every display goes red at once; Shields reads 100%; on the bridge, Yellow alert and Red alert disappear and a green Stand down takes their place |
| 2 | Press Stand down | Every display returns to normal; Shields 0% |
| 3 | Press Yellow alert, then Stand down | Amber, shields up; then back |
| 4 | On `/d/test`, press Engineering in the sidebar | That display (only) shows Main engineering; its operator card says "On Main engineering" |
| 5 | Press Diagnostics, then Back | Ship schematic with a Back button; Back returns to Main engineering |
| 6 | In the operator console, press Send back on the test display's card | It returns to the bridge |
| 7 | On `/d/engineering-1`, press Core eject | The show goes to Damaged; hull integrity drops to 61% on the bridge and on the tactical hull gauge |
| 8 | Set Normal, then reset hull with the operator's Hull integrity slider | 100% everywhere |
| 9 | On `/d/tactical-1`, press Raise shields, then Lower | The shield arc fills to 100% and empties, on every display that shows shields |
| 10 | On `/d/viewscreen-1`, press Hold, Play, Replay | The sensor sweep pauses, resumes and starts over, on that display only |
| 11 | Press any button | It flashes, so the camera sees the touch even when it is quick |

### Operator console

| # | Step | Expected |
|---|---|---|
| 1 | Open `/operator` on the phone | Below the states: Live values (Shield strength, Hull integrity, Warp factor with sliders, Warp core output as a moving reading), then Display controls with two switches |
| 2 | Drag Shield strength | The tactical arc and the bridge's Shields follow while you drag; − and + move it by 5 |
| 3 | Move Warp factor | The bridge's Warp factor follows in steps of 0.1 |
| 4 | Open `/operator` on a second phone and move a slider on the first | The second phone's slider follows |
| 5 | Turn off "Display buttons run the show", then press Red alert on `/d/test` | The button flashes but nothing changes; navigation and video buttons still work. Turn it back on |
| 6 | Turn on "Sounds on displays", touch each display once, press buttons | A short chirp per press; Open channel on the bridge plays a hail; Red alert sounds a klaxon on every display, Yellow alert a warning tone |
| 7 | On the Viewscreen card, press Pause, Play, Restart under "Video · feed" | The video on `/d/viewscreen-1` follows |
| 8 | Look at the thumbnails | They show shared values as they change, but stand still otherwise |

### Editor

| # | Step | Expected |
|---|---|---|
| 1 | `/builder`, press Signals | A list of the show's seven signals; selecting one shows its name, id, unit, whether every display shares it, and where its value comes from |
| 2 | Add signal: name "Plasma pressure", id `plasma.pressure`, Wanders from 20 to 80, Its own value; Save signals | Saved; a lowest above the highest, or a repeated id, is explained and cannot be saved |
| 3 | Open Main engineering, select the Core output gauge; under Live value pick Plasma pressure | The preview follows the new signal at once (unpublished: displays keep the old one until Publish) |
| 4 | Pick "Wanders", then change Lowest and Highest | The gauge wanders in that range by itself |
| 5 | Pick "Its own value" | The gauge shows its Value property again |
| 6 | Select a button; under When used, choose each New action and press Add: Go to screen, Change show state, Set a shared value, Play a sound | Each adds a small form; choosing alone adds nothing; choices the show cannot do (a video when the screen has none) are greyed out; Remove takes one away |
| 7 | Open Tactical, select the contacts table | Columns edit one per line, Rows one row per line with cells split by `|` |
| 8 | Point a Go to screen action at a new, empty screen, delete that screen in the library, then reopen this one | Checks warns "There is no screen … to go to" |
| 9 | Publish, then press the button on a display | It does what the actions say |

### Edge cases worth trying

- Restart the server: Shield strength, Hull integrity and Warp factor keep the values the crew set; displays that
  buttons had moved go back to their assigned screens.
- Press a button just as the state changes and it disappears: a press on a hidden button is ignored.
- In the editor, add a Slider to a screen, bind its Value to Shield strength and give it "Set a shared value" (to this
  control's value); publish. Drag it on a display and hold: the thumb stays under the finger, every other display
  follows, and with sounds on it chirps once where you let go. With display buttons switched off, the slider moves
  back to the show's value a moment after you let go.
- With sounds on, change states before anyone has touched a display: those alarms are skipped, not saved up and
  played together at the first touch. A display that was offline during a state change does not sound it late.
- Upload an H.264 MP4 and play it on a display running open-source Chromium: it stays black. Use WebM (VP9), which
  every display browser plays, or Google Chrome.
- Edit the show's signals while displays are on: they pick up the change at once, keeping the values of signals
  that still exist.

### Known limitations (Phase 3)

- Per-state signal ranges (`byState`) are edited in `show.json` with the server stopped (the server reads the file
  only at start and rewrites it on every change made in the tools); the signals dialog keeps them as they are.
- No countdown clock, video seek, cue lists or local toggles yet (see
  `docs/deviations/2026-10-15-phase-3-living-screens.md`).
- Where a display's buttons took it is forgotten when the server restarts.
- Sounds are simple synthesised tones; recorded sound packs come with Phase 6.

## Phase 2: editor and operator console

### Setup

Start from a **fresh data directory** so the demo show gains the Ship schematic screen and its image
(`docker compose down -v`; from source, delete `data/`). A Phase 1 data directory also works: its screens are
upgraded on load and stay on air, it just lacks the new screen.

Optional, in a `.env` file next to `docker-compose.yml` (or as environment variables):

```bash
EDITOR_TOKEN=pick-a-long-secret        # protects /operator, /builder and every change; displays never need it
PUBLIC_URL=http://192.168.1.20:3010    # the address tablets use, for QR codes (default: the browser's address)
```

`http://<server>:3010/health` should say `"protocol":3`. You need: two or three displays opened at `/d/test`,
`/d/engineering-1` and `/d/tactical-1`, a phone or tablet for `/operator`, and a laptop for `/builder`.

### Five-minute crew training (the Phase 2 exit check)

Give a crew member who has not seen the system the phone with `http://<server>:3010/operator` open and say, in
about five minutes:

1. "The big buttons at the top set the look of every screen at once: Normal, Yellow alert, Red alert, Damaged.
   Try Red alert, then Normal."
2. "Blackout is the panic button: every screen goes black. Press it again (it now says End blackout) to bring them
   back."
3. "Below is one card per display. Green dot means it is on. The picture is what it shows right now."
4. "To change what a display shows, pick a screen in its Screen box. 'Show default' gives it the standard screen."
5. "Not sure which physical screen is which? Press Identify: that screen flashes its name for five seconds."
6. "Reload fixes a display that looks stuck. QR shows a code to open that display on a tablet; Add a display shows
   the code for a brand-new one."

Then, without help, ask them to:

| # | Task | Pass when |
|---|---|---|
| 1 | "Put the ship in yellow alert" | Every display turns amber |
| 2 | "Find the Engineering 1 display in the room" | They use Identify and point at the right screen |
| 3 | "Show Tactical on the test display" | `/d/test` switches to Tactical; nothing else changes |
| 4 | "Black everything out, then bring it back in red alert" | Blackout, then Red alert (or End blackout, then Red alert) |
| 5 | "Put the test display back to normal" | Screen box back to Show default, state Normal |
| 6 | "Add this tablet as a new display" (hand them a second tablet) | They scan the Add a display QR code; the tablet appears in the list and they assign it a screen |

Note anything they hesitate over; that is the feedback this phase needs.

### Operator console (`/operator`)

| # | Step | Expected |
|---|---|---|
| 1 | Open `/operator` on a phone | Two columns of state buttons, a full-width Blackout, then the display cards; nothing needs zooming; every button is at least a fingertip tall |
| 2 | Open it on a tablet in landscape | States on the left, display cards in two columns on the right |
| 3 | Press each state | Every display follows within a blink; the pressed button stays highlighted; the thumbnails recolour too |
| 4 | Press Blackout, then End blackout | Displays go black, then return to Normal |
| 5 | Change a display's Screen | That display switches at once; its thumbnail updates |
| 6 | Rename a display ("Bridge left") | The new name shows on the card, in Identify, and in the editor's Send to display list |
| 7 | Close a display's browser tab | Its dot turns grey and the card says "seen … ago"; Identify and Reload are disabled; Forget removes it |
| 8 | Reload a display | It reloads itself and comes back on the same screen |
| 9 | QR on a card; scan it with a tablet | The tablet opens that display's address (with `PUBLIC_URL` set, that address) |
| 10 | Open `/operator` on a second phone and change the state on the first | The second phone updates within a second |
| 11 | Stop the server for a few seconds | The Live chip turns into Offline; buttons do nothing harmful; it reconnects on its own |

### Screen library and editor (`/builder`)

| # | Step | Expected |
|---|---|---|
| 1 | Open `/builder` on a laptop | Cards for Bridge operations, Main engineering, Ship schematic, Standby and Tactical, each with a thumbnail, "Published" and "On 1 display" where it applies |
| 2 | Type `eng` in the search box | Only Main engineering and the screens with engineering as section remain |
| 3 | New screen: name "Warp core", section "engineering", template Header and main, Create and edit | The editor opens a LCARS screen with a title, three toolbar pills and a main area; the library shows it as Never published |
| 4 | In the editor, click a button in the preview, change its Label | The preview changes as you type; the top bar says Saving…, then Saved |
| 5 | Pick a tone swatch, then press Undo and Redo (or Ctrl+Z, Ctrl+Shift+Z) | The colour reverts and comes back |
| 6 | Drag a widget from the Widgets tab into the outline, between two rows | It lands there; the inspector shows it |
| 7 | Drag a row in the outline to another place, or another slot | It moves; the preview re-flows |
| 8 | Select a node, press Delete, then Ctrl+Z | It disappears and comes back |
| 9 | Select a button, Ctrl+D, then Alt+↑ | A copy appears and moves up one place |
| 10 | Switch the preview between 16:9, 4:3 and 9:16, between LCARS and Base, and through the states | The preview matches what a display of that shape shows in that theme and state |
| 11 | With State set to Red alert, select a text, choose "Only in Red alert", change the text | Normal still shows the old text; Red alert shows the new one; the outline marks it with ⚡; "Changes per state" lists it with Clear |
| 12 | Check Locked on a node | The outline shows a lock; locks matter for the generator and AI in later phases |
| 13 | Screen tab: change the name and section | The library card follows |
| 14 | Open Standby (a canvas): drag the text box in the preview, then drag a corner | It moves and resizes in steps; arrow keys nudge it by 1%, Shift+arrow by 5% |
| 15 | Assets tab: Upload files, pick a PNG or JPG | It appears in the list; Add puts an image widget with it on the screen |
| 16 | Open Bridge operations, make a change, look at a display showing the bridge | The display does **not** change yet; the top bar says Unpublished changes |
| 17 | Press Publish | A dialog names the displays it goes on air on; after Publish they switch at once |
| 18 | History tab: View an older revision, then Restore it | The preview shows the old version read-only; Restore makes it the current draft as a new revision; publish it to put it on air |
| 19 | Send to display: Preview here on the test display, then edit | `/d/test` shows the draft with a DRAFT PREVIEW badge and follows every edit; the operator card says Draft preview; End preview puts it back |
| 20 | Turn on Live edit (confirm "Go live") and change something | It goes on air without Publish; the Publish button is gone. Turn it off again before a take |
| 21 | Open the same screen on two laptops and edit on one | The other editor shows the change within a second |
| 22 | Checks (bottom right) | "All good" for the demo screens; an empty stack or a very long button label shows a warning you can click to select the node |
| 23 | Library: Delete on a screen a display uses | Disabled, with a tooltip saying why; on an unused screen it asks first, then removes it |

### Editor token

Restart the server with `EDITOR_TOKEN` set, then:

| # | Step | Expected |
|---|---|---|
| 1 | Open `/operator` in a fresh browser | It asks for the editor token; a wrong one says "That token was not accepted"; the right one opens the console and is remembered in that browser |
| 2 | Open `/operator?token=<token>` on another device | It opens straight away and the token disappears from the address bar |
| 3 | Open `/d/test` | Displays need no token |
| 4 | `curl -X POST http://<server>:3010/api/state -H 'content-type: application/json' -d '{"state":"red-alert"}'` | `401`; with `-H 'authorization: Bearer <token>'` it works |

### Edge cases worth trying

- Pull the laptop's network while editing: the top bar says "Offline, retrying"; edits made meanwhile are saved
  once it is back.
- Delete a screen in one tab while it is open in another: the editor says "This screen was deleted".
- Upload a file with spaces and capitals in its name: it is renamed to a safe name (`Warp Core.PNG` →
  `warp-core.png`).
- Select a slot row in the outline (TITLE, NAV, MAIN …) and click a widget in the Add panel: it goes into that slot.
- Restart the server with a draft that differs from the published copy: displays keep the published copy, the
  editor keeps the draft.

### Known limitations (Phase 2)

- No video widget, video transport or signal sliders on the operator console yet; they come with Phase 3's
  living screens (see `docs/deviations/2026-10-15-phase-2-editor-operator.md`).
- Draft previews last until ended or until the server restarts.
- With `EDITOR_TOKEN`, reading the show and screens stays open on the network (displays need it); only changes
  are protected. There is no audit log yet (Phase 5).
- No generator or AI yet (Phases 4 and 5); new screens start from five fixed layouts.

## Phase 1: core model and LCARS

### Setup

Same as Phase 0 below, but start from a **fresh data directory** so the new demo show is seeded
(`docker compose down -v` removes the old volume; from source, delete `data/`). Open
`http://<server>:3010/health`: it should say `"protocol":2` and `"state":"normal"`.

The operator console arrives in Phase 2; until then states and assignments are set with `curl` (or any HTTP
client) against the REST API. Replace `<server>` with the server's address:

```bash
S=http://<server>:3010
curl -X POST $S/api/state -H 'content-type: application/json' -d '{"state":"red-alert"}'
curl -X PUT $S/api/displays/bridge-2 -H 'content-type: application/json' -d '{"name":"Bridge 2","screen":"tactical"}'
curl -X POST $S/api/displays/bridge-2/identify
curl $S/api/show        # displays, what each shows, connected or not, last seen
```

States in the demo show: `normal`, `yellow-alert`, `red-alert`, `damaged`, `blackout`.

### What to test

| # | Step | Expected |
|---|---|---|
| 1 | Open `/d/test` on a TV or monitor | LCARS bridge: a tan elbow sweeping from the top left, five coloured nav blocks with small numbers (Helm, Tactical, Engineering, Science, Comms), "BRIDGE OPERATIONS" top right, ship status readouts, four pill buttons, status line at the bottom |
| 2 | Open `/d/engineering-1`, `/d/tactical-1` and `/d/corridor-1` on three more displays | Main engineering (toolbar of pills), Tactical (capped header and footer, shield readouts on the right), and the "LCARS ACCESS 4774 / PLEASE STAND BY" standby panel |
| 3 | Compare with the pictures in `design/` | The sweep, bars, condensed type and colours read as LCARS; nothing looks like a web page |
| 4 | Set `red-alert` | Every open display turns red within a blink, all at once; frames pulse; the bridge status reads "RED ALERT · ALL HANDS TO BATTLE STATIONS" and the third button says "Stand down" |
| 5 | Set `yellow-alert`, then `damaged` | Yellow: amber tones across the screen. Damaged: dim brown palette, parts of the screen flicker and the image jitters now and then; the hull integrity reading turns red |
| 6 | Set `blackout`, then `normal` | Every display goes black; `normal` brings the screens back instantly |
| 7 | Set `red-alert`, then open a new display at `/d/late-joiner` | It starts in red alert |
| 8 | Restart the server (`docker compose restart`) while in a state other than normal | Displays reconnect in the same state |
| 9 | Assign a display: `PUT /api/displays/<id>` with `{"screen":"tactical"}` (use the id shown on a display opened at `/d`) | That display switches to Tactical straight away; others do not change. `{"screen":null}` sends it back to the bridge |
| 10 | Identify: `POST /api/displays/test/identify` | `/d/test` shows "TEST DISPLAY" in large white letters with a blinking border for five seconds; no other display reacts |
| 11 | Open `/d/test?theme=base` | The same bridge in the plain base theme: same content, no elbows or bars |
| 12 | Open `/d/engineering-1?variant=nemesis` and `/d/tactical-1?variant=picard` | Blue and grey versions of the LCARS look |
| 13 | Open `/gallery` on a laptop | Three frames, each widget in every slot, the four LCARS decor pieces; switching theme, variant and effect updates everything; nothing shows a dashed "invalid" box |
| 14 | Tap every button on a touchscreen | Each brightens while pressed; each is at least a fingertip tall even on a small tablet |
| 15 | Turn a tablet to portrait | The bridge re-flows; narrow buttons become rounded blocks instead of ovals |

### Edge cases worth trying

- Edit `data/shows/demo/screens/bridge.json` with a `when` entry for a state that does not exist, restart, and
  open `GET /api/screens/bridge`: the `lint` list warns about the unknown state; the display still renders.
- Assign a screen that does not exist: the API answers 404 and nothing changes.
- Send two edits with the same `baseRevision` to `POST /api/screens/bridge/ops`: the second gets 409 with the
  current revision.
- Several displays on the same id all follow state changes and identify.

### Known limitations (Phase 1)

- No operator console or editor yet (Phase 2); states, assignments and identify are API calls, screens are
  JSON files or API ops.
- Buttons give touch feedback but do nothing; display actions arrive in Phase 3.
- Readouts are text widgets; live data widgets, signals and bindings arrive in Phase 3.
- No fullscreen, wake lock or hidden cursor yet; use the browser's kiosk mode (Phase 6 polishes this).
- No authentication; run it on a closed set network.

## Phase 0: walking skeleton

These steps describe the Phase 0 build. From Phase 1 on, the seeded demo show is LCARS and `/health` reports
protocol 2, so the welcome screen in steps 2, 9 and 10 is now the bridge (`screens/bridge.json`).

### Setup

Either:

```bash
docker compose up -d --build          # from the repo root
```

or, without Docker:

```bash
pnpm install && pnpm build && pnpm start
```

Find the server's LAN address (for example `192.168.1.20`). All URLs below use `http://<server>:3010`.

### What to test

| # | Step | Expected |
|---|---|---|
| 1 | Open `http://<server>:3010/health` | `{"status":"ok","protocol":1,"show":"demo","displays":0}` |
| 2 | On a display, open `http://<server>:3010/d/test` | The demo screen: a blue title "INTERACTIVE DISPLAYS" with code `00-0001`, a paragraph, three large buttons (Engineering, Tactical, Science) |
| 3 | Reload `/health` | `displays` counts the open displays |
| 4 | Tap each button on a touchscreen | Each brightens and shrinks slightly while pressed; nothing else happens yet (actions arrive in Phase 1) |
| 5 | Open `http://<server>:3010/d` in a fresh browser (or private window) | The address changes to `/d/d-xxxxxx`; reloading `/d` or `/` returns to the same id |
| 6 | Rotate a tablet, or resize the browser window from wide to tall | The screen re-flows; text and buttons scale; nothing overlaps or scrolls |
| 7 | Stop the server (`docker compose stop` or Ctrl+C) | Every display keeps its screen and shows `RECONNECTING` in the bottom-right corner |
| 8 | Start the server again | Within a few seconds the badge disappears on every display without touching them |
| 9 | Edit `data/shows/demo/screens/welcome.json`, for example change the title text, then restart the server. With Docker: `docker compose cp displays:/data/shows/demo/screens/welcome.json .`, edit it, `docker compose cp welcome.json displays:/data/shows/demo/screens/welcome.json`, `docker compose restart` | Displays reconnect and show the edited screen |
| 10 | Break the JSON of that file on purpose and restart | The server still starts; the log says the screen was skipped; displays show "NO SCREEN ASSIGNED" |
| 11 | Open `http://<server>:3010/d/Bridge%201` | "INVALID DISPLAY ID" with a hint about allowed characters |

### Edge cases worth trying

- A display that was off during a server restart: switch it on afterwards; it should load normally.
- Several displays open on the same id: all of them show the same screen.
- Leave a display open for an hour with the server idle: it should still be connected (`/health` counts it).

### Known limitations (Phase 0)

- Only the neutral `base` theme; LCARS arrives in Phase 1.
- Three widgets (title, text, button); buttons give touch feedback but have no actions yet.
- Screens are edited as JSON files and picked up on restart; the editor arrives in Phase 2.
- No operator controls, show states, assignments UI, generation or AI yet (Phases 1–5).
- No authentication; run it on a closed set network.
