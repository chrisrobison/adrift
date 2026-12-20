import { PanClient } from '../bus/pan.js';
import { adoptStyles } from './shared-styles.js';

const CSS = `
#intro{position:fixed;inset:0;display:grid;place-items:center;padding:16px;background:linear-gradient(180deg,rgba(3,14,20,.05),rgba(3,14,20,.8) 62%);z-index:6}
.card{width:min(640px,100%)}
`;

export class AdriftIntro extends HTMLElement {
  #pan = new PanClient();

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      adoptStyles(sr, CSS);
      sr.innerHTML = `
        <div id="intro">
          <div class="card glass">
            <h1>Adrift</h1>
            <div class="story">
              <p>04:12. Eleven days out of port, the <b>MV Halcyon Star</b> lurched, listed and began to go down by the stern. The alarms gave the crew minutes. You were the only one who reached the lifeboat.</p>
              <p>Now the sea is quiet and littered with what the ship carried. Salvage what floats, pry open the containers, and turn your boat into something that can carry you. Find land. Find a way to be seen.</p>
              <p>And find out why a ship in calm water, four kilometres south of her charted course, sank in nine minutes.</p>
            </div>
            <div class="keys" id="keys">
              <b>W A S D</b><span>Row and steer. Shift pulls harder.</span>
              <b>E</b><span>Grab debris, open containers, go ashore, search</span>
              <b>I / M / J</b><span>Pack / Sea chart / Log of clues</span>
              <b>Drag</b><span>Look around. Scroll to zoom.</span>
            </div>
            <p class="row">
              <button class="btn pri" id="b-new">Begin</button>
              <button class="btn" id="b-cont" hidden>Continue day 1</button>
            </p>
            <p class="need" id="intro-note">Sound starts when you begin. The game saves itself as you play.</p>
          </div>
        </div>
      `;
      sr.getElementById('b-new').addEventListener('click', () => this.#pan.pub('game.new'));
      sr.getElementById('b-cont').addEventListener('click', () => this.#pan.pub('game.continue'));
    }

    const sr = this.shadowRoot;
    const root = sr.getElementById('intro');
    const bNew = sr.getElementById('b-new');
    const bCont = sr.getElementById('b-cont');
    const keysEl = sr.getElementById('keys');

    this.#pan.sub('intro.state', ({ data }) => {
      if (!data) return;
      root.hidden = !data.visible;
      if (data.coarse) {
        keysEl.innerHTML = '<b>Row, Left, Right</b><span>Hold the pad buttons to row and steer</span><b>Grab / use</b><span>Appears when something is in reach</span><b>Chart, Pack</b><span>Top-right buttons</span><b>Drag, pinch</b><span>Look around and zoom</span>';
      }
      if (data.savedDay) {
        bCont.hidden = false;
        bCont.textContent = 'Continue, day ' + data.savedDay;
        bCont.classList.add('pri');
        bNew.classList.remove('pri');
        bNew.textContent = 'New game';
      } else {
        bCont.hidden = true;
        bNew.classList.add('pri');
        bNew.textContent = 'Begin';
      }
    });
  }

  disconnectedCallback() { this.#pan.dispose(); }
}

if (!customElements.get('adrift-intro')) customElements.define('adrift-intro', AdriftIntro);
