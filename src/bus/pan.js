/**
 * Lightweight LARC / PAN-compatible Page Area Network bus.
 * Zero dependencies. Supports pub/sub, wildcard topics (* and **),
 * retained messages, and request/reply over a DOM-native <pan-bus>.
 */

function matchTopic(pattern, topic) {
  if (pattern === topic || pattern === '**') return true;
  const p = pattern.split('.');
  const t = topic.split('.');
  let i = 0, j = 0;
  while (i < p.length && j < t.length) {
    if (p[i] === '**') {
      if (i === p.length - 1) return true;
      for (let k = j; k <= t.length; k++) {
        if (matchTopic(p.slice(i + 1).join('.'), t.slice(k).join('.'))) return true;
      }
      return false;
    }
    if (p[i] !== '*' && p[i] !== t[j]) return false;
    i++; j++;
  }
  while (i < p.length && p[i] === '**') i++;
  return i === p.length && j === t.length;
}

let reqSeq = 0;

export class PanBus extends HTMLElement {
  #subs = new Set();
  #retained = new Map();

  connectedCallback() {
    this.hidden = true;
  }

  publish(topic, data = undefined, opts = {}) {
    const msg = {
      topic,
      data,
      ts: Date.now(),
      ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
      ...(opts.retain ? { retain: true } : {})
    };
    if (opts.retain) this.#retained.set(topic, msg);
    for (const sub of [...this.#subs]) {
      if (matchTopic(sub.pattern, topic)) {
        try {
          sub.handler(msg);
        } catch (err) {
          console.error(`[pan-bus] error in subscriber for "${sub.pattern}" on "${topic}":`, err);
        }
      }
    }
    return msg;
  }

  subscribe(pattern, handler, opts = {}) {
    const sub = { pattern, handler };
    this.#subs.add(sub);
    if (opts.retained !== false) {
      for (const [topic, msg] of this.#retained) {
        if (matchTopic(pattern, topic)) {
          try {
            handler(msg);
          } catch (err) {
            console.error(`[pan-bus] error delivering retained "${topic}" to "${pattern}":`, err);
          }
        }
      }
    }
    return () => this.#subs.delete(sub);
  }

  getRetained(topic) {
    const msg = this.#retained.get(topic);
    return msg ? msg.data : undefined;
  }

  clearRetained(pattern) {
    if (!pattern) { this.#retained.clear(); return; }
    for (const topic of [...this.#retained.keys()]) {
      if (matchTopic(pattern, topic)) this.#retained.delete(topic);
    }
  }
}

if (!customElements.get('pan-bus')) {
  customElements.define('pan-bus', PanBus);
}

let fallbackBus = null;

export function getBus(root = document) {
  let bus = root.querySelector?.('pan-bus') || document.querySelector('pan-bus');
  if (!bus) {
    if (!fallbackBus) {
      fallbackBus = document.createElement('pan-bus');
      (document.body || document.documentElement).appendChild(fallbackBus);
    }
    bus = fallbackBus;
  }
  return bus;
}

export class PanClient {
  #bus = null;
  #unsubs = [];

  constructor(root = document) {
    this.#root = root;
  }
  #root;

  get bus() {
    if (!this.#bus) this.#bus = getBus(this.#root);
    return this.#bus;
  }

  ready() {
    return Promise.resolve(this.bus);
  }

  pub(topic, data, opts) {
    return this.bus.publish(topic, data, opts);
  }

  publish(topic, data, opts) {
    return this.bus.publish(topic, data, opts);
  }

  sub(pattern, handler, opts) {
    const unsub = this.bus.subscribe(pattern, handler, opts);
    this.#unsubs.push(unsub);
    return () => {
      unsub();
      const idx = this.#unsubs.indexOf(unsub);
      if (idx >= 0) this.#unsubs.splice(idx, 1);
    };
  }

  subscribe(pattern, handler, opts) {
    return this.sub(pattern, handler, opts);
  }

  request(topic, data, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const replyTo = `_reply.${++reqSeq}`;
      let timer = null;
      const unsub = this.bus.subscribe(replyTo, msg => {
        if (timer) clearTimeout(timer);
        unsub();
        resolve(msg.data);
      }, { retained: false });
      timer = setTimeout(() => {
        unsub();
        reject(new Error(`PAN request timeout on "${topic}"`));
      }, timeoutMs);
      this.bus.publish(topic, data, { replyTo });
    });
  }

  getRetained(topic) {
    return this.bus.getRetained(topic);
  }

  dispose() {
    while (this.#unsubs.length) this.#unsubs.pop()();
  }
}

export const pan = new PanClient();
