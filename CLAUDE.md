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
