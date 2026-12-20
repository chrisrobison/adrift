import { PanClient } from '../bus/pan.js';
import { adoptStyles, swatch } from './shared-styles.js';

export class AdriftPack extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog" aria-modal="true" aria-label="Pack and crafting">
            <header><h2>Pack</h2><button class="btn x">Close</button></header>
            <div class="cols">
              <section><h3>Supplies</h3><div id="inv"></div></section>
              <section><h3>Make and build</h3><div id="recipes"></div></section>
            </div>
          </div>
        </div>
      `;
      sr.getElementById('sheet').addEventListener('click', e => {
        if (e.target.id === 'sheet' || e.target.closest('.x')) {
          this.#pan.pub('ui.sheet.close', { id: 'pack' });
          return;
        }
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.use) this.#pan.pub('action.use', { key: b.dataset.use });
        else if (b.dataset.craft) this.#pan.pub('action.craft', { id: b.dataset.craft });
        else if (b.dataset.drink) this.#pan.pub('action.drink', { key: b.dataset.drink });
        else if (b.dataset.chart) this.#pan.pub('ui.sheet.open', { id: 'mapp' });
        else if (b.dataset.fuel) this.#pan.pub('action.fuel.pour', { auto: false });
      });
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const invEl = sr.getElementById('inv');
    const recEl = sr.getElementById('recipes');

    this.#pan.sub('ui.sheet.active', ({ data }) => {
      const open = data?.id === 'pack';
      const wasHidden = sheet.hidden;
      sheet.hidden = !open;
      if (open && wasHidden) sr.querySelector('button')?.focus({ preventScroll: true });
    });

    this.#pan.sub('pack.state', ({ data }) => {
      if (!data) return;
      const rows = [];
      for (const st of data.stores) {
        rows.push(`<div class="it">${swatch('#5cc8f2')}<div>${st.n}<small>${st.sub}</small></div><button class="btn" data-drink="${st.k}" ${st.canDrink ? '' : 'disabled'}>Drink</button></div>`);
      }
      for (const it of data.items) {
        const btn = it.useLabel ? `<button class="btn" data-use="${it.k}">${it.useLabel}</button>`
          : it.isChart ? '<button class="btn" data-chart="1">Open</button>'
          : it.canFuelBtn ? `<button class="btn" data-fuel="1" ${it.fuelEnabled ? '' : 'disabled'}>Fill tank</button>`
          : '<span></span>';
        rows.push(`<div class="it">${swatch(it.c)}<div>${it.n}${it.qty > 1 ? ' ×' + it.qty : ''}<small>${it.d}</small></div>${btn}</div>`);
      }
      invEl.innerHTML = rows.join('') || '<p class="empty">Nothing yet.</p>';
      recEl.innerHTML = data.recipes.map(r => {
        const need = r.needs.map(n => `<b class="${n.ok ? 'ok' : 'no'}">${n.text}</b>`).join(', ');
        return `<div class="it">${swatch(r.sw)}<div>${r.n}${r.status ? ` <span class="need">· ${r.status}</span>` : ''}<small>${r.d}</small><small class="need">Needs ${need}</small></div><button class="btn${r.ok ? ' pri' : ''}" data-craft="${r.id}" ${r.ok ? '' : 'disabled'}>${r.label}</button></div>`;
      }).join('');
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-pack')) customElements.define('adrift-pack', AdriftPack);
