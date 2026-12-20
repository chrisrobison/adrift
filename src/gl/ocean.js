import { GRAV, N, LOGN, CAS, NC, BANDS, LOOP } from '../data/constants.js';
import { adiff } from '../math/mat4.js';
import { mulberry32, lgamma } from '../math/noise.js';

const jonswap = (w, alpha, wp, gamma) => {
  const sig = w <= wp ? 0.07 : 0.09, r = Math.exp(-((w - wp) ** 2) / (2 * sig * sig * wp * wp));
  return alpha * GRAV * GRAV / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(gamma, r);
};

const donelan = (th, r) => {
  let b = r < 0.95 ? 2.61 * Math.pow(r, 1.3) : r < 1.6 ? 2.28 * Math.pow(r, -1.3) : Math.pow(10, -0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r)));
  b = Math.max(b, 1e-3);
  return b / (2 * Math.tanh(b * Math.PI)) / Math.cosh(b * th) ** 2;
};

function specParams(p) {
  const U = Math.max(p.wind, 0.3), Fe = Math.min(250e3, 2.2e4 * U * U / GRAV);
  const wpS = 2 * Math.PI / p.swellT;
  let m0 = 0;
  for (let w = 0.02; w < 8; w += 0.004) m0 += jonswap(w, 1, wpS, 5) * 0.004;
  return {
    U,
    aW: 0.076 * Math.pow(U * U / (Fe * GRAV), 0.22),
    wpW: 22 * Math.pow(GRAV * GRAV / (U * Fe), 1 / 3),
    wpS,
    aS: p.swellH > 0 ? (p.swellH / 4) ** 2 / m0 : 0,
    thW: p.windTh,
    thS: p.swellTh,
    sS: 22,
    QS: Math.exp(lgamma(23) - lgamma(22.5)) / (2 * Math.sqrt(Math.PI))
  };
}

function finishStats(acc, sp, p) {
  return {
    hs: 4 * Math.sqrt(acc.varW + acc.varS),
    tp: acc.varS > acc.varW ? p.swellT : 2 * Math.PI / sp.wpW,
    baseVar: Math.max(0.0008, 0.5 * (0.003 + 0.00512 * sp.U) - 0.25 * acc.vs)
  };
}

export function createOcean(ctx, P) {
  const { gl, tex2D, texArray, framebuffer, bind, fullscreen } = ctx;

  const h0Tex = [CAS.map(() => tex2D(N, N, gl.RGBA32F)), CAS.map(() => tex2D(N, N, gl.RGBA32F))];
  const fSet = [0, 1].map(() => [tex2D(N, N, gl.RGBA32F), tex2D(N, N, gl.RGBA32F)]);
  const fFbo = fSet.map(s => framebuffer(s));
  const dispArr = texArray(N, N, NC, LOGN + 1);
  const derivArr = texArray(N, N, NC, LOGN + 1);
  const varArr = texArray(N, N, NC, LOGN + 1);
  const turbArr = [texArray(N, N, NC, LOGN + 1), texArray(N, N, NC, LOGN + 1)];
  const mFbo = CAS.map((_, c) => [0, 1].map(i => framebuffer([
    { tex: dispArr, layer: c },
    { tex: derivArr, layer: c },
    { tex: turbArr[i], layer: c },
    { tex: varArr, layer: c }
  ])));
  for (const pair of mFbo) for (const f of pair) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearBufferfv(gl.COLOR, 2, [1, 1, 1, 1]); }
  let turbCur = 0;

  const specBuf = { re: new Float32Array(N * N), im: new Float32Array(N * N), data: new Float32Array(N * N * 4) };
  const spec = {
    from: 0, mix: 0, blending: false, jobs: [], acc: null, sp: null, pending: null,
    stats: [{ hs: 1, tp: 6, baseVar: 0.004 }, { hs: 1, tp: 6, baseVar: 0.004 }],
    rate: 1 / 80
  };

  function genCascade(sp, c, set) {
    const { re, im, data } = specBuf;
    const L = CAS[c], dk = 2 * Math.PI / L, [lo, hi] = BANDS[c];
    const rnd = mulberry32(9137 + c * 101);
    let varW = 0, varS = 0, vs = 0;
    re.fill(0); im.fill(0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u1 = Math.max(rnd(), 1e-12), u2 = rnd();
      const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk, k = Math.hypot(kx, kz);
      if (k < lo || k >= hi || k === 0) continue;
      const w = Math.sqrt(GRAV * k), jac = GRAV / (2 * w) / k * dk * dk, th = Math.atan2(kz, kx);
      const pw = jonswap(w, sp.aW, sp.wpW, 3.3) * donelan(adiff(th, sp.thW), w / sp.wpW) * jac;
      const ps = sp.aS > 0 ? jonswap(w, sp.aS, sp.wpS, 5) * sp.QS * Math.pow(Math.abs(Math.cos(adiff(th, sp.thS) / 2)), 2 * sp.sS) * jac : 0;
      const pv = pw + ps;
      varW += pw; varS += ps; vs += pv * k * k;
      const mag = Math.sqrt(-2 * Math.log(u1)) * Math.sqrt(pv) / 2, i = y * N + x;
      re[i] = mag * Math.cos(2 * Math.PI * u2); im[i] = mag * Math.sin(2 * Math.PI * u2);
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, j = ((N - y) % N) * N + (N - x) % N;
      data[i * 4] = re[i]; data[i * 4 + 1] = im[i]; data[i * 4 + 2] = re[j]; data[i * 4 + 3] = -im[j];
    }
    gl.bindTexture(gl.TEXTURE_2D, h0Tex[set][c]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, data);
    return { varW, varS, vs };
  }

  function specNow(p) {
    const sp = specParams(p), acc = { varW: 0, varS: 0, vs: 0 };
    for (let c = 0; c < NC; c++) { const r = genCascade(sp, c, spec.from); acc.varW += r.varW; acc.varS += r.varS; acc.vs += r.vs; }
    spec.stats[spec.from] = finishStats(acc, sp, p);
    spec.mix = 0; spec.blending = false; spec.jobs = []; spec.pending = null;
  }

  function specQueue(p) { spec.pending = p; }

  function specStep(dt) {
    if (spec.jobs.length) {
      const c = spec.jobs.shift(), r = genCascade(spec.sp, c, 1 - spec.from);
      spec.acc.varW += r.varW; spec.acc.varS += r.varS; spec.acc.vs += r.vs;
      if (!spec.jobs.length) { spec.stats[1 - spec.from] = finishStats(spec.acc, spec.sp, spec.p); spec.blending = true; spec.mix = 0; }
      return;
    }
    if (spec.blending) {
      spec.mix += dt * spec.rate;
      if (spec.mix >= 1) { spec.from = 1 - spec.from; spec.mix = 0; spec.blending = false; }
      return;
    }
    if (spec.pending) { spec.p = spec.pending; spec.sp = specParams(spec.p); spec.pending = null; spec.acc = { varW: 0, varS: 0, vs: 0 }; spec.jobs = [0, 1, 2, 3]; }
  }

  function seaStats() {
    const a = spec.stats[spec.from], b = spec.stats[1 - spec.from], t = spec.blending ? spec.mix : 0;
    return { hs: a.hs + (b.hs - a.hs) * t, tp: a.tp + (b.tp - a.tp) * t, baseVar: a.baseVar + (b.baseVar - a.baseVar) * t };
  }

  function runFFT(prog, n, logn, sets, fbos) {
    gl.useProgram(prog.p);
    gl.uniform1i(prog.u.u_N, n); gl.uniform1i(prog.u.u_in0, 0); gl.uniform1i(prog.u.u_in1, 1);
    let cur = 0;
    for (const horiz of [1, 0]) {
      gl.uniform1i(prog.u.u_horiz, horiz);
      for (let s = 0; s < logn; s++) {
        gl.uniform1i(prog.u.u_sub, 2 << s);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[1 - cur]);
        sets[cur].forEach((t, i) => bind(i, gl.TEXTURE_2D, t));
        fullscreen();
        cur = 1 - cur;
      }
    }
  }

  function update(t, dt, chop) {
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.viewport(0, 0, N, N);
    const tf = (t % LOOP) / LOOP, mix = spec.blending ? spec.mix : 0, other = 1 - spec.from;
    for (let c = 0; c < NC; c++) {
      const u = P.spec.u;
      gl.useProgram(P.spec.p);
      gl.uniform1i(u.u_h0, 0); gl.uniform1i(u.u_h1, 1);
      gl.uniform1f(u.u_L, CAS[c]); gl.uniform1f(u.u_N, N); gl.uniform1f(u.u_tf, tf); gl.uniform1f(u.u_w0, 2 * Math.PI / LOOP); gl.uniform1f(u.u_mix, mix);
      bind(0, gl.TEXTURE_2D, h0Tex[spec.from][c]); bind(1, gl.TEXTURE_2D, h0Tex[other][c]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fFbo[0]);
      fullscreen();
      runFFT(P.fft2, N, LOGN, fSet, fFbo);
      const m = P.merge.u;
      gl.useProgram(P.merge.p);
      gl.uniform1i(m.u_A, 0); gl.uniform1i(m.u_B, 1); gl.uniform1i(m.u_turb, 2); gl.uniform1i(m.u_layer, c);
      gl.uniform1f(m.u_lambda, chop); gl.uniform1f(m.u_dt, dt); gl.uniform1f(m.u_decay, 0.45);
      bind(0, gl.TEXTURE_2D, fSet[0][0]); bind(1, gl.TEXTURE_2D, fSet[0][1]); bind(2, gl.TEXTURE_2D_ARRAY, turbArr[turbCur]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mFbo[c][1 - turbCur]);
      fullscreen();
    }
    turbCur = 1 - turbCur;
    gl.activeTexture(gl.TEXTURE0);
    for (const T of [dispArr, derivArr, varArr, turbArr[turbCur]]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, T); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  }

  let mesh = null;
  function buildMesh(seg) {
    const q0 = 1 + 2 * Math.PI / seg, r0 = 0.4, rMax = 40000;
    const radii = [];
    for (let r = r0; r < rMax;) {
      radii.push(r);
      const t = Math.max(0, Math.min(1, (r - 60) / 540));
      r *= q0 + (1.07 - q0) * t * t;
    }
    radii.push(rMax);
    const rings = radii.length;
    const pos = new Float32Array((1 + rings * seg) * 2);
    let k = 2;
    for (let i = 0; i < rings; i++) {
      const r = radii[i];
      for (let j = 0; j < seg; j++) { const a = (j + 0.5 * (i & 1)) / seg * 2 * Math.PI; pos[k++] = r * Math.cos(a); pos[k++] = r * Math.sin(a); }
    }
    const idx = new Uint32Array(seg * 3 + (rings - 1) * seg * 6);
    let m = 0;
    for (let j = 0; j < seg; j++) { idx[m++] = 0; idx[m++] = 1 + (j + 1) % seg; idx[m++] = 1 + j; }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) {
      const a = 1 + i * seg + j, b = 1 + i * seg + (j + 1) % seg, c = a + seg, d = b + seg;
      idx[m++] = a; idx[m++] = b; idx[m++] = c; idx[m++] = b; idx[m++] = d; idx[m++] = c;
    }
    if (mesh) { gl.deleteVertexArray(mesh.vao); gl.deleteBuffer(mesh.vb); gl.deleteBuffer(mesh.ib); }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    mesh = { vao, vb, ib, count: m, ang: 2 * Math.PI / seg };
  }

  return {
    spec, specNow, specQueue, specStep, seaStats, runFFT, update, buildMesh,
    dispArr, derivArr, varArr,
    get turbTex() { return turbArr[turbCur]; },
    get mesh() { return mesh; }
  };
}
