# Adrift

A 3D browser-based ocean survival and mystery game built with vanilla WebGL2, native ES Modules, Shadow DOM Web Components, and a LARC/PAN-compatible pub/sub message bus — with zero runtime dependencies and zero dev build step.

**[Play Adrift on GitHub Pages](https://chrisrobison.github.io/adrift/)**

---

## Overview

At 04:12, eleven days out of port, the **MV Halcyon Star** goes down by the stern four kilometres south of her charted course. You are alone in a lifeboat surrounded by floating debris and slowly sinking shipping containers.

* **Survive:** Salvage driftwood, barrels, tarps, and supplies; manage water, food, stamina, and hull integrity; fish when the boat is still; build a rain catcher, solar still, sun canopy, mast and sail, and expanding raft sections; fend off circling sharks.
* **Navigate:** Find your way by sun, stars (Polaris, Big Dipper, Orion), sea chart, and an improvised magnetized-needle compass.
* **Explore & Investigate:** Haul your boat ashore on four distinct islands to explore on foot, gather coconuts and driftwood, light signal fires, recover an outboard motor, and piece together 10 clues explaining why the *Halcyon Star* sank.
* **Be Rescued:** Signal passing ships with flares, a flare gun, a signal mirror, or an island signal fire — or refuel the old Long Key lighthouse generator and radio the coast guard.

---

## Controls

| Input | Action |
| :--- | :--- |
| **W / S** or **↑ / ↓** | Row forward / back (hold **Shift** to pull harder) · On land: walk (**Shift** runs) |
| **A / D** or **← / →** | Steer boat · On land: strafe |
| **E** | Grab debris, force/open containers, go ashore, search, gather |
| **I** or **Tab** | Open Pack & Crafting |
| **M** | Open Sea Chart |
| **J** | Open Clue Log |
| **F** | Cast / reel in fishing rod (when boat is still) |
| **Space** | Strike at a shark |
| **G** | Signal a passing ship (mirror or flare) |
| **R** | Start / stop outboard motor (once mounted) |
| **Z** (hold) | Look through binoculars |
| **Drag / Scroll** | Look around / zoom camera (touch: drag & pinch) |
| **Esc** | Close open panel or pause |

Touch controls appear automatically on coarse-pointer devices. Progress autosaves to `localStorage`.

---

## Development

No build step or package installation is required to develop locally. Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a WebGL2-capable browser (requires `EXT_color_buffer_float`). Edit any module under `src/` or `styles/` and refresh.

### Production Single-File Build

A zero-dependency Node script bundles all ES modules and local CSS into a single self-contained `dist/index.html`:

```bash
node scripts/build.mjs
```

GitHub Pages automatically runs this build on every push to `main` via [.github/workflows/pages.yml](.github/workflows/pages.yml) and deploys `./dist`.

---

## Project Structure

```text
adrift/
├── index.html                  # Thin game shell (canvas, <pan-bus>, Web Components)
├── styles/base.css             # Global theme tokens and canvas layout
├── scripts/build.mjs           # Zero-dependency bundler -> ./dist/index.html
├── dist/index.html             # Self-contained single-file production build
├── docs/architecture.md        # Rendering pipeline, module graph & PAN bus topics
└── src/
    ├── main.js                 # Bootstrap, WebGL2 wiring & requestAnimationFrame loop
    ├── bus/pan.js              # LARC/PAN-compatible <pan-bus> & PanClient
    ├── math/                   # mat4, value noise / PRNG, celestial & atmosphere math
    ├── data/                   # Constants, items, recipes, islands, clues, weather
    ├── gl/                     # WebGL2 context, shaders, FFT ocean, ripples, sky, models, renderer
    ├── game/                   # Simulation systems, save/load, Web Audio synth, input, UI bridge
    └── components/             # Shadow DOM Web Components with shared adoptedStyleSheets
```

For deeper technical details on the WebGL2 FFT ocean, spectral ripple solver, and PAN bus topic contract, see [docs/architecture.md](docs/architecture.md).

---

## Requirements

* A modern browser with **WebGL2** and **`EXT_color_buffer_float`**.
* **Node.js 18+** (only needed to run `node scripts/build.mjs`).
