import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `
#err{position:fixed;inset:0;display:grid;place-content:center;gap:12px;justify-items:center;padding:24px;text-align:center;background:#06171f;z-index:9}
#err p{max-width:52ch;margin:0 auto;color:var(--dim)}
`;

export class AdriftError extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="err" hidden>
          <h2 id="err-t">The game could not start</h2>
          <p id="err-p"></p>
          <button class="btn pri" id="err-reload" hidden>Reload</button>
        </div>
      `;
      sr.getElementById('err-reload').addEventListener('click', () => location.reload());
    }

    const sr = this.shadowRoot;
    const root = sr.getElementById('err');
    const titleEl = sr.getElementById('err-t');
    const msgEl = sr.getElementById('err-p');
    const reloadBtn = sr.getElementById('err-reload');

    this.#pan.sub('app.error', ({ data }) => {
      if (!data) return;
      if (data.title) titleEl.textContent = data.title;
      msgEl.textContent = data.message || '';
      reloadBtn.hidden = !data.canReload;
      root.hidden = false;
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-error')) customElements.define('adrift-error', AdriftError);
