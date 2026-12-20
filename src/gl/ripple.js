import { NR, LOGNR, LR, RTEX } from '../data/constants.js';

export function createRipple(ctx, P, runFFT) {
  const { gl, tex2D, framebuffer, bind, fullscreen } = ctx;

  const rState = [tex2D(NR, NR, gl.RGBA32F), tex2D(NR, NR, gl.RGBA32F)];
  const rStateF = rState.map(t => framebuffer([t]));
  const rSet = [[tex2D(NR, NR, gl.RGBA32F)], [tex2D(NR, NR, gl.RGBA32F)]];
  const rFftF = rSet.map(s => framebuffer(s));
  const rTex = tex2D(NR, NR, gl.RGBA16F, { levels: LOGNR + 1, filter: gl.LINEAR });
  const rTexF = framebuffer([rTex]);
  let rCur = 0;

  const state = { origin: [0, 0], active: false, last: -1e9, queue: [], shift: [0, 0] };
  const impData = new Float32Array(64);

  function clear() {
    for (const f of [...rStateF, rTexF]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); }
    gl.bindTexture(gl.TEXTURE_2D, rTex); gl.generateMipmap(gl.TEXTURE_2D);
  }

  function reset() {
    state.queue.length = 0;
    state.shift = [0, 0];
    state.active = false;
    state.last = -1e9;
    clear();
  }

  function addImpulse(x, z, amp, r) {
    if (Math.abs(x - state.origin[0]) > LR * 0.42 || Math.abs(z - state.origin[1]) > LR * 0.42) return false;
    state.queue.push([x, z, amp, r]);
    if (state.queue.length > 64) state.queue.splice(0, state.queue.length - 64);
    return true;
  }

  function follow(x, z) {
    const dx = x - state.origin[0], dz = z - state.origin[1];
    if (Math.hypot(dx, dz) < 20) return;
    const sx = Math.round(dx / RTEX) * RTEX, sz = Math.round(dz / RTEX) * RTEX;
    if (Math.hypot(dx, dz) > LR * 0.45) {
      state.origin = [state.origin[0] + sx, state.origin[1] + sz];
      state.queue.length = 0;
      clear();
      return;
    }
    state.shift[0] += sx; state.shift[1] += sz;
    state.origin = [state.origin[0] + sx, state.origin[1] + sz];
  }

  function update(dt, now) {
    const n = Math.min(16, state.queue.length);
    if (n) state.last = now;
    const was = state.active;
    state.active = now - state.last < 70;
    if (!state.active) { if (was) clear(); state.queue.length = 0; state.shift = [0, 0]; return; }
    for (let i = 0; i < n; i++) {
      const q = state.queue.shift();
      impData.set([q[0] - state.origin[0] + LR / 2, q[1] - state.origin[1] + LR / 2, q[2], q[3]], i * 4);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.viewport(0, 0, NR, NR);
    const u = P.revo.u;
    gl.useProgram(P.revo.p);
    gl.uniform1i(u.u_state, 0); gl.uniform1f(u.u_L, LR); gl.uniform1f(u.u_N, NR); gl.uniform1f(u.u_dt, dt);
    gl.uniform1f(u.u_damp, 0.07); gl.uniform1f(u.u_visc, 0.012); gl.uniform1i(u.u_count, n); gl.uniform4fv(u.u_imp, impData);
    gl.uniform2f(u.u_shift, state.shift[0], state.shift[1]);
    state.shift = [0, 0];
    bind(0, gl.TEXTURE_2D, rState[rCur]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rStateF[1 - rCur]);
    fullscreen();
    rCur = 1 - rCur;
    gl.useProgram(P.rbuild.p);
    gl.uniform1i(P.rbuild.u.u_state, 0); gl.uniform1f(P.rbuild.u.u_L, LR); gl.uniform1f(P.rbuild.u.u_N, NR);
    bind(0, gl.TEXTURE_2D, rState[rCur]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rFftF[0]);
    fullscreen();
    runFFT(P.fft1, NR, LOGNR, rSet, rFftF);
    gl.useProgram(P.rfinal.p);
    gl.uniform1i(P.rfinal.u.u_in, 0);
    bind(0, gl.TEXTURE_2D, rSet[0][0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rTexF);
    fullscreen();
    gl.bindTexture(gl.TEXTURE_2D, rTex); gl.generateMipmap(gl.TEXTURE_2D);
  }

  return { state, rTex, clear, reset, addImpulse, follow, update };
}
