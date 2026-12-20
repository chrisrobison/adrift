import { pan } from '../bus/pan.js';
import { S, COARSE, has, anyModal, toast } from './state.js';
import { interact } from './flotsam.js';
import { fishAction } from './fishing.js';
import { strike } from './shark.js';
import { signal } from './ships.js';
import { toggleEngine } from './boat.js';

const GAME_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'z', 'e'];

export function bindInput(canvas) {
  const ptr = new Map();
  let drag = null;

  function clickWorld(cx, cy) {
    const G = S.G, R = S.R, ren = S.env.renderer;
    if (R.over || anyModal() || !G || R.ashore) return;
    let best = null, bd = 50;
    const cand = [
      ...G.flot.filter(f => ren.near(f.x, f.z, 80)).map(o => ({ o, y: 0.4 })),
      ...G.cont.filter(c => !c.sunk && ren.near(c.x, c.z, 120)).map(o => ({ o, y: 1.2 }))
    ];
    for (const c of cand) {
      const p = ren.project([c.o.x, ren.cam.y + c.y - 1.4, c.o.z]);
      if (!p) continue;
      const d = Math.hypot(p[0] - cx, p[1] - cy);
      if (d < bd) { bd = d; best = c.o; }
    }
    if (!best) return;
    if (R.target && R.target.o === best) interact();
    else toast(has('grapple') ? 'Too far even for the grappling hook. Row closer.' : 'Too far to reach. Row closer, or make a grappling hook.');
  }

  addEventListener('pointerdown', () => { if (S.R.playing) pan.pub('audio.resume'); }, { passive: true });
  addEventListener('keydown', e => {
    const R = S.R;
    if (!R.playing || R.over) return;
    pan.pub('audio.resume');
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      e.preventDefault();
      if (S.ui.activeModal === 'clue') pan.pub('ui.clue.close', { toLog: false });
      else if (S.ui.activeModal) pan.pub('ui.sheet.close', { id: S.ui.activeModal });
      else if (S.ui.placeOpen) pan.pub('ui.place.close');
      else pan.pub('ui.sheet.open', { id: 'menu' });
      return;
    }
    if (k === 'm') { pan.pub('ui.sheet.toggle', { id: 'mapp' }); return; }
    if (k === 'i' || (k === 'tab' && !anyModal())) { e.preventDefault(); pan.pub('ui.sheet.toggle', { id: 'pack' }); return; }
    if (k === 'j') { pan.pub('ui.sheet.toggle', { id: 'journal' }); return; }
    if (k === 'enter' && S.ui.activeModal === 'clue') { e.preventDefault(); pan.pub('ui.clue.close', { toLog: false }); return; }
    if (anyModal()) return;
    if (GAME_KEYS.includes(k)) { R.keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
    if (e.repeat) return;
    if (k === 'e') interact();
    else if (k === 'f') fishAction();
    else if (k === ' ') { e.preventDefault(); strike(); }
    else if (k === 'g') signal();
    else if (k === 'r') toggleEngine();
  });

  addEventListener('keyup', e => S.R.keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => { S.R.keys.clear(); pan.pub('input.keys.clear'); });

  const endGrab = () => { if (COARSE) S.R.keys.delete('e'); };
  addEventListener('pointerup', endGrab);
  addEventListener('pointercancel', endGrab);

  // Touch D-pad & HUD button key presses come over PAN
  pan.sub('input.key', ({ data }) => {
    if (!data) return;
    if (data.down) S.R.keys.add(data.key);
    else S.R.keys.delete(data.key);
  }, { retained: false });

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()];
      drag = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), moved: 99 };
    } else drag = { x: e.clientX, y: e.clientY, moved: 0 };
  });
  canvas.addEventListener('pointermove', e => {
    if (!ptr.has(e.pointerId) || !drag) return;
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    const cam = S.env.renderer.cam;
    if (drag.pinch !== undefined) {
      if (ptr.size < 2) return;
      const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      cam.dist *= drag.pinch / Math.max(d, 1);
      drag.pinch = d;
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    cam.yaw -= dx * 0.005; cam.pitch += dy * 0.004; cam.user = 4;
  });
  const endPtr = e => {
    ptr.delete(e.pointerId);
    if (drag && drag.moved < 6 && e.type === 'pointerup' && S.R.playing) clickWorld(e.clientX, e.clientY);
    if (!ptr.size) drag = null;
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const cam = S.env.renderer.cam;
    cam.dist *= Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0012));
  }, { passive: false });
}
