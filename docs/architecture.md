# Adrift Architecture

Adrift is structured around two complementary patterns:

1. **Direct ES Module calls on the 60 fps hot path** — WebGL2 rendering, FFT ocean & ripple passes, scene assembly, and per-frame physics run synchronously with zero message-passing overhead.
2. **Loosely coupled Shadow DOM Web Components over a PAN bus** — all UI panels, toasts, modals, user commands, audio triggers, and lifecycle events communicate via a LARC/PAN-compatible pub/sub bus (`<pan-bus>` + `PanClient`).

---

## Module Layers

Dependencies flow strictly downward (acyclic):

```text
index.html
  └── src/main.js
        ├── src/components/*       (Shadow DOM UI, talks only via PanClient)
        ├── src/game/ui-bridge.js  (Translates game state <-> PAN topics)
        ├── src/game/*             (Boat, flotsam, shark, fishing, ships, survival, foot, input, audio, save)
        ├── src/gl/*               (WebGL2 context, shaders, ocean FFT, ripple FFT, sky cube, models, renderer)
        ├── src/data/*             (Static tables: constants, items, recipes, islands, clues, weather)
        ├── src/math/*             (Column-major mat4, deterministic noise/PRNG, astronomy/scattering)
        └── src/bus/pan.js         (<pan-bus> custom element & PanClient)
```

---

## WebGL2 Rendering Pipeline (`src/gl/`)

| Module | Responsibility |
| :--- | :--- |
| `context.js` | WebGL2 initialization (`EXT_color_buffer_float`, optional anisotropic filtering), shader/program/texture/FBO helpers, and `webglcontextlost` recovery. |
| `shaders.js` | All GLSL ES 3.00 shaders (`FS_SPEC`, `FFT_BODY`, `FS_MERGE`, `FS_REVO`, `FS_RBUILD`, `FS_RFINAL`, `FS_SKYCUBE`, `FS_SKY`, `VS_OCEAN`, `FS_OCEAN`, `VS_OBJ`, `FS_FLOAT`, `FS_OBJ`, `FS_PROBE`, `FS_RAIN`). |
| `ocean.js` | 4-cascade JONSWAP + Donelan directional wave spectrum (`1033 m`, `187 m`, `37 m`, `7.9 m`) synthesized on CPU into `RGBA32F` initial spectra and stepped via GPU Stockham butterfly FFT into mipmapped `RGBA16F` displacement, derivative, slope-variance, and Jacobian turbulence texture arrays. Weather transitions generate new cascades incrementally (1 per frame) and cross-fade on the GPU. |
| `ripple.js` | Interactive `512×512` (`256 m`) spectral capillary-gravity ripple patch that follows the boat in whole-texel phase shifts (`FS_REVO`) and packs height + $\partial h/\partial x$ into a single complex FFT channel (`H * (1 - k.x)`). |
| `sky.js` | Single-scattering Rayleigh + Mie + ozone atmosphere rendered into a `96×96` `RGBA16F` cubemap (1 face per frame when the sun moves), paired with CPU zenith luminance exposure adaptation and accurate equatorial-to-horizontal star positions. |
| `models.js` | Procedural low-poly geometry (lifeboat, raft sections, sail, canopy, outboard, flotsam, containers, ships, shark, islands, palms, POIs) packed into one shared indexed VAO. |
| `renderer.js` | Async PBO + `fenceSync` ocean height probes (`PROBES = 2`: boat + camera), GPU per-object buoyancy/tilt pass (`FS_FLOAT`, up to `MAXF = 512`), horizontal frustum cone culling, and final sky → ocean → objects → rain render pass. |

---

## PAN Bus Topic Contract (`src/bus/pan.js`)

`PanBus` supports exact topics, `*` (single-segment) and `**` (multi-segment) wildcards, retained messages (`{ retain: true }`), and `request()`/`replyTo`.

### State Topics (Retained)

| Topic | Producer | Consumers | Payload |
| :--- | :--- | :--- | :--- |
| `game.state` | `ui-bridge`, `world` | `adrift-hud` | `{ playing, over }` |
| `intro.state` | `main`, `ui-bridge` | `adrift-intro` | `{ visible, savedDay, coarse }` |
| `game.end` | `world`, `ui-bridge` | `adrift-end` | `{ visible, title, desc, stats }` |
| `app.error` | `main` | `adrift-error` | `{ title, message, canReload }` |
| `audio.state` | `audio` | `adrift-menu` | `{ on }` |
| `ui.sheet.active` | `ui-bridge` | all modal sheets | `{ id }` (`'pack' \| 'mapp' \| 'loot' \| 'menu' \| 'clue' \| 'journal' \| null`) |
| `hud.state` | `ui-bridge` (~10 Hz) | `adrift-hud` | `{ bars, showFuel, day, todHtml, promptHtml, promptHidden, acts, coarse, touchLab }` |
| `pack.state` | `ui-bridge` | `adrift-pack` | `{ stores, items, recipes }` |
| `chart.state` | `ui-bridge` | `adrift-chart` | `{ t, isl, track, boat, at, hasCompass, leads }` |
| `loot.state` | `ui-bridge` | `adrift-loot` | `{ title, desc, items }` |
| `place.state` | `ui-bridge` | `adrift-isle` | `{ open, kind, title, desc, actions }` |
| `clue.state` | `ui-bridge` | `adrift-clue` | `{ num, total, title, where, text, lead }` |
| `journal.state` | `ui-bridge` | `adrift-log` | `{ count, total, entries }` |

### Event & Command Topics (Transient)

| Topic | Producers | Consumers | Purpose |
| :--- | :--- | :--- | :--- |
| `hud.frame` | `ui-bridge` (60 fps) | `adrift-hud` | Compass strip heading & projected target tag |
| `ui.toast` | game systems | `adrift-toasts` | Display transient toast notification `{ msg, kind }` |
| `ui.sheet.open` / `close` / `toggle` / `closeAll` | `input`, components, `world` | `ui-bridge` | Open/close modal sheets |
| `ui.clue.show` / `close` | `foot`, `flotsam`, `adrift-clue`, `input` | `ui-bridge` | Present clue modal and run follow-up callbacks |
| `ui.loot.open` | `flotsam` | `ui-bridge` | Open container or yacht loot modal |
| `ui.place.open` / `close` | `foot`, `adrift-isle`, `input`, `world` | `ui-bridge` | Open/close island camp or lighthouse panel |
| `action.use` / `craft` / `drink` / `fuel.pour` | `adrift-pack` | `ui-bridge` | Inventory & crafting actions |
| `action.loot.take` / `all` | `adrift-loot` | `ui-bridge` | Take loot items |
| `action.place.do` | `adrift-isle` | `ui-bridge` | Execute island camp/lighthouse action |
| `action.hud` / `action.grab.down` | `adrift-hud` | `ui-bridge` | Contextual HUD actions (strike, fish, signal, engine, refuel, zoom, touch grab) |
| `input.key` / `input.keys.clear` | `adrift-hud`, `input`, `ui-bridge` | `input`, `adrift-hud` | Touch D-pad input and key-state clearing |
| `sfx.play` / `audio.toggle` / `audio.resume` | game systems, `adrift-menu`, `input` | `audio` | Synthesized sound effects and Web Audio lifecycle |
| `game.new` / `continue` / `save` / `restart` | `adrift-intro`, `adrift-menu`, `adrift-end` | `ui-bridge` | Session lifecycle commands |

---

## Web Components & Styling

Every UI component in `src/components/` uses an open **Shadow DOM** root and adopts a shared constructable stylesheet (`baseSheet` in `shared-styles.js`) via `shadowRoot.adoptedStyleSheets`, plus a small component-local stylesheet. CSS custom properties (`--ink`, `--dim`, `--glass`, `--line`, `--acc`, `--wat`, `--food`, `--sta`) defined on `:root` in `styles/base.css` inherit cleanly across Shadow DOM boundaries.

---

## Single-File Production Bundler (`scripts/build.mjs`)

`node scripts/build.mjs` requires no external packages:

1. Reads `index.html` and inlines local `<link rel="stylesheet" href="./...">` tags into `<style>`.
2. Recursively walks top-level ES `import`/`export` statements starting from `./src/main.js` (using a comment/string/template-aware scanner so GLSL shaders and HTML templates are never touched).
3. Wraps each module in a scoped factory function with live `Object.defineProperty` export getters so internal identifiers never collide and live bindings behave like native ESM.
4. Writes the self-contained result to `dist/index.html`.
