import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `
#toasts{position:fixed;left:50%;top:76px;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;width:min(560px,calc(100% - 32px));pointer-events:none;z-index:7}
.toast{padding:8px 16px;border-radius:12px;font-size:14px;text-align:center;animation:tin .35s ease-out;pointer-events:none}
.toast.warn{border-color:var(--acc)}
@keyframes tin{from{opacity:0;transform:translateY(-6px)}}
@media (max-width:760px){#toasts{top:120px}}
`;

export class AdriftToasts extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `<div id="toasts" aria-live="polite"></div>`;
    }
    const box = this.shadowRoot.getElementById('toasts');
    this.#pan.sub('ui.toast', ({ data }) => {
      if (!data?.msg) return;
      const el = document.createElement('div');
      el.className = 'toast glass' + (data.kind === 'warn' ? ' warn' : '');
      el.textContent = data.msg;
      box.appendChild(el);
      while (box.children.length > 4) box.firstChild.remove();
      setTimeout(() => el.remove(), data.kind === 'warn' ? 7000 : 5200);
    }, { retained: false });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-toasts')) customElements.define('adrift-toasts', AdriftToasts);
