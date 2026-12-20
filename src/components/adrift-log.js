import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `.card{width:min(680px,100%)}`;

export class AdriftLog extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog" aria-modal="true" aria-label="Log">
            <header><h2>Log</h2><button class="btn x">Close</button></header>
            <p class="need" id="j-n"></p>
            <div id="j-list"></div>
          </div>
        </div>
      `;
      sr.getElementById('sheet').addEventListener('click', e => {
        if (e.target.id === 'sheet' || e.target.closest('.x')) this.#pan.pub('ui.sheet.close', { id: 'journal' });
      });
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const nEl = sr.getElementById('j-n');
    const listEl = sr.getElementById('j-list');

    this.#pan.sub('ui.sheet.active', ({ data }) => {
      const open = data?.id === 'journal';
      const wasHidden = sheet.hidden;
      sheet.hidden = !open;
      if (open && wasHidden) sr.querySelector('button')?.focus({ preventScroll: true });
    });

    this.#pan.sub('journal.state', ({ data }) => {
      if (!data) return;
      nEl.textContent = data.count ? `${data.count} of ${data.total} clues. Newest first.` : '';
      listEl.innerHTML = data.entries.length
        ? data.entries.map(e => `<div class="jc"><h3>${e.t}</h3><small class="need">${e.w}</small><blockquote class="paper">${e.x}</blockquote>${e.lead ? `<p class="lead">${e.lead}</p>` : ''}</div>`).join('')
        : '<p class="empty">Nothing yet. The Halcyon Star went down too fast, and too far off her course. Keep your eyes open: in the debris, aboard anything adrift, on the islands.</p>';
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-log')) customElements.define('adrift-log', AdriftLog);
