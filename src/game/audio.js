import { pan } from '../bus/pan.js';
import { S, anyModal } from './state.js';

export const AU = { ctx: null, on: true, master: null, white: null, eng: null, sea: null, wind: null, rain: null };

export function resumeAudio() {
  if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume().catch(() => {});
}

export function audioInit() {
  if (AU.ctx) { resumeAudio(); return; }
  try {
    const A = new (window.AudioContext || window.webkitAudioContext)();
    AU.ctx = A;
    const len = A.sampleRate * 3;
    const brown = A.createBuffer(1, len, A.sampleRate), white = A.createBuffer(1, len, A.sampleRate);
    const bd = brown.getChannelData(0), wd = white.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; wd[i] = w; b = (b + 0.02 * w) / 1.02; bd[i] = b * 3.5; }
    AU.white = white;
    AU.master = A.createGain(); AU.master.gain.value = AU.on ? 0.8 : 0; AU.master.connect(A.destination);
    const loop = (buf, type, f, q) => {
      const s = A.createBufferSource(); s.buffer = buf; s.loop = true;
      const fl = A.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = A.createGain(); g.gain.value = 0;
      s.connect(fl).connect(g).connect(AU.master); s.start();
      return { f: fl, g };
    };
    const eo = A.createOscillator(); eo.type = 'sawtooth'; eo.frequency.value = 50;
    const ef = A.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 380; ef.Q.value = 2;
    const eg = A.createGain(); eg.gain.value = 0; eo.connect(ef).connect(eg).connect(AU.master); eo.start();
    AU.eng = { o: eo, g: eg, f: ef };
    AU.sea = loop(brown, 'lowpass', 420, 0.5);
    AU.wind = loop(white, 'bandpass', 700, 0.6);
    AU.rain = loop(white, 'highpass', 2600, 0.3);
  } catch (e) { AU.ctx = null; }
}

export function toggleSound() {
  AU.on = !AU.on;
  if (AU.master) AU.master.gain.value = AU.on ? 0.8 : 0;
  pan.pub('audio.state', { on: AU.on }, { retain: true });
}

export function audioUpdate() {
  const { R } = S;
  if (!AU.ctx || !R.playing) return;
  const c = AU.ctx.currentTime, t = R.time, sw = 0.5 + 0.5 * Math.sin(t * 0.9) * Math.sin(t * 0.37);
  const hs = S.env.ocean ? S.env.ocean.seaStats().hs : 1;
  if (R.over) {
    AU.sea.g.gain.setTargetAtTime(0.06, c, 0.5);
    AU.eng.g.gain.setTargetAtTime(0, c, 0.2);
    AU.wind.g.gain.setTargetAtTime(0, c, 0.5);
    AU.rain.g.gain.setTargetAtTime(0, c, 0.5);
    return;
  }
  AU.sea.g.gain.setTargetAtTime(0.2 + 0.12 * sw + 0.02 * hs, c, 0.3);
  AU.sea.f.frequency.setTargetAtTime(280 + 260 * sw, c, 0.3);
  const th = Math.abs(R.throttle || 0);
  AU.eng.g.gain.setTargetAtTime(R.engine && !anyModal() ? 0.05 + 0.04 * th : 0, c, 0.15);
  AU.eng.o.frequency.setTargetAtTime(48 + 46 * th + 3 * Math.sin(t * 9), c, 0.3);
  AU.eng.f.frequency.setTargetAtTime(300 + 500 * th, c, 0.3);
  AU.wind.g.gain.setTargetAtTime(Math.min(0.22, R.wx.wind * 0.009), c, 0.5);
  AU.wind.f.frequency.setTargetAtTime(450 + R.wx.wind * 35, c, 0.5);
  AU.rain.g.gain.setTargetAtTime(R.wx.rain * 0.16, c, 0.5);
}

export function playSfx(name) {
  const A = AU.ctx;
  if (!A || !AU.on) return;
  const t0 = A.currentTime;
  const env = (node, at, a, d, peak) => {
    const g = A.createGain();
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(peak, t0 + at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + a + d);
    node.connect(g).connect(AU.master);
  };
  const osc = (type, f0, f1, a, d, peak, at = 0) => {
    const o = A.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t0 + at);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + at + a + d);
    env(o, at, a, d, peak); o.start(t0 + at); o.stop(t0 + at + a + d + 0.05);
  };
  const noise = (type, f, q, a, d, peak, f1, at = 0) => {
    const s = A.createBufferSource(); s.buffer = AU.white;
    const fl = A.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0 + at);
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t0 + at + a + d);
    fl.Q.value = q; s.connect(fl); env(fl, at, a, d, peak); s.start(t0 + at); s.stop(t0 + at + a + d + 0.1);
  };
  if (name === 'grab') { osc('sine', 520, 780, 0.01, 0.15, 0.1); noise('bandpass', 1300, 0.8, 0.005, 0.3, 0.18); }
  else if (name === 'splash') noise('bandpass', 900, 0.7, 0.01, 0.5, 0.25);
  else if (name === 'craft') { osc('triangle', 440, 0, 0.01, 0.12, 0.12); osc('triangle', 660, 0, 0.01, 0.2, 0.12, 0.12); }
  else if (name === 'creak') { osc('sawtooth', 120, 70, 0.05, 0.7, 0.04); noise('lowpass', 500, 1, 0.02, 0.6, 0.2); }
  else if (name === 'alarm') for (let i = 0; i < 3; i++) osc('sawtooth', 70, 58, 0.02, 0.25, 0.07, i * 0.35);
  else if (name === 'bite') { noise('lowpass', 600, 1, 0.005, 0.35, 0.5); osc('sine', 90, 40, 0.005, 0.4, 0.4); }
  else if (name === 'hit') { osc('sine', 150, 60, 0.005, 0.25, 0.4); noise('bandpass', 700, 1, 0.005, 0.2, 0.3); }
  else if (name === 'flare') noise('bandpass', 400, 2, 0.05, 1.4, 0.3, 3000);
  else if (name === 'horn') { osc('sawtooth', 98, 0, 0.3, 2.4, 0.05); osc('sawtooth', 147, 0, 0.3, 2.4, 0.035); }
  else if (name === 'thunder') noise('lowpass', 220, 0.5, 0.05, 3.5, 0.7, 60);
  else if (name === 'blip') osc('sine', 880, 0, 0.005, 0.12, 0.1);
  else if (name === 'clue') { osc('sine', 392, 0, 0.02, 0.9, 0.09); osc('sine', 587, 0, 0.02, 1.2, 0.08, 0.16); osc('sine', 784, 0, 0.02, 1.5, 0.05, 0.32); }
  else if (name === 'start') { noise('bandpass', 300, 1.5, 0.02, 0.35, 0.3, 900); osc('sawtooth', 30, 60, 0.3, 0.6, 0.06, 0.25); }
}

export function bindAudioBus() {
  pan.pub('audio.state', { on: AU.on }, { retain: true });
  pan.sub('sfx.play', msg => { if (msg.data?.name) playSfx(msg.data.name); }, { retained: false });
  pan.sub('audio.toggle', () => toggleSound(), { retained: false });
  pan.sub('audio.resume', () => resumeAudio(), { retained: false });
}
