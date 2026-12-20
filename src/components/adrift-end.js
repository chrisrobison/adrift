import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `
#end{position:fixed;inset:0;display:grid;place-items:center;padding:16px;background:linear-gradient(180deg,rgba(3,14,20,.05),rgba(3,14,20,.8) 62%);z-index:6}
.card{width:min(640px,100%)}
`;

export class AdriftEnd extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="end" hidden>
          <div class="card glass">
            <h1 id="end-t">Rescued</h1>
            <p id="end-d" style="font-size:16px"></p>
            <div class="keys" id="end-s"></div>
            <p class="row"><button class="btn pri" id="b-again">Play again</button></p>
          </div>
        </div>
      `;
      sr.getElementById('b-again').addEventListener('click', () => this.#pan.pub('game.new'));
    }

    const sr = this.shadowRoot;
    const root = sr.getElementById('end');
    const titleEl = sr.getElementById('end-t');
    const descEl = sr.getElementById('end-d');
    const statsEl = sr.getElementById('end-s');

    this.#pan.sub('game.end', ({ data }) => {
      if (!data || !data.visible) { root.hidden = true; return; }
      titleEl.textContent = data.title;
      descEl.textContent = data.desc;
      statsEl.innerHTML = data.stats.map(([a, b]) => `<b>${b}</b><span>${a}</span>`).join('');
      root.hidden = false;
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-end')) customElements.define('adrift-end', AdriftEnd);
