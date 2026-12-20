import { SAVE_KEY } from '../data/constants.js';
import { S } from './state.js';

export function saveGame() {
  if (!S.G || S.R.over || !S.R.playing) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S.G)); } catch (e) { /* storage unavailable */ }
}

export function readSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    return s && s.v === 1 && s.stats ? s : null;
  } catch (e) { return null; }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
}
