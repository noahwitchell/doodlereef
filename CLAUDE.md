# Doodle Reef (working name)

Draw-your-own-sea-life aquarium game. iPad first, phone second. No-build static web app
(ES modules, canvas 2D), deploy target = GitHub Pages like MindMap. **Not pixel art / not 8-bit**:
smooth, soft, painterly look on purpose.

- Dev server: `.claude/launch.json` config `doodlereef` (port 5198, python http.server).
- `js/tank.js` 2.5D aquarium: flat drawings are billboards in a real 3D box (perspective `P(x,y,z)`),
  sorted far→near, depth fog via a scratch canvas tint. Swimming warp = the sprite drawn in vertical
  slices with a travelling sine (tail moves most); decor sways in horizontal slices.
  Special moves live in `ACTIONS` (mods per progress p; `lock` = the move drives position).
- `js/draw.js` drawing studio (1200x800, fish face right, Pencil pressure, fill, stamps, mirror, undo).
- `js/store.js` IndexedDB items {id, kind fish|decor, name, img dataURL, move, size, inTank, sway, place{x,z,s,flip}}.
- `js/starter.js` seeds 2 fish + 1 coral on first run.
- UI rules: dark UI, controls never resize/reflow (disable, don't remove).

## 3D cut-out tank (v0.3, default view)
- `js/tank3d.js` `Tank3D extends Tank`: reuses all sim logic (fish AI, ACTIONS, food, hoop, pointer/hit tests via
  the same analytic `P()`), replaces only rendering. Three.js camera matches the 2D projection exactly
  (fov from F, `setViewOffset` puts the horizon at `vy` = film shift). World z (depth) → three Z = -z.
- `js/extrude.js`: drawing alpha → marching squares → RDP → Shapes with holes → bevelled ExtrudeGeometry.
  UVs = x/y for every vertex, texture has edge colors bled outward, so side walls show the outline color.
- Fish bend on the CPU each frame (side-to-side through the thickness + a little up/down), normals rotated
  analytically, so shadows match. Thickness `THICK` = .065 of the shorter side (Noah: quarter of v0.2's).
- `js/vendor/three.module.js` + `three.core.js` (r187, vendored so it works offline). View switch chip
  saves `settings.view` ('2d'/'3d') and reloads.

## Tank upgrades (v0.4)
- `js/upgrades.js` `LADDER`: unlocks by number of creatures drawn (decor doesn't count; starters count).
  Hoop 0, Bouncy Ball 3, Jellyfish 4, Bubble Wand 5, Crab 6, Pearl Race 7, Seahorse 8, Sea Turtle 10.
- HUD "Toys" chip opens the tray (level, progress bar, toys Add/In the tank, species Draw one). Crossing a
  threshold on save pops the "Tank upgrade!" card. Toy on/off saved in `settings.toys`.
- Species = `item.species` (fish|jelly|crab|seahorse|turtle), picked on the save sheet. Motion profiles in
  `SPECIES` (tank.js): crab stays on the sand (no yaw), jelly pulses + tentacles wave (`waveJelly`), seahorse
  upright bob, turtle stiff bend. Only `games: true` species play hoop/ball/pearl.
- Toys live in tank.js (`updToys`, `setToy`, ball/playB/chest), so both views get them; tank3d.js renders
  ball, iridescent wand bubbles, chest with hinged lid + pearl. Wand: drag in the water instead of panning.

## Drawing studio v0.5
- View: two-finger pinch/twist/pan = CSS transform on `#stack` (`view` in draw.js); `toCanvas()` inverts it, so
  strokes land under the tip. Once a Pencil is seen, one finger pans. A second finger mid-stroke cancels that stroke.
  "Fit page" resets. Trackpad wheel zooms on the Mac.
- Smoothing: brush trails the pointer (`SMOOTH` k per level) and catches up on lift. Pressure on/off per tool
  (`PRESSURE_TOOLS`), saved with smoothing in localStorage `doodlereef.brush`.
- Brushes: Fin (was "Thin": Noah meant FIN, the streaky fin-ray brush), Tentacle (tapered shaded tube + suckers),
  Jelly arms (wavy translucent strands + ruffle). Path brushes re-render the whole stroke each move (`PATH_TOOLS`).
- Lasso stays live after lifting (`held`): texture/color/size restyle it on `#live` until a page tap, new stroke, tool
  switch, Clear, Undo or Done places it (`heldCommit`). A pinch doesn't place it. One undo step, taken when placed.
- Guides: `GUIDES` in draw.js (fish, jelly, crab, octopus, seahorse, turtle, none); "Draw one" opens the matching guide.
- Octopus species (unlock 9) uses the jelly wave motion.
- `js/music.js`: generated Web Audio music (Lagoon, Night Reef, Bubble Lo-fi), starts on first tap after load.
- Backups: IndexedDB v2 store `backups`, one snapshot a day, last 7 kept; Collection > Backup saves a JSON file
  (share sheet on iPad) and restores from file/snapshot by adding missing items only. `navigator.storage.persist()`.
- Hoop: drag it along the surface (tap still sends a fish); spot saved in `settings.hoopPos`.

## Water + glass v0.7 (3D view only)
- Noah does NOT want simulated/interactive water or real caustics (v0.6 had them, removed): it should just look nice.
  Glass must read as solid tank walls with clear edges; the room is only a faint, blurry hint in it.
- `js/water.js`: waves are a few sines in the shader (`WAVES`). Underside of the surface = `mirror`, a small render of
  the tank from above, bent by the wave slopes. `glass()` = blue wall gradient + faint refracted `img/room.jpg` + seams.
- Sand light = two drifting copies of the voronoi `causTex`.
- Room source: `~/Claude/DoodleReef_Art/room.py` (Blender, real depth of field) -> copy `Room_Blurred.jpg` to `img/room.jpg`.

## Speed
- Tank update + draw are skipped while its canvas is hidden (drawing screen). 3D resolution capped at 1.5x; `watchSpeed`
  drops it in .25 steps to 1x if frames stay over 22 ms. Shadows (1024) and mirror refresh on alternate frames.
  Overlay canvas only redraws when something is on it; vignette is CSS. Path brushes repaint once per screen frame.
- Beach ball: drag to carry/throw (`b.held`), tap tosses it.

## Ornaments, challenges, night (v0.8)
- Ready-made ornaments = items with `kind:'decor', orn:'<id>'` (one of each). `js/ornaments.js` = list + behavior
  (tick/tap, fish tasks `orn`, moves `through`/`peek`/`ride`/`tumble`), shared by 2D and 3D. `js/ornmodels.js` = 3D models
  in code, merged by material with vertex colors (3-7 draw calls each). Preview: `dev/models.html?id=ship`.
  If a model's height/depth changes, update `h`/`dep` in ornaments.js. Sizes scale together on narrow tanks (`placeOf`).
- Painting on one: `drawer.open(..., {orn:{im}})`; saved as `item.art` (+`item.glow`), projected from the front using the
  `rest` attribute. `item.img` = re-rendered front picture (`pictureOf`), used by cards and the 2D view.
- `js/challenges.js`: cards; progress in `settings.cards {n, done, cur}`; ornament N unlocks at `cards` finished.
- Glow strokes are kept on their own layer in draw.js (`glo`), exported as `item.glow`, lit in Night Mode (emissive map +
  additive halo). Drawings made before v0.8 have no glow layer, so they don't light up until glow is redrawn.
- Night glow brush (tool `night`): own visible layer `nite` above the paint, never in `item.img`; saved as `item.night`,
  trimmed to the drawing's shape, zero light by day (`img.dark`). The eraser rubs out both layers.
- Drag toys (wand, laser, current) are exclusive (`DRAG_TOYS`). `tank.flow` pushes things, `tank.lean` bends plants.

## Fish visits (v0.9)
- Server: `server/worker.js` = Cloudflare Worker `doodlereef-visits` (https://doodlereef-visits.noahschmoah.workers.dev) + D1
  database `doodlereef-visits` (`server/schema.sql`). Noah's Cloudflare account; this Mac's wrangler is already logged in.
  Deploy: `cd server && npx wrangler deploy` (if npm's cache gives EACCES, set `npm_config_cache` to a scratch folder).
  Daily cron clears finished fish. Limits: 1.6 MB a fish, 25 sends per IP per day, 2 days to pick up, 7-day visits.
- One code = one tank: claim is a single `UPDATE ... WHERE state='waiting'` (KV was tried first: not consistent enough).
- App: `js/visits.js` (API + `checkAll`), wiring in app.js. Own fish: `item.visit {code,key,state waiting|away,until,host}`;
  away fish are filtered out of the tank. Guests: items with `item.visitor`, kept out of `items` (collection, counts,
  backups). Token = `settings.tankId`; sender name = `settings.tankName`. Checks on load, on return to the app, every 3 min.
- Links `?visit=CODE` only reach Safari's copy of the app on iPad (Home Screen apps keep separate storage), so the share
  text also explains entering the code in Collection > Visitors.
