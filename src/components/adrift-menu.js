import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `.card{width:min(560px,100%)}`;

export class AdriftMenu extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="sheet" class="sheet" hidden>
          <div class="card glass" role="dialog" aria-modal="true">
            <header><h2>Paused</h2><button class="btn x">Resume</button></header>
            <p class="row">
              <button class="btn" id="m-sound">Sound: on</button>
              <button class="btn" id="m-save">Save now</button>
              <button class="btn" id="m-restart">Start over</button>
            </p>
            <h3>Controls</h3>
            <div class="keys">
              <b>W / S</b><span>Row forward / back (hold Shift to pull harder)</span>
              <b>A / D</b><span>Steer</span>
              <b>E</b><span>Grab debris, open containers, go ashore, search</span>
              <b>W A S D</b><span>On land: walk. Shift runs.</span>
              <b>R</b><span>Start or stop the outboard motor, once you have one</span>
              <b>J</b><span>Log of clues</span>
              <b>F</b><span>Fish (with a rod)</span>
              <b>Space</b><span>Strike at a shark</span>
              <b>G</b><span>Signal (flare or mirror)</span>
              <b>Z</b><span>Binoculars (hold)</span>
              <b>M / I</b><span>Chart / Pack</span>
              <b>Drag, scroll</b><span>Look around, zoom</span>
            </div>
            <h3>Finding your way</h3>
            <p>The sun rises in the east and sets in the west; around midday it stands due south. At night, follow the two end stars of the Big Dipper's bowl to Polaris, the North Star, which hangs low over the northern horizon and never moves. Orion's belt rises due east. Once you have a compass, a heading strip appears at the top of the screen.</p>
            <h3>Staying alive</h3>
            <p>Water runs out about twice as fast as food, and faster in full sun, so a sun canopy pays off. A rain catcher fills in showers. Never let the water bar empty. Sharks circle before they strike: keep a spear handy and hit them as they charge.</p>
          </div>
        </div>
      `;

      const resetRestart = () => {
        const b = sr.getElementById('m-restart');
        b.dataset.sure = '';
        b.textContent = 'Start over';
      };

      sr.getElementById('sheet').addEventListener('click', e => {
        if (e.target.id === 'sheet' || e.target.closest('.x')) {
          resetRestart();
          this.#pan.pub('ui.sheet.close', { id: 'menu' });
        }
      });
      sr.getElementById('m-sound').addEventListener('click', () => this.#pan.pub('audio.toggle'));
      sr.getElementById('m-save').addEventListener('click', e => {
        this.#pan.pub('game.save');
        e.target.textContent = 'Saved';
        setTimeout(() => { e.target.textContent = 'Save now'; }, 1500);
      });
      sr.getElementById('m-restart').addEventListener('click', e => {
        if (e.target.dataset.sure) {
          resetRestart();
          this.#pan.pub('game.restart');
          return;
        }
        e.target.dataset.sure = '1';
        e.target.textContent = 'Tap again to start over';
      });
    }

    const sr = this.shadowRoot;
    const sheet = sr.getElementById('sheet');
    const soundBtn = sr.getElementById('m-sound');
    const restartBtn = sr.getElementById('m-restart');

    this.#pan.sub('ui.sheet.active', ({ data }) => {
      const open = data?.id === 'menu';
      const wasHidden = sheet.hidden;
      sheet.hidden = !open;
      restartBtn.dataset.sure = '';
      restartBtn.textContent = 'Start over';
      if (open && wasHidden) sr.querySelector('button')?.focus({ preventScroll: true });
    });

    this.#pan.sub('audio.state', ({ data }) => {
      if (data) soundBtn.textContent = 'Sound: ' + (data.on ? 'on' : 'off');
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-menu')) customElements.define('adrift-menu', AdriftMenu);
