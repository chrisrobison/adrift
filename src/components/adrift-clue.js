import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `
.card{width:min(600px,100%)}
#clue-n{text-transform:uppercase;letter-spacing:.08em;font-weight:700;color:#ffb3a8;margin:0 0 4px}
`;

export class AdriftClue extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog" aria-modal="true" aria-label="New clue">
            <p class="need" id="clue-n">New clue</p>
            <h2 id="clue-t"></h2>
            <p class="need" id="clue-w" style="margin-top:4px"></p>
            <blockquote id="clue-x" class="paper"></blockquote>
            <p id="clue-l" class="lead"></p>
            <p class="row" style="margin-top:12px">
              <button class="btn pri" id="clue-ok">Continue</button>
              <button class="btn" id="clue-log">Open log</button>
            </p>
          </div>
        </div>
      `;
      sr.getElementById('sheet').addEventListener('click', e => {
        if (e.target.id === 'sheet') this.#pan.pub('ui.clue.close', { toLog: false });
      });
      sr.getElementById('clue-ok').addEventListener('click', () => this.#pan.pub('ui.clue.close', { toLog: false }));
      sr.getElementById('clue-log').addEventListener('click', () => this.#pan.pub('ui.clue.close', { toLog: true }));
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const nEl = sr.getElementById('clue-n');
    const tEl = sr.getElementById('clue-t');
    const wEl = sr.getElementById('clue-w');
    const xEl = sr.getElementById('clue-x');
    const lEl = sr.getElementById('clue-l');

    this.#pan.sub('ui.sheet.active', ({ data }) => {
      const open = data?.id === 'clue';
      const wasHidden = sheet.hidden;
      sheet.hidden = !open;
      if (open && wasHidden) sr.getElementById('clue-ok')?.focus({ preventScroll: true });
    });

    this.#pan.sub('clue.state', ({ data }) => {
      if (!data) return;
      nEl.textContent = `Clue ${data.num} of ${data.total}`;
      tEl.textContent = data.title;
      wEl.textContent = data.where;
      xEl.textContent = data.text;
      lEl.textContent = data.lead;
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-clue')) customElements.define('adrift-clue', AdriftClue);
