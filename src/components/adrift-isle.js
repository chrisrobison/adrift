import { PanClient } from '../bus/pan.js';
import { adoptStyles, swatch } from './shared-styles.js';

const CSS = `
.sheet{place-items:end end;background:none;pointer-events:none}
.card{width:min(440px,100%);pointer-events:auto;max-height:calc(100dvh - 90px);margin-bottom:60px}
`;

export class AdriftIsle extends HTMLElement {
  #pan = new PanClient();
  #kind = null;

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog">
            <header><h2 id="isle-t">Island</h2><button class="btn" id="isle-x">Close</button></header>
            <p id="isle-d"></p>
            <div id="isle-acts"></div>
          </div>
        </div>
      `;
      sr.getElementById('sheet').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.id === 'isle-x') { this.#pan.pub('ui.place.close'); return; }
        if (b.dataset.ia !== undefined && this.#kind) {
          this.#pan.pub('action.place.do', { kind: this.#kind, index: +b.dataset.ia });
        }
      });
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const titleEl = sr.getElementById('isle-t');
    const descEl = sr.getElementById('isle-d');
    const actsEl = sr.getElementById('isle-acts');

    this.#pan.sub('place.state', ({ data }) => {
      if (!data || !data.open) {
        sheet.hidden = true;
        this.#kind = null;
        return;
      }
      this.#kind = data.kind;
      titleEl.textContent = data.title;
      descEl.textContent = data.desc;
      actsEl.innerHTML = data.actions.map((a, i) =>
        `<div class="it">${swatch(data.kind === 'light' ? '#ffd27a' : '#8fb36b')}<div>${a.n}<small>${a.d}</small></div><button class="btn${a.ok ? ' pri' : ''}" data-ia="${i}" ${a.ok ? '' : 'disabled'}>${a.btn}</button></div>`
      ).join('');
      sheet.hidden = false;
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-isle')) customElements.define('adrift-isle', AdriftIsle);
