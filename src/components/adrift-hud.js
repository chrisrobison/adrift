import { PanClient } from '../bus/pan.js';
import { cardinal } from '../data/constants.js';
import { adoptStyles } from './shared-styles.js';

const BARS = [
  ['hp', 'Health', 'var(--acc)'],
  ['water', 'Water', 'var(--wat)'],
  ['food', 'Food', 'var(--food)'],
  ['sta', 'Stamina', 'var(--sta)'],
  ['hull', 'Hull', '#c9d3d6'],
  ['fuel', 'Fuel', '#e8a33d']
];
const PXD = 3;

const CSS = `
#hud{position:fixed;inset:0;pointer-events:none;z-index:2}
#hud .glass,#hud button{pointer-events:auto}
#clock{position:absolute;top:14px;left:14px;border-radius:14px;padding:8px 14px;display:grid;gap:1px}
#clock b{font-size:19px;line-height:1.15}
#clock span{color:var(--dim);font-size:14px}
#tod em,#tod i{font-style:normal}
#compass{position:absolute;top:14px;left:50%;transform:translateX(-50%);width:min(440px,44vw);height:46px;border-radius:14px;overflow:hidden}
#cstrip{position:absolute;top:0;left:50%;height:100%}
#cstrip span{position:absolute;top:5px;font-size:13px;color:var(--dim);transform:translateX(-50%)}
#cstrip span.c{color:var(--ink);font-weight:800;font-size:15px}
#cstrip i{position:absolute;top:30px;width:1px;height:9px;background:var(--dim)}
#compass>u{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--acc)}
#topr{position:absolute;top:14px;right:14px;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;max-width:50vw}
#stats{position:absolute;left:14px;bottom:14px;width:236px;padding:12px 14px;border-radius:16px;display:grid;gap:7px}
.bar{display:grid;grid-template-columns:58px minmax(0,1fr) 28px;align-items:center;gap:8px;font-size:13px}
.bar i{display:block;height:8px;border-radius:99px;background:rgba(255,255,255,.13);overflow:hidden}
.bar i b{display:block;height:100%;border-radius:99px}
.bar em{font-style:normal;color:var(--dim);text-align:right;font-variant-numeric:tabular-nums}
.bar.low span,.bar.low em{color:var(--acc);font-weight:700}
#acts{position:absolute;right:14px;bottom:14px;display:flex;flex-direction:column;gap:8px;align-items:flex-end}
#acts .btn{background:var(--glass)}
#prompt{position:absolute;left:50%;bottom:92px;transform:translateX(-50%);padding:10px 18px;border-radius:18px;font-weight:600;max-width:calc(100% - 32px);text-align:center}
#prompt .pg{display:block;height:4px;border-radius:2px;background:var(--acc);margin-top:7px}
#tag{position:absolute;transform:translate(-50%,-100%);padding:4px 10px;border-radius:10px;font-size:13px;white-space:nowrap;pointer-events:none!important}
#touch{position:absolute;left:14px;bottom:14px;display:grid;grid-template-columns:repeat(3,58px);grid-template-rows:repeat(2,58px);gap:8px}
#touch button{border-radius:16px;font-size:15px;font-weight:700;background:var(--glass);border:1px solid var(--line);touch-action:none}
#touch .on{background:var(--acc);color:#230804}
@media (max-width:760px){
  #topr{flex-wrap:nowrap;max-width:none;gap:4px;right:10px}
  #topr .btn{padding:8px 9px}
  #clock{left:10px;padding:7px 11px}
  #clock b{font-size:17px}
  #clock span{font-size:12.5px}
  #tod i{display:none}
  #tod em{display:block}
  #compass{top:96px;width:min(320px,62vw)}
  #stats{top:148px;bottom:auto;left:10px;width:178px;padding:8px 10px;gap:5px}
  .bar{grid-template-columns:54px minmax(0,1fr) 26px;gap:6px}
  #prompt{bottom:160px}
}
`;

export class AdriftHud extends HTMLElement {
  #pan = new PanClient();
  #actsKey = '';
  #touchLab = 'Row';

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      let strip = '';
      for (let d = -360; d <= 720; d += 15) {
        const b = ((d % 360) + 360) % 360;
        strip += b % 45 === 0
          ? `<span class="${b % 90 === 0 ? 'c' : ''}" style="left:${d * PXD}px">${cardinal(b)}</span>`
          : `<i style="left:${d * PXD}px"></i>`;
      }
      const barsHtml = BARS.map(([k, n, c]) => `<div class="bar" id="bar-${k}"><span>${n}</span><i><b style="background:${c}"></b></i><em></em></div>`).join('');
      sr.innerHTML = `
        <div id="hud" hidden>
          <div id="clock" class="glass"><b id="day">Day 1</b><span id="tod">Dawn</span></div>
          <div id="compass" class="glass" hidden><div id="cstrip">${strip}</div><u></u></div>
          <div id="topr">
            <button class="btn glass" id="b-map">Chart<kbd>M</kbd></button>
            <button class="btn glass" id="b-pack">Pack<kbd>I</kbd></button>
            <button class="btn glass" id="b-log">Log<kbd>J</kbd></button>
            <button class="btn glass" id="b-menu">Menu</button>
          </div>
          <div id="stats" class="glass">${barsHtml}</div>
          <div id="acts"></div>
          <div id="prompt" class="glass" hidden></div>
          <div id="tag" class="glass" hidden></div>
          <div id="touch" hidden>
            <span></span><button data-k="w">Row</button><span></span>
            <button data-k="a">Left</button><button data-k="s">Back</button><button data-k="d">Right</button>
          </div>
        </div>
      `;

      sr.getElementById('b-map').addEventListener('click', () => this.#pan.pub('ui.sheet.toggle', { id: 'mapp' }));
      sr.getElementById('b-pack').addEventListener('click', () => this.#pan.pub('ui.sheet.toggle', { id: 'pack' }));
      sr.getElementById('b-log').addEventListener('click', () => this.#pan.pub('ui.sheet.toggle', { id: 'journal' }));
      sr.getElementById('b-menu').addEventListener('click', () => this.#pan.pub('ui.sheet.open', { id: 'menu' }));

      const actsEl = sr.getElementById('acts');
      actsEl.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        const act = b.dataset.act;
        if (act && act !== 'grab') this.#pan.pub('action.hud', { act });
      });
      actsEl.addEventListener('pointerdown', e => {
        const b = e.target.closest('[data-act="grab"]');
        if (b) this.#pan.pub('action.grab.down');
      });

      for (const b of sr.querySelectorAll('#touch button')) {
        const key = b.dataset.k;
        b.addEventListener('pointerdown', e => {
          e.preventDefault();
          b.setPointerCapture(e.pointerId);
          b.classList.add('on');
          this.#pan.pub('input.key', { key, down: true });
        });
        const up = () => {
          b.classList.remove('on');
          this.#pan.pub('input.key', { key, down: false });
        };
        b.addEventListener('pointerup', up);
        b.addEventListener('pointercancel', up);
        b.addEventListener('lostpointercapture', up);
      }
    }

    const sr = this.shadowRoot;
    const hud = sr.getElementById('hud');
    const compass = sr.getElementById('compass');
    const cstrip = sr.getElementById('cstrip');
    const tag = sr.getElementById('tag');
    const dayEl = sr.getElementById('day');
    const todEl = sr.getElementById('tod');
    const prEl = sr.getElementById('prompt');
    const actsEl = sr.getElementById('acts');
    const touchEl = sr.getElementById('touch');
    const touchW = sr.querySelector('#touch [data-k="w"]');
    const barEls = Object.fromEntries(BARS.map(([k]) => [k, sr.getElementById('bar-' + k)]));

    this.#pan.sub('game.state', ({ data }) => {
      if (!data) return;
      hud.hidden = !data.playing || !!data.over;
    });

    this.#pan.sub('input.keys.clear', () => {
      for (const b of sr.querySelectorAll('#touch button.on')) b.classList.remove('on');
    }, { retained: false });

    this.#pan.sub('hud.frame', ({ data }) => {
      if (!data) return;
      compass.hidden = !data.hasCompass;
      if (data.hasCompass) cstrip.style.transform = `translateX(${-data.heading * PXD}px)`;
      if (data.tag) {
        tag.hidden = false;
        tag.style.left = data.tag.x + 'px';
        tag.style.top = data.tag.y + 'px';
        tag.textContent = data.tag.text;
      } else {
        tag.hidden = true;
      }
    }, { retained: false });

    this.#pan.sub('hud.state', ({ data }) => {
      if (!data) return;
      touchEl.hidden = !data.coarse;
      barEls.fuel.hidden = !data.showFuel;
      for (const [k] of BARS) {
        const el = barEls[k], v = data.bars[k];
        el.querySelector('b').style.width = v + '%';
        el.querySelector('em').textContent = Math.round(v);
        el.classList.toggle('low', v < 25);
      }
      dayEl.textContent = 'Day ' + data.day;
      if (todEl.innerHTML !== data.todHtml) todEl.innerHTML = data.todHtml;
      prEl.hidden = data.promptHidden;
      if (prEl.innerHTML !== data.promptHtml) prEl.innerHTML = data.promptHtml;
      if (data.coarse && this.#touchLab !== data.touchLab) {
        this.#touchLab = data.touchLab;
        touchW.textContent = data.touchLab;
      }
      const key = data.acts.map(a => a.join(':')).join('|');
      if (key !== this.#actsKey) {
        this.#actsKey = key;
        actsEl.innerHTML = data.acts.map(([id, l]) => `<button class="btn glass" data-act="${id}">${l}</button>`).join('');
      }
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-hud')) customElements.define('adrift-hud', AdriftHud);
