import { PanClient } from '../bus/pan.js';
import { LANE_Z, WRECK, toBearing, cardinal } from '../data/constants.js';
import { ISLANDS, islRf, fireSpot } from '../data/islands.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `
.card{width:min(760px,100%)}
#chart{display:block;margin:0 auto;height:min(calc(100dvh - 220px),640px);min-height:240px;width:auto;max-width:100%;aspect-ratio:900/818;object-fit:contain;border-radius:14px;background:#cfe5ea;touch-action:none}
`;

export class AdriftChart extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog" aria-modal="true" aria-label="Sea chart">
            <header><h2>Sea chart</h2><button class="btn x">Close</button></header>
            <canvas id="chart" width="900" height="818"></canvas>
            <p id="chartnote" class="need"></p>
          </div>
        </div>
      `;
      sr.getElementById('sheet').addEventListener('click', e => {
        if (e.target.id === 'sheet' || e.target.closest('.x')) this.#pan.pub('ui.sheet.close', { id: 'mapp' });
      });
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const cv = sr.getElementById('chart');
    const noteEl = sr.getElementById('chartnote');

    this.#pan.sub('ui.sheet.active', ({ data }) => {
      const open = data?.id === 'mapp';
      const wasHidden = sheet.hidden;
      sheet.hidden = !open;
      if (open && wasHidden) sr.querySelector('button')?.focus({ preventScroll: true });
    });

    this.#pan.sub('chart.state', ({ data }) => {
      if (!data) return;
      this.#draw(cv, noteEl, data);
    });
  }

  #draw(cv, noteEl, data) {
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    const x0 = -2700, x1 = 3700, z0 = -5000, z1 = 1800;
    const sc = Math.min(W / (x1 - x0), H / (z1 - z0)), ox = (W - (x1 - x0) * sc) / 2, oz = (H - (z1 - z0) * sc) / 2;
    const P2 = (x, z) => [ox + (x - x0) * sc, oz + (z - z0) * sc];
    const font = (s, w = 600) => `${w} ${s}px Manrope, system-ui, sans-serif`;

    ctx.fillStyle = '#cfe5ea'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(30,90,110,.16)'; ctx.lineWidth = 1;
    for (let x = -2000; x <= 3000; x += 1000) { const [a] = P2(x, 0); ctx.beginPath(); ctx.moveTo(a, 0); ctx.lineTo(a, H); ctx.stroke(); }
    for (let z = -5000; z <= 1000; z += 1000) { const [, b] = P2(0, z); ctx.beginPath(); ctx.moveTo(0, b); ctx.lineTo(W, b); ctx.stroke(); }

    ctx.setLineDash([14, 10]); ctx.strokeStyle = '#1d5d72'; ctx.lineWidth = 2.5;
    const [, ly] = P2(0, LANE_Z); ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#1d5d72'; ctx.font = font(21); ctx.textAlign = 'left';
    ctx.fillText('Shipping lane: ships pass every day or two', 16, ly - 10);

    for (const I of ISLANDS) {
      for (const [k, fill] of [[1, '#e9dab0'], [0.72, '#93b56c']]) {
        ctx.beginPath();
        for (let i = 0; i <= 64; i++) {
          const th = i / 64 * 2 * Math.PI, r = islRf(I, th) * k, p = P2(I.x + Math.cos(th) * r, I.z + Math.sin(th) * r);
          i ? ctx.lineTo(...p) : ctx.moveTo(...p);
        }
        ctx.fillStyle = fill; ctx.fill();
        if (k === 1) { ctx.strokeStyle = '#8a7a52'; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
      const [px, py] = P2(I.x, I.z - islRf(I, -Math.PI / 2));
      ctx.fillStyle = '#13242e'; ctx.font = font(23, 700); ctx.textAlign = 'center';
      ctx.fillText(I.n, px, py - 10);
      const s = data.isl[I.id];
      if (s?.fire) {
        const fs = fireSpot(I), q = P2(I.x + fs[0], I.z + fs[1]);
        ctx.fillStyle = s.lit > data.t ? '#ff6a55' : '#7a5230';
        ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, 7); ctx.fill();
      }
    }

    const [wx, wz] = P2(...WRECK);
    ctx.strokeStyle = '#a3261b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(wx - 8, wz - 8); ctx.lineTo(wx + 8, wz + 8); ctx.moveTo(wx + 8, wz - 8); ctx.lineTo(wx - 8, wz + 8); ctx.stroke();
    ctx.fillStyle = '#7a1e15'; ctx.font = font(19); ctx.textAlign = 'right'; ctx.fillText('Halcyon Star sank here', wx - 14, wz - 12); ctx.textAlign = 'left';

    const [yx, yz] = P2(-410, 1128);
    ctx.strokeStyle = '#13242e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(yx, yz, 7, 0, 7); ctx.stroke();
    ctx.fillStyle = '#13242e'; ctx.fillText('Yacht reported adrift', yx + 12, yz + 6);

    const ca = P2(-2300, 1400), cb = P2(-1500, 1180);
    ctx.strokeStyle = '#2a6f86'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(...ca); ctx.lineTo(...cb); ctx.stroke();
    const ang = Math.atan2(cb[1] - ca[1], cb[0] - ca[0]);
    ctx.beginPath(); ctx.moveTo(...cb); ctx.lineTo(cb[0] - 14 * Math.cos(ang - 0.4), cb[1] - 14 * Math.sin(ang - 0.4)); ctx.lineTo(cb[0] - 14 * Math.cos(ang + 0.4), cb[1] - 14 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fillStyle = '#2a6f86'; ctx.fill();
    ctx.fillText('Current, about half a knot', ca[0] - 10, ca[1] + 30);

    if (data.track.length > 1) {
      ctx.setLineDash([4, 6]); ctx.strokeStyle = '#a3261b'; ctx.lineWidth = 2; ctx.beginPath();
      data.track.forEach((p, i) => { const q = P2(p[0], p[1]); i ? ctx.lineTo(...q) : ctx.moveTo(...q); });
      ctx.lineTo(...P2(data.boat.x, data.boat.z)); ctx.stroke(); ctx.setLineDash([]);
    }

    for (const p of data.leads) {
      const [qx, qz] = P2(p[0], p[1]);
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(qx, qz, 14, 0, 7); ctx.stroke();
      ctx.fillStyle = '#c0392b'; ctx.font = font(20, 800); ctx.textAlign = 'center'; ctx.fillText('?', qx, qz + 7);
      if (p[2]) { ctx.font = font(17, 700); ctx.textAlign = 'left'; ctx.fillText(p[2], qx + 18, qz + 6); }
    }

    const at = data.at;
    const [bx, bz] = P2(at.x, at.z);
    ctx.fillStyle = '#ff6a55'; ctx.strokeStyle = '#3a0c06'; ctx.lineWidth = 2;
    if (data.hasCompass) {
      const h = at.yaw;
      ctx.save(); ctx.translate(bx, bz); ctx.rotate(Math.atan2(Math.cos(h), Math.sin(h)) + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(10, 12); ctx.lineTo(0, 6); ctx.lineTo(-10, 12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    } else { ctx.beginPath(); ctx.arc(bx, bz, 9, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#a3261b'; ctx.font = font(20, 800); ctx.textAlign = 'left'; ctx.fillText('You', bx + 14, bz + 26);

    ctx.save(); ctx.translate(W - 50, 70);
    ctx.fillStyle = '#13242e'; ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(13, 6); ctx.lineTo(0, -4); ctx.lineTo(-13, 6); ctx.closePath(); ctx.fill();
    ctx.font = font(24, 800); ctx.textAlign = 'center'; ctx.fillText('N', 0, 34); ctx.restore();

    const [s0] = P2(0, 0), [s1] = P2(1000, 0);
    ctx.fillStyle = '#13242e'; ctx.fillRect(24, H - 34, s1 - s0, 6); ctx.font = font(18); ctx.textAlign = 'left'; ctx.fillText('1 km', 24, H - 44);

    const isl = ISLANDS.map(I => ({ I, d: Math.hypot(I.x - at.x, I.z - at.z) - I.R, b: toBearing(I.x - at.x, I.z - at.z) })).sort((a, b) => a.d - b.d).slice(0, 2);
    const islTxt = isl.map(o => `${o.I.n}: ${o.d < 1000 ? Math.round(o.d / 10) * 10 + ' m' : (o.d / 1000).toFixed(1) + ' km'} away, bearing ${Math.round(o.b)}° (${cardinal(o.b)})`).join('. ');
    const brg = toBearing(Math.sin(at.yaw), Math.cos(at.yaw));
    noteEl.textContent = (data.leads.length ? 'Red circles mark places your clues point to. ' : '') +
      (data.hasCompass ? `Your compass reads ${Math.round(brg)}° (${cardinal(brg)}). ` : 'The chart shows where you are, but not which way you are facing. Work that out from the sun or stars, or make a compass. ') +
      islTxt + '.';
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-chart')) customElements.define('adrift-chart', AdriftChart);
