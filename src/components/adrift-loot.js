import { PanClient } from '../bus/pan.js';
import { adoptStyles, swatch } from './shared-styles.js';

const CSS = `.card{width:min(560px,100%)}`;

export class AdriftLoot extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog" aria-modal="true">
            <header><h2 id="loot-t">Container</h2><button class="btn x">Close</button></header>
            <p id="loot-d"></p>
            <div id="loot-list"></div>
            <p class="row" style="margin-top:14px"><button id="loot-all" class="btn pri">Take everything</button></p>
          </div>
        </div>
      `;
      sr.getElementById('sheet').addEventListener('click', e => {
        if (e.target.id === 'sheet' || e.target.closest('.x')) {
          this.#pan.pub('ui.sheet.close', { id: 'loot' });
          return;
        }
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.take) this.#pan.pub('action.loot.take', { key: b.dataset.take });
        else if (b.id === 'loot-all') this.#pan.pub('action.loot.all');
      });
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const titleEl = sr.getElementById('loot-t');
    const descEl = sr.getElementById('loot-d');
    const listEl = sr.getElementById('loot-list');
    const allBtn = sr.getElementById('loot-all');

    this.#pan.sub('ui.sheet.active', ({ data }) => {
      const open = data?.id === 'loot';
      const wasHidden = sheet.hidden;
      sheet.hidden = !open;
      if (open && wasHidden) sr.querySelector('button')?.focus({ preventScroll: true });
    });

    this.#pan.sub('loot.state', ({ data }) => {
      if (!data) return;
      titleEl.textContent = data.title;
      descEl.textContent = data.desc;
      listEl.innerHTML = data.items.map(it =>
        `<div class="it">${swatch(it.c)}<div>${it.n}${it.qty > 1 ? ' ×' + it.qty : ''}<small>${it.d}</small></div><button class="btn" data-take="${it.k}">Take</button></div>`
      ).join('') || '<p class="empty">Empty.</p>';
      allBtn.disabled = !data.items.length;
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-loot')) customElements.define('adrift-loot', AdriftLoot);
