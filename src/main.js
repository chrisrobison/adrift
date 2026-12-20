import './components/index.js';
import { pan } from './bus/pan.js';
import { TIME_SCALE, dayOf } from './data/constants.js';
import { rad } from './math/mat4.js';
import { createGLContext } from './gl/context.js';
import { createPrograms } from './gl/shaders.js';
import { createOcean } from './gl/ocean.js';
import { createRipple } from './gl/ripple.js';
import { createSky } from './gl/sky.js';
import { buildModels } from './gl/models.js';
import { createRenderer } from './gl/renderer.js';
import { S, COARSE, anyModal } from './game/state.js';
import { saveGame, readSave } from './game/save.js';
import { bindAudioBus, audioUpdate } from './game/audio.js';
import { newGame, loadGame, weatherUpdate } from './game/world.js';
import { boatUpdate } from './game/boat.js';
import { flotUpdate, findTarget, forcingUpdate } from './game/flotsam.js';
import { sharkUpdate } from './game/shark.js';
import { fishUpdate } from './game/fishing.js';
import { shipUpdate, signalUpdate, flareUpdate } from './game/ships.js';
import { survival, events } from './game/survival.js';
import { footUpdate, footTargets } from './game/foot.js';
import { bindInput } from './game/input.js';
import { createUIBridge } from './game/ui-bridge.js';

const canvas = document.getElementById('c');

const ctx = createGLContext(canvas, {
  onError: err => pan.pub('app.error', err, { retain: true }),
  onContextLost: () => {
    saveGame();
    pan.pub('app.error', {
      title: 'Graphics context lost',
      message: 'Your GPU reset or suspended the graphics context. Your progress has been saved.',
      canReload: true
    }, { retain: true });
  }
});

const P = createPrograms(ctx);
const ocean = createOcean(ctx, P);
const ripple = createRipple(ctx, P, ocean.runFFT);
const sky = createSky(ctx, P);
const models = buildModels(ctx.gl);
const renderer = createRenderer(ctx, P, ocean, ripple, sky, models);

S.env = { ocean, ripple, sky, renderer };

bindAudioBus();
bindInput(canvas);
const ui = createUIBridge(canvas);

function gameUpdate(dt) {
  const G = S.G, R = S.R;
  G.t += dt * TIME_SCALE;
  G.wreckT += dt;
  weatherUpdate();
  if (R.ashore) footUpdate(dt);
  boatUpdate(dt);
  flotUpdate(dt);
  sharkUpdate(dt);
  fishUpdate(dt);
  shipUpdate(dt);
  signalUpdate(dt);
  flareUpdate(dt);
  if (!R.over) survival(dt);
  events(dt);
  R.target = R.over ? null : R.ashore ? footTargets() : findTarget();
  forcingUpdate(dt);
  const wd = rad(G.weather.windB), cs = (0.01 + R.wx.wind * 0.0012) * dt;
  R.cloudOff[0] -= Math.sin(wd) * cs; R.cloudOff[1] += Math.cos(wd) * cs;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (ctx.isLost()) return;
  const dt = Math.min((now - last) / 1000, 1 / 15);
  last = now;
  const R = S.R;
  R.time += dt;
  resize();
  if (R.playing && !R.over && !anyModal()) gameUpdate(dt);
  sky.updateValues(S.G, R);
  ocean.specStep(dt);
  sky.step(R.sun, R.skyAll); R.skyAll = false;
  renderer.camUpdate(dt, S.G, R);
  R.simT += dt;
  ocean.update(R.simT, dt, R.wx.chop);
  ripple.update(dt, R.simT);
  renderer.probeStep();
  renderer.buildScene(S.G, R);
  renderer.floatPass();
  renderer.render(S.G, R);
  ui.hudTick(dt);
  audioUpdate();
}

addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
addEventListener('pagehide', saveGame);

ocean.buildMesh(matchMedia('(max-width: 760px)').matches ? 192 : 256);
newGame();
sky.updateValues(S.G, S.R);

const saved = readSave();
pan.pub('intro.state', { visible: true, savedDay: saved ? dayOf(saved.t) : 0, coarse: COARSE }, { retain: true });

window.claude?.hot?.snapshot?.(() => (S.G && S.R.playing && !S.R.over ? { G: S.G } : {}));
const boot = data => { if (data && data.G && data.G.v === 1) { loadGame(data.G); ui.start(); } };
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});

requestAnimationFrame(frame);
