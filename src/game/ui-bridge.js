import { pan } from '../bus/pan.js';
import { TANK, dayOf, hourOf, period } from '../data/constants.js';
import { ITEMS, FLOT, YACHT_LOOT, fmtLoot } from '../data/items.js';
import { RECIPES, RAFT_SLOTS } from '../data/recipes.js';
import { CLUES } from '../data/clues.js';
import { WEATHER } from '../data/weather.js';
import { clamp } from '../math/mat4.js';
import { S, COARSE, has, hasClue, addInv, contType, cluePlace, delayTip, toast, sfx, anyModal } from './state.js';
import { saveGame, readSave, clearSave } from './save.js';
import { audioInit } from './audio.js';
import { newGame, loadGame } from './world.js';
import { pourFuel, toggleEngine } from './boat.js';
import { targetText, interact } from './flotsam.js';
import { strike } from './shark.js';
import { fishAction } from './fishing.js';
import { signal } from './ships.js';
import { useItem, drinkStore, canCraft, craft } from './survival.js';
import { placeActions, placeDo } from './foot.js';

const useLabel = k => ITEMS[k].use.water && !ITEMS[k].use.food ? 'Drink' : ITEMS[k].use.food ? 'Eat' : 'Use';

export function createUIBridge(canvas) {
  let lootCtx = null;
  let clueAfter = null;
  let hudT = 0;

  function publishPack() {
    const G = S.G, inv = G.inv;
    const stores = [];
    const addStore = (k, n, v) => stores.push({
      k, n, canDrink: v >= 1,
      sub: v >= 1 ? Math.floor(v) + ' drink' + (v >= 2 ? 's' : '') + ' of fresh water stored' : 'Filling. ' + Math.round(v * 100) + '% of a drink so far.'
    });
    if (G.boat.collector) addStore('collector', 'Rain catcher', G.boat.cw);
    if (G.boat.still) addStore('still', 'Solar still', G.boat.sw);

    const keys = Object.keys(inv).filter(k => inv[k] > 0 && ITEMS[k])
      .sort((a, b) => (ITEMS[b].use ? 1 : 0) - (ITEMS[a].use ? 1 : 0) || ITEMS[a].n.localeCompare(ITEMS[b].n));
    const items = keys.map(k => {
      const it = ITEMS[k];
      return {
        k, n: it.n, d: it.d, c: it.c, qty: inv[k],
        useLabel: it.use ? useLabel(k) : '',
        isChart: k === 'chart',
        canFuelBtn: k === 'fuel' && G.boat.motor,
        fuelEnabled: G.boat.tank <= TANK - 10
      };
    });

    const recipes = RECIPES.map(r => {
      const ok = canCraft(r);
      const status = r.one && has(r.one) ? 'made'
        : r.build === 'raft' ? G.boat.sec + ' of ' + RAFT_SLOTS.length + ' built'
        : r.build === 'patch' ? 'hull ' + Math.round(G.stats.hull) + '%'
        : r.build && G.boat[r.build] ? 'built' : '';
      const needs = Object.entries(r.need).map(([k, n]) => ({
        ok: (inv[k] || 0) >= n,
        text: ITEMS[k].n + (n > 1 ? ' ×' + n : '')
      })).concat((r.tools || []).map(k => ({
        ok: has(k),
        text: ITEMS[k].n + ' (kept)'
      })));
      const sw = r.out ? ITEMS[Object.keys(r.out)[0]].c : r.build === 'patch' ? '#8b9399' : '#a0703d';
      const label = r.build === 'patch' ? 'Repair' : r.build ? 'Build' : 'Make';
      return { id: r.id, n: r.n, d: r.d, sw, status, needs, ok, label };
    });

    pan.pub('pack.state', { stores, items, recipes }, { retain: true });
  }

  function publishChart() {
    const G = S.G, R = S.R;
    const leadsSet = new Set();
    for (const id of G.clues) {
      const c = CLUES.find(q => q.id === id);
      if (c && c.next && !hasClue(c.next)) leadsSet.add(c.next);
    }
    const leads = [];
    for (const id of leadsSet) { const p = cluePlace(id); if (p) leads.push(p); }
    const at = R.foot || G.boat;
    pan.pub('chart.state', {
      t: G.t,
      isl: G.isl,
      track: G.track,
      boat: { x: G.boat.x, z: G.boat.z, yaw: G.boat.yaw },
      at: { x: at.x, z: at.z, yaw: at.yaw },
      hasCompass: has('compass'),
      leads
    }, { retain: true });
  }

  function publishJournal() {
    const G = S.G, n = G.clues.length;
    const entries = [...G.clues].reverse().map(id => {
      const c = CLUES.find(q => q.id === id);
      return { t: c.t, w: c.w, x: c.x, lead: c.next && !hasClue(c.next) ? c.lead : '' };
    });
    pan.pub('journal.state', { count: n, total: CLUES.length, entries }, { retain: true });
  }

  function publishLoot() {
    if (!lootCtx) return;
    const { kind, o } = lootCtx;
    const L = Object.entries(o.loot).filter(([, n]) => n > 0);
    const title = kind === 'yacht' ? 'Derelict yacht' : contType(o) + ' container';
    const desc = kind === 'yacht'
      ? 'The cabin smells of mildew. The Marguerite\'s owners left in a hurry: there are still clothes in the lockers and tins in the galley.'
      : o.special ? (L.length ? 'Packed around the crates of relics: a few things you can use.' : 'Only the stolen relics are left. They won\'t help you survive.')
      : L.length ? 'The doors grind open on a jumble of cargo.' : 'Nothing useful left inside.';
    const items = L.map(([k, qty]) => ({ k, qty, n: ITEMS[k].n, d: ITEMS[k].d, c: ITEMS[k].c }));
    pan.pub('loot.state', { title, desc, items }, { retain: true });
  }

  function publishPlace(kind) {
    const G = S.G, R = S.R, I = R.ashore;
    if (!I) return;
    const s = G.isl[I.id], F = R.foot;
    R.place = { kind, x: F.x, z: F.z };
    S.ui.placeOpen = true;
    const title = kind === 'light' ? 'Long Key lighthouse' : I.n;
    const desc = kind === 'light'
      ? (G.lh.gen ? 'The generator thuds away below the stairs. The radio\'s dials glow amber.' : 'Dust, gull feathers, a dead generator and a long-range radio. The generator\'s tank is dry.' + (has('fuel') ? ' You have ' + G.inv.fuel + ' can' + (G.inv.fuel > 1 ? 's' : '') + ' of fuel.' : ''))
      : (s.fire ? (s.lit > G.t ? 'Your signal fire is burning.' : 'Your signal fire is built and ready to light.') : 'A good open spot for a camp, in view of the sea.');
    const actions = placeActions(kind).map(a => ({
      n: a.n, d: a.d, ok: a.ok,
      btn: a.hrs ? (Math.round(a.hrs * 2) / 2) + ' h' : a.end ? 'Call' : 'Now'
    }));
    pan.pub('place.state', { open: true, kind, title, desc, actions }, { retain: true });
  }

  function closePlace() {
    S.R.place = null;
    S.ui.placeOpen = false;
    pan.pub('place.state', { open: false }, { retain: true });
    canvas.focus({ preventScroll: true });
  }

  function openSheet(id) {
    if (S.ui.activeModal === 'clue' && id !== 'clue') clueAfter = null;
    S.ui.activeModal = id;
    S.R.keys.clear();
    pan.pub('input.keys.clear');
    if (id === 'pack') publishPack();
    else if (id === 'mapp') publishChart();
    else if (id === 'journal') publishJournal();
    else if (id === 'loot') publishLoot();
    pan.pub('ui.sheet.active', { id }, { retain: true });
  }

  function closeSheet(id) {
    if (id && S.ui.activeModal !== id) return;
    S.ui.activeModal = null;
    pan.pub('ui.sheet.active', { id: null }, { retain: true });
    canvas.focus({ preventScroll: true });
  }

  function closeClue(toLog) {
    closeSheet('clue');
    const f = clueAfter;
    clueAfter = null;
    if (toLog) openSheet('journal');
    else if (f) f();
  }

  function openClue(id, after) {
    const c = CLUES.find(q => q.id === id);
    if (!c) return;
    clueAfter = after || null;
    pan.pub('clue.state', { num: S.G.clues.length, total: CLUES.length, title: c.t, where: c.w, text: c.x, lead: c.lead }, { retain: true });
    openSheet('clue');
    if (!S.G.tips.log) {
      S.G.tips.log = 1;
      delayTip(() => toast('Clues are kept in your log (J). Places they point to are marked on your chart.'), 1200);
    }
  }

  function openLoot(kind, o) {
    lootCtx = { kind, o };
    if (kind === 'yacht' && !o.loot) { o.loot = { ...YACHT_LOOT }; o.looted = true; }
    if (kind === 'yacht' && !hasClue('yacht')) {
      S.G.clues.push('yacht');
      sfx('clue');
      openClue('yacht', () => openLoot(kind, o));
      return;
    }
    openSheet('loot');
  }

  function start() {
    S.R.playing = true;
    S.ui.activeModal = null;
    S.ui.placeOpen = false;
    pan.pub('intro.state', { visible: false, coarse: COARSE }, { retain: true });
    pan.pub('game.end', { visible: false }, { retain: true });
    pan.pub('ui.sheet.active', { id: null }, { retain: true });
    pan.pub('place.state', { open: false }, { retain: true });
    pan.pub('game.state', { playing: true, over: false }, { retain: true });
    const cam = S.env.renderer.cam;
    cam.yaw = S.G.boat.yaw + Math.PI; cam.user = 0;
    audioInit();
    saveGame();
  }

  // Subscribe to all PAN UI/action commands
  pan.sub('ui.sheet.open', ({ data }) => { if (data?.id) openSheet(data.id); }, { retained: false });
  pan.sub('ui.sheet.close', ({ data }) => closeSheet(data?.id), { retained: false });
  pan.sub('ui.sheet.closeAll', () => { clueAfter = null; closeSheet(); }, { retained: false });
  pan.sub('ui.sheet.toggle', ({ data }) => {
    if (!data?.id) return;
    if (S.ui.activeModal === data.id) closeSheet(data.id);
    else openSheet(data.id);
  }, { retained: false });

  pan.sub('ui.clue.show', ({ data }) => { if (data?.id) openClue(data.id, data.after); }, { retained: false });
  pan.sub('ui.clue.close', ({ data }) => closeClue(!!data?.toLog), { retained: false });
  pan.sub('ui.loot.open', ({ data }) => { if (data) openLoot(data.kind, data.o); }, { retained: false });
  pan.sub('ui.place.open', ({ data }) => { if (data?.kind) publishPlace(data.kind); }, { retained: false });
  pan.sub('ui.place.close', () => closePlace(), { retained: false });

  pan.sub('action.use', ({ data }) => { if (data?.key) { useItem(data.key); publishPack(); } }, { retained: false });
  pan.sub('action.craft', ({ data }) => { if (data?.id) { craft(RECIPES.find(r => r.id === data.id)); publishPack(); } }, { retained: false });
  pan.sub('action.drink', ({ data }) => { if (data?.key) { drinkStore(data.key); publishPack(); } }, { retained: false });
  pan.sub('action.fuel.pour', ({ data }) => { pourFuel(!!data?.auto); if (S.ui.activeModal === 'pack') publishPack(); }, { retained: false });

  pan.sub('action.loot.take', ({ data }) => {
    if (!lootCtx || !data?.key) return;
    const o = lootCtx.o;
    addInv({ [data.key]: o.loot[data.key] });
    o.loot[data.key] = 0;
    S.G.sum.salv++;
    sfx('grab');
    publishLoot();
  }, { retained: false });

  pan.sub('action.loot.all', () => {
    if (!lootCtx) return;
    const o = lootCtx.o, got = fmtLoot(o.loot);
    addInv(o.loot);
    for (const k in o.loot) o.loot[k] = 0;
    S.G.sum.salv++;
    sfx('grab');
    toast('Took: ' + got);
    closeSheet('loot');
  }, { retained: false });

  pan.sub('action.place.do', ({ data }) => { if (data) placeDo(data.kind, data.index); }, { retained: false });

  pan.sub('action.hud', ({ data }) => {
    const a = data?.act;
    if (a === 'strike') strike();
    else if (a === 'fish') fishAction();
    else if (a === 'signal') signal();
    else if (a === 'engine') toggleEngine();
    else if (a === 'refuel') pourFuel(false);
    else if (a === 'zoom') { if (S.R.keys.has('z')) S.R.keys.delete('z'); else S.R.keys.add('z'); }
  }, { retained: false });

  pan.sub('action.grab.down', () => { S.R.keys.add('e'); interact(); }, { retained: false });

  pan.sub('game.save', () => saveGame(), { retained: false });
  pan.sub('game.new', () => { clearSave(); newGame(); start(); }, { retained: false });
  pan.sub('game.continue', () => { const s = readSave(); if (s) loadGame(s); start(); }, { retained: false });
  pan.sub('game.restart', () => { clearSave(); closeSheet('menu'); closePlace(); newGame(); start(); }, { retained: false });

  function hudTick(dt) {
    const G = S.G, R = S.R, ren = S.env.renderer;
    if (!R.playing || !G) return;

    // High-frequency HUD frame (compass + projected target tag)
    let tag = null;
    const t = R.target;
    if (t && t.o && t.k !== 'isle' && !anyModal()) {
      const p = ren.project([t.o.x, ren.cam.y + (t.k === 'flot' ? 0.9 : t.k === 'cont' ? 2.3 : 4.5), t.o.z]);
      if (p) {
        tag = {
          x: p[0], y: p[1],
          text: t.k === 'flot' ? FLOT[t.o.t].n : t.k === 'cont' ? (t.o.open ? contType(t.o) + ' container' : 'Shipping container') : 'Derelict yacht'
        };
      }
    }
    pan.pub('hud.frame', { hasCompass: has('compass'), heading: ren.viewHeading(), tag });

    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.1;

    const st = G.stats;
    const bars = {
      hp: clamp(st.hp, 0, 100),
      water: clamp(st.water, 0, 100),
      food: clamp(st.food, 0, 100),
      sta: clamp(st.sta, 0, 100),
      hull: clamp(st.hull, 0, 100),
      fuel: clamp(G.boat.tank / TANK * 100, 0, 100)
    };
    const h = hourOf(G.t);
    const todHtml = `<em>${has('watch') ? String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0') : period(h)}</em><i> · </i><em>${WEATHER[G.weather.cur].n}</em>`;

    let promptHtml = '';
    if (R.forcing) promptHtml = `Forcing the doors… <span class="pg" style="width:${Math.round(R.forcing.p / R.forcing.need * 100)}%"></span>`;
    else if (R.target) promptHtml = targetText(R.target).replace(/^Hold E:/, COARSE ? 'Hold Grab:' : 'Hold E:').replace(/^E:/, COARSE ? (R.ashore ? 'Tap Use:' : 'Tap Grab:') : 'E:');
    else if (R.tired) promptHtml = 'Catching your breath…';

    const acts = [];
    if (R.shark && R.shark.st !== 'leave' && R.shark.st !== 'flee' && !R.ashore) acts.push(['strike', COARSE ? 'Strike' : 'Strike (Space)']);
    if (has('rod') && !R.ashore) acts.push(['fish', R.fish.st === 'bite' ? 'Reel in now! (F)' : R.fish.st === 'cast' ? 'Reel in (F)' : 'Fish (F)']);
    if (G.boat.motor && !R.ashore) acts.push(['engine', (R.engine ? 'Stop motor' : 'Start motor') + (COARSE ? '' : ' (R)')]);
    if (G.boat.motor && !R.ashore && has('fuel') && G.boat.tank <= TANK - 10) acts.push(['refuel', 'Pour fuel (' + G.inv.fuel + ')']);
    if ((has('flare') || has('mirror')) && !R.rescue) acts.push(['signal', (has('mirror') && R.sun[1] > 0.1 && R.wx.cloud <= 0.8 ? 'Flash mirror' : 'Fire flare (' + (G.inv.flare || 0) + ')') + (COARSE ? '' : ' (G)')]);
    if (COARSE && has('binoculars')) acts.push(['zoom', 'Binoculars']);
    if (COARSE && R.target) acts.push(['grab', R.ashore ? 'Use' : 'Grab / use']);

    pan.pub('hud.state', {
      bars,
      showFuel: !!G.boat.motor,
      day: dayOf(G.t),
      todHtml,
      promptHtml,
      promptHidden: !promptHtml || anyModal(),
      acts,
      coarse: COARSE,
      touchLab: R.ashore ? 'Walk' : R.engine ? 'Ahead' : 'Row'
    }, { retain: true });
  }

  return { start, hudTick };
}
