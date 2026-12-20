import { CAS, LR, PROBES, MAXF, WATER, WRECK, SPECIAL_TINT, toBearing, dayOf } from '../data/constants.js';
import { CONT_TINTS, FLOT } from '../data/items.js';
import { RAFT_SLOTS } from '../data/recipes.js';
import { ISLANDS, islandHeight, terrainAt, fireSpot } from '../data/islands.js';
import { clamp, rad, adiff, perspective, lookAt, mul4, inv4, xform, m4, M, T, I4, segMat } from '../math/mat4.js';
import { has, hasClue, boatSpan, toBoatWorld, contSink } from '../game/state.js';

const islU = new Float32Array(ISLANDS.flatMap(I => [I.x, I.z, I.R, I.seed]));
const ONE3 = [1, 1, 1], ZERO4 = [0, 0, 0, 0];

export function createRenderer(ctx, P, ocean, ripple, sky, models) {
  const { gl, canvas, tex2D, framebuffer, bind, fullscreen } = ctx;
  const { objVAO, MODELS } = models;
  const OU = P.obj.u;

  const floatParams = new Float32Array(MAXF * 4);
  const floatIn = tex2D(MAXF, 1, gl.RGBA32F);
  const floatOut = tex2D(MAXF * 2, 1, gl.RGBA32F);
  const floatF = framebuffer([floatOut]);
  let floatN = 0;

  const probeTex = tex2D(PROBES, 1, gl.RGBA32F);
  const probeF = framebuffer([probeTex]);
  const pbo = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, PROBES * 16, gl.STREAM_READ);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const probe = { req: new Float32Array(PROBES * 4), out: new Float32Array(PROBES * 4), sync: null };

  const cam = { yaw: Math.PI + 0.25, pitch: 0.24, dist: 15, user: 0, eye: [0, 5, -15], tgt: [0, 1, 0], vp: null, inv: null, y: 0, fov: 1, zoom: false };
  const fspotU = new Float32Array(32);
  const SCENE = [];

  function setCommon(prog, R) {
    const u = prog.u;
    gl.uniform1i(u.u_sky, 0);
    gl.uniform3fv(u.u_sunDir, R.sun); gl.uniform3fv(u.u_sunE, R.sunE);
    gl.uniform3fv(u.u_moonDir, R.moon); gl.uniform3fv(u.u_moonE, R.moonE);
    gl.uniform3fv(u.u_water, WATER);
    gl.uniform1f(u.u_cloud, R.wx.cloud); gl.uniform2fv(u.u_cloudOff, R.cloudOff);
    gl.uniform1f(u.u_exposure, R.exposure); gl.uniform1f(u.u_fog, 1 / (24000 - 16000 * R.wx.rain));
  }

  function setDisp(prog) {
    const u = prog.u;
    gl.uniform1i(u.u_disp, 1); gl.uniform1i(u.u_ripple, 5);
    gl.uniform4fv(u.u_L, CAS); gl.uniform2fv(u.u_rO, ripple.state.origin); gl.uniform1f(u.u_rL, LR);
    gl.uniform4fv(u.u_isl, islU);
    if (cam.vp) gl.uniformMatrix4fv(u.u_vp, false, cam.vp);
    gl.uniform3fv(u.u_cam, cam.eye);
  }

  function probeStep() {
    if (probe.sync) {
      if (gl.getSyncParameter(probe.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return;
      gl.deleteSync(probe.sync); probe.sync = null;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, probe.out);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.viewport(0, 0, PROBES, 1);
    gl.useProgram(P.probe.p);
    setDisp(P.probe);
    bind(1, gl.TEXTURE_2D_ARRAY, ocean.dispArr); bind(5, gl.TEXTURE_2D, ripple.rTex);
    gl.uniform4fv(P.probe.u.u_probe, probe.req);
    gl.bindFramebuffer(gl.FRAMEBUFFER, probeF);
    fullscreen();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.readPixels(0, 0, PROBES, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    probe.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  function floatAdd(x, z, span, tilt) {
    if (floatN >= MAXF) return -1;
    floatParams.set([x, z, span, tilt], floatN * 4);
    return floatN++;
  }

  function floatPass() {
    if (!floatN) return;
    gl.bindTexture(gl.TEXTURE_2D, floatIn);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, floatN, 1, gl.RGBA, gl.FLOAT, floatParams, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.viewport(0, 0, floatN * 2, 1);
    gl.useProgram(P.float.p);
    setDisp(P.float);
    gl.uniform1i(P.float.u.u_params, 6);
    bind(6, gl.TEXTURE_2D, floatIn);
    bind(1, gl.TEXTURE_2D_ARRAY, ocean.dispArr); bind(5, gl.TEXTURE_2D, ripple.rTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, floatF);
    fullscreen();
  }

  function camUpdate(dt, G, R) {
    const B = G.boat;
    probe.req.set([B.x, B.z, boatSpan(), 0, cam.eye[0], cam.eye[2], 1.5, 0]);
    const F = R.foot;
    if (F) {
      cam.y += (F.y - cam.y) * Math.min(1, dt * 8);
      cam.tgt = [F.x, cam.y + 1.45, F.z];
      if (cam.user <= 0 && F.moving && F.fwd) cam.yaw += adiff(F.yaw + Math.PI, cam.yaw) * Math.min(1, dt * 0.9);
    } else {
      cam.y += (probe.out[1] - cam.y) * Math.min(1, dt * 5);
      cam.tgt = [B.x + probe.out[0], cam.y + 1.4, B.z + probe.out[2]];
    }
    cam.user -= dt;
    if (cam.user <= 0 && !R.ashore && R.playing) cam.yaw += adiff(B.yaw + Math.PI, cam.yaw) * Math.min(1, dt * 1.1);
    if (!R.playing) cam.yaw += dt * 0.03;
    cam.dist = clamp(cam.dist, F ? 2.5 : 5, F ? 30 : 90);
    cam.pitch = clamp(cam.pitch, -0.05, 1.4);
    const cp = Math.cos(cam.pitch);
    const e = [
      cam.tgt[0] + cam.dist * cp * Math.sin(cam.yaw),
      cam.tgt[1] + cam.dist * Math.sin(cam.pitch),
      cam.tgt[2] + cam.dist * cp * Math.cos(cam.yaw)
    ];
    e[1] = Math.max(e[1], probe.out[5] + 1.1);
    if (F) e[1] = Math.max(e[1], terrainAt(R.ashore, e[0], e[2]) + 0.7);
    if (R.shake > 0) { e[0] += (Math.random() - 0.5) * R.shake * 0.4; e[1] += (Math.random() - 0.5) * R.shake * 0.4; }
    cam.eye = e;
    const asp = canvas.width / canvas.height;
    cam.zoom = R.keys.has('z') && has('binoculars');
    const base = Math.min(rad(90), Math.max(rad(55), 2 * Math.atan(Math.tan(rad(28)) / asp)));
    cam.fov += ((cam.zoom ? rad(12) : base) - cam.fov) * Math.min(1, dt * 8);
    cam.vp = mul4(perspective(cam.fov, asp, 0.3, 60000), lookAt(cam.eye, cam.tgt, [0, 1, 0]));
    cam.inv = inv4(cam.vp);
  }

  function project(p) {
    if (!cam.vp) return null;
    const c = xform(cam.vp, [p[0], p[1], p[2], 1]);
    if (c[3] <= 0.1) return null;
    const r = canvas.getBoundingClientRect();
    return [r.left + (c[0] / c[3] * 0.5 + 0.5) * r.width, r.top + (0.5 - c[1] / c[3] * 0.5) * r.height];
  }

  const viewHeading = () => toBearing(cam.tgt[0] - cam.eye[0], cam.tgt[2] - cam.eye[2]);
  const near = (x, z, d) => Math.abs(x - cam.eye[0]) < d && Math.abs(z - cam.eye[2]) < d;

  function vis(x, z, d, pad = 20) {
    const dx = x - cam.eye[0], dz = z - cam.eye[2];
    if (Math.abs(dx) >= d || Math.abs(dz) >= d) return false;
    const dist2 = dx * dx + dz * dz;
    if (dist2 <= pad * pad) return true;
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    return dx * fx + dz * fz > -0.25 * Math.sqrt(dist2) - pad;
  }

  function Q(name, o) {
    if (o.mode) {
      const fi = floatAdd(o.x, o.z, o.span || 1, o.tilt === undefined ? 0.8 : o.tilt);
      if (fi < 0) return false;
      o.f = fi;
    }
    SCENE.push([name, o]);
    return true;
  }

  function boatParts(G, R) {
    const B = G.boat, fi = floatAdd(B.x, B.z, boatSpan(), 0.85 - 0.05 * B.sec);
    if (fi < 0) return;
    const base = { x: B.x, z: B.z, yaw: B.yaw, mode: 1, f: fi };
    const part = (name, local, extra) => SCENE.push([name, { ...base, local, ...extra }]);
    part('hull');
    for (let i = 0; i < B.sec; i++) part('raft', T(RAFT_SLOTS[i][0], 0, RAFT_SLOTS[i][1]));
    if (B.canopy) part('canopy');
    if (B.sail) {
      part('mast', T(0, 0, 1.3));
      const wb = rad(G.weather.windB), wl = adiff(Math.atan2(Math.sin(wb), -Math.cos(wb)), B.yaw);
      const a = -Math.sign(wl || 1) * (Math.PI - Math.abs(wl)) / 2;
      part('sail', M(T(0, 0, 1.3), m4.RY(a), m4.S(a > 0 ? -1 : 1, 1, 1)));
    }
    const tile = i => B.sec > i ? [RAFT_SLOTS[i][0], 0.23, RAFT_SLOTS[i][1]] : null;
    if (B.collector) { const p = tile(2) || tile(0) || [0, -0.15, -2.0]; part('collector', T(p[0], p[1], p[2])); }
    if (B.still) { const p = tile(1) || tile(3) || [0, 0.39, -1.25]; part('still', T(p[0], p[1], p[2])); }
    part('lamp', B.motor ? T(0.55, 0.72, -2.1) : T(0, 0.72, -2.3), { emis: R.night });
    if (B.motor) part('outboard', M(T(0, 0.62, -2.52), m4.RX(R.engine ? 0.03 * Math.sin(R.time * 60) : 0)));
    if (R.foot) return;
    const ph = R.rowPhase, rowing = R.rowing > 0, s = Math.sin(ph), c = Math.cos(ph);
    const sweep = rowing ? 0.5 * s : 0.15, dip = rowing ? 0.3 - 0.09 * c : 0.12;
    const lean = rowing ? 0.22 * s : 0.05;
    if (R.engine) {
      const sM = M(T(0, 0, -1.42), m4.RY(Math.PI));
      part('person', sM);
      const tl = Math.sin(R.time * 0.7) * 0.03;
      const arm = (sh, hd) => { const a = xform(sM, [...sh, 1]); part('arm', segMat([a[0], a[1], a[2]], hd)); };
      arm([-0.2, 0.98, 0.12], [tl, 0.74, -2.02]);
      const k = xform(sM, [0.1, 0.62, -0.32, 1]);
      arm([0.2, 0.98, 0.12], [k[0], k[1], k[2]]);
      return;
    }
    const pM = M(T(0, 0.45, 0.12), m4.RX(lean), T(0, -0.45, -0.12));
    part('person', pM);
    const oars = [M(T(0.92, 0.66, 0.2), m4.RY(-sweep), m4.RZ(-dip)), M(T(-0.92, 0.66, 0.2), m4.S(-1, 1, 1), m4.RY(-sweep), m4.RZ(-dip))];
    oars.forEach((om, i) => {
      part('oar', om);
      const sh = xform(pM, [(i ? -0.2 : 0.2), 0.98, 0.12, 1]), hd = xform(om, [-0.6, 0, 0, 1]);
      part('arm', segMat([sh[0], sh[1], sh[2]], [hd[0], hd[1], hd[2]]));
    });
  }

  function islandDetail(I, s, G, R) {
    const day = dayOf(G.t), sunny = R.sun[1] > 0.05, tgt = R.target;
    const at = (lx, lz) => ({ x: I.x + lx, z: I.z + lz, mode: 0, yoff: islandHeight(I, lx, lz) });
    for (const p of I.pois) {
      if (!p.m || (p.m === 'spring' && !I.spring)) continue;
      if (p.m === 'lifejacket' && hasClue(p.id)) continue;
      const o = { ...at(p.lx, p.lz), yaw: p.yaw, hi: tgt && tgt.p === p ? 0.18 : 0 };
      if (p.m === 'spring') o.yoff = Math.max(o.yoff, 0) - 0.02;
      if (p.m === 'dinghy' || p.m === 'skiff') o.yoff += 0.05;
      if (p.m === 'cave' || p.m === 'campring' || p.m === 'spring') o.spec = 0.1;
      Q(p.m, o);
    }
    I.piles.forEach((pp, i) => { if ((s.used['w' + i] || 0) < day) Q('woodpile', { ...at(pp[0], pp[1]), yaw: pp[2], spec: 0.2, hi: tgt && tgt.k === 'pile' && tgt.i === i ? 0.25 : 0 }); });
    if (sunny) I.glints.forEach((pp, i) => {
      if ((s.used['g' + i] || -9) + 2 > day) return;
      const tw = Math.max(0, Math.sin(R.time * 2.3 + i * 1.7)) ** 8;
      const o = at(pp[0], pp[1]); o.yoff += 0.06; o.emis = 1; o.scale = 0.6 + 2.6 * tw; Q('glint', o);
    });
  }

  function walkerParts(R) {
    const F = R.foot, base = { x: F.x, z: F.z, yaw: F.yaw, mode: 0, yoff: F.y + 0.02 };
    const sw = F.moving ? Math.sin(F.ph) * (F.moving === 2 ? 0.75 : 0.5) : 0, bob = F.moving ? Math.abs(Math.cos(F.ph)) * 0.05 : 0;
    const lean = F.moving === 2 ? 0.12 : F.moving ? 0.04 : 0;
    const body = M(T(0, bob, 0), m4.RX(lean));
    const part = (n, l) => SCENE.push([n, { ...base, local: l }]);
    part('w_torso', body);
    for (const s of [1, -1]) {
      part('w_leg', M(T(0, bob, 0), T(s * 0.1, 0.9, 0), m4.RX(s * sw)));
      part('w_arm', M(body, T(s * 0.25, 1.45, 0), m4.RX(-s * sw * 0.8), m4.RZ(s * 0.08)));
    }
  }

  function buildScene(G, R) {
    SCENE.length = 0; floatN = 0;
    if (!G) return;
    for (const I of ISLANDS) {
      if (!vis(I.x, I.z, 30000, I.R * 1.6)) continue;
      Q('isl_' + I.id, { x: I.x, z: I.z, mode: 0, spec: 0.12 });
      const s = G.isl[I.id];
      if (near(I.x, I.z, I.R + 900)) islandDetail(I, s, G, R);
      if (I.lightC && G.lh.gen) {
        const p = I.lightC, flash = Math.max(0, Math.cos(R.time * 1.3)) ** 6;
        Q('lamp_glow', { x: I.x + p[0], z: I.z + p[2], mode: 0, yoff: p[1], emis: 1, scale: 0.9 + (1.5 + 4 * R.night) * flash });
      }
      if (!s.fire && near(I.x, I.z, I.R + 600)) { const fs = fireSpot(I); Q('firepit', { x: I.x + fs[0], z: I.z + fs[1], mode: 0, yoff: islandHeight(I, fs[0], fs[1]), spec: 0.15, hi: R.target && R.target.k === 'camp' ? 0.2 : 0 }); }
      if (s.fire) {
        const fs = fireSpot(I), y = islandHeight(I, fs[0], fs[1]);
        Q('fire', { x: I.x + fs[0], z: I.z + fs[1], mode: 0, yoff: y });
        if (s.lit > G.t) Q('flames', { x: I.x + fs[0], z: I.z + fs[1], mode: 0, yoff: y, scale: 1 + 0.12 * Math.sin(R.time * 13) + 0.08 * Math.sin(R.time * 7.3), emis: 1 });
      }
    }
    if (G.wreckT < 90) {
      const k = clamp(G.wreckT / 80, 0, 1), pitch = rad(22 + 48 * k * k), depth = 4 + 120 * k * k * k;
      Q('ship', { x: WRECK[0], z: WRECK[1], yaw: 2.2, mode: 0, local: M(T(0, -depth, 0), m4.RX(-pitch), T(0, 0, 30)), emis: 0.3 * (1 - k) });
    }
    if (R.ship) Q('ship', { x: R.ship.x, z: R.ship.z, yaw: R.ship.yaw, mode: 0, yoff: Math.sin(R.time * 0.3) * 0.3, emis: 0.15 + R.night });
    boatParts(G, R);
    if (R.foot) walkerParts(R);
    const S = R.shark;
    if (S) Q('shark', { x: S.x, z: S.z, yaw: S.yaw, mode: 2, span: 1, yoff: S.st === 'charge' ? -0.4 : -0.55, scale: 1.25, anim: [0.12, 2.2, S.st === 'charge' ? 11 : 6, 0] });
    const F = R.fish;
    if (F.st !== 'idle') { const p = toBoatWorld(...F.off); Q('bobber', { x: p[0], z: p[1], mode: 1, span: 0.3, tilt: 0, yoff: F.st === 'bite' ? -0.12 + 0.08 * Math.sin(R.time * 18) : 0.02, scale: 2 }); }
    const tgt = R.target ? R.target.o : null;
    for (const c of G.cont) {
      if (c.sunk || !vis(c.x, c.z, 2500, 15)) continue;
      const o = { x: c.x, z: c.z, yaw: c.yaw, mode: 1, span: 3, tilt: 0.45, yoff: -0.85 - contSink(c) * 4, tint: CONT_TINTS[c.tint], hi: tgt === c ? 0.6 : 0 };
      if (c.special) o.tint = SPECIAL_TINT;
      if (!Q('container', o)) continue;
      if (c.special) {
        for (const x of [-1.62, 1.62]) for (const z of [-1.6, 1.6]) SCENE.push(['liftbag', { ...o, tint: null, local: M(T(x, 0.75, z), m4.RY(Math.PI / 2)), hi: 0 }]);
        if (!c.open) SCENE.push(['chains', { ...o, tint: null }]);
      }
      if (c.open) SCENE.push(['contdoor', o]);
    }
    const Y = G.yacht;
    if (vis(Y.x, Y.z, 4000, 20)) Q('yacht', { x: Y.x, z: Y.z, yaw: Y.yaw, mode: 1, span: 5, tilt: 0.6, yoff: -0.2, hi: tgt === Y ? 0.3 : 0 });
    for (const f of G.flot) {
      if (!vis(f.x, f.z, 700, 12)) continue;
      const big = f.t === 'plank' || f.t === 'log' || f.t === 'pallet';
      Q(FLOT[f.t].m, { x: f.x, z: f.z, yaw: f.yaw, mode: 1, span: big ? 1.2 : 0.6, tilt: 0.9, yoff: f.t === 'log' || f.t === 'barrel' ? -0.08 : -0.03, scale: f.t === 'bottle' ? 1.6 : 1, hi: tgt === f ? 1 : 0 });
    }
    for (const f of R.flares) Q('flare', { x: f.x, z: f.z, mode: 0, yoff: f.y, emis: f.t < 24 ? 1 : (28 - f.t) / 4, scale: 1.5 + Math.min(f.y / 40, 3) });
    if (R.mirrorT > 0) { const at = R.foot || G.boat; Q('flare', { x: at.x, z: at.z, mode: 0, yoff: (R.foot ? R.foot.y : cam.y) + 1.6, emis: R.mirrorT, tint: [1, 1, 0.8], scale: 0.25 }); }
  }

  function drawObj(name, o) {
    const m = MODELS[name];
    gl.uniform4f(OU.u_obj, o.x, o.z, o.yaw || 0, o.mode || 0);
    gl.uniform2f(OU.u_ys, o.yoff || 0, o.scale || 1);
    gl.uniformMatrix4fv(OU.u_local, false, o.local || I4);
    gl.uniform3fv(OU.u_tint, o.tint || ONE3);
    gl.uniform1f(OU.u_emis, o.emis || 0); gl.uniform1f(OU.u_hi, o.hi || 0); gl.uniform1f(OU.u_spec, o.spec === undefined ? 1 : o.spec);
    gl.uniform4fv(OU.u_anim, o.anim || ZERO4);
    gl.uniform1i(OU.u_fidx, o.f || 0);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first * 4);
  }

  function drawScene(R) {
    gl.useProgram(P.obj.p);
    setCommon(P.obj, R); setDisp(P.obj);
    gl.uniform1f(OU.u_time, R.time);
    gl.uniform1i(OU.u_float, 7);
    bind(7, gl.TEXTURE_2D, floatOut);
    gl.bindVertexArray(objVAO);
    for (const [name, o] of SCENE) drawObj(name, o);
    gl.bindVertexArray(null);
  }

  function render(G, R) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    bind(0, gl.TEXTURE_CUBE_MAP, sky.skyTex);
    bind(1, gl.TEXTURE_2D_ARRAY, ocean.dispArr);
    bind(2, gl.TEXTURE_2D_ARRAY, ocean.derivArr);
    bind(3, gl.TEXTURE_2D_ARRAY, ocean.varArr);
    bind(4, gl.TEXTURE_2D_ARRAY, ocean.turbTex);
    bind(5, gl.TEXTURE_2D, ripple.rTex);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
    const s = P.sky;
    gl.useProgram(s.p);
    setCommon(s, R);
    gl.uniformMatrix4fv(s.u.u_invVP, false, cam.inv); gl.uniform3fv(s.u.u_cam, cam.eye);
    gl.uniform3fv(s.u.u_cel0, R.cel[0]); gl.uniform3fv(s.u.u_cel1, R.cel[1]); gl.uniform3fv(s.u.u_cel2, R.cel[2]);
    gl.uniform4fv(s.u.u_bstar, R.bstar); gl.uniform1f(s.u.u_night, R.night * (1 - R.wx.cloud * 0.6));
    fullscreen();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    const o = P.ocean, st = ocean.seaStats(), mesh = ocean.mesh;
    gl.useProgram(o.p);
    setCommon(o, R); setDisp(o);
    gl.uniform1i(o.u.u_deriv, 2); gl.uniform1i(o.u.u_var, 3); gl.uniform1i(o.u.u_turb, 4);
    gl.uniform2f(o.u.u_center, cam.eye[0], cam.eye[2]); gl.uniform1f(o.u.u_ang, mesh.ang);
    gl.uniform1f(o.u.u_foam, R.wx.foam); gl.uniform1f(o.u.u_baseVar, st.baseVar); gl.uniform1f(o.u.u_hs, st.hs); gl.uniform1f(o.u.u_time, R.time);
    fspotU.fill(0); R.fspots.forEach((f, i) => fspotU.set(f, i * 4));
    gl.uniform4fv(o.u.u_fspot, fspotU);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    if (G) drawScene(R);
    if (R.wx.rain > 0.02) {
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(P.rain.p);
      gl.uniform1f(P.rain.u.u_rain, R.wx.rain); gl.uniform1f(P.rain.u.u_time, R.time); gl.uniform1f(P.rain.u.u_aspect, canvas.width / canvas.height);
      const l = Math.min(1, 0.15 + R.exposure * (R.sunE[1] * 0.03 + 0.02));
      gl.uniform3f(P.rain.u.u_tint, 0.75 * l + 0.1, 0.8 * l + 0.1, 0.85 * l + 0.1);
      fullscreen();
      gl.disable(gl.BLEND);
    }
  }

  return { cam, near, camUpdate, project, viewHeading, probeStep, buildScene, floatPass, render };
}
