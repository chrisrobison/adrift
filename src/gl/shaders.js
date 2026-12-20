import { PROBES } from '../data/constants.js';

const V300 = '#version 300 es\n';
const PREC = `precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp samplerCube;
`;
const S = (body, defs = '') => V300 + defs + PREC + body;

const CPLX = `
const float PI = 3.141592653589793;
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 a) { return vec2(-a.y, a.x); }
`;

const VS_FULL = S(`
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`);

const FS_SPEC = S(CPLX + `
uniform sampler2D u_h0, u_h1;
uniform float u_L, u_N, u_tf, u_w0, u_mix;
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 k = (vec2(p) - 0.5 * u_N) * (2.0 * PI / u_L);
  float kl = length(k);
  if (kl < 1e-6) { oA = vec4(0.0); oB = vec4(0.0); return; }
  vec4 h0 = mix(texelFetch(u_h0, p, 0), texelFetch(u_h1, p, 0), u_mix);
  float m = floor(sqrt(9.81 * kl) / u_w0 + 0.5);
  float ph = 2.0 * PI * fract(m * u_tf);
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e);
  vec2 ih = imul(h);
  vec2 kn = k / kl;
  vec2 dx = ih * kn.x, dz = ih * kn.y, hx = ih * k.x, hz = ih * k.y;
  vec2 dxx = -h * (k.x * kn.x), dzz = -h * (k.y * kn.y), dxz = -h * (k.x * kn.y);
  oA = vec4(dx + imul(h), dz + imul(dxz));
  oB = vec4(hx + imul(hz), dxx + imul(dzz));
}`);

const FFT_BODY = CPLX + `
uniform sampler2D u_in0;
#ifdef TWO
uniform sampler2D u_in1;
#endif
uniform int u_N, u_sub, u_horiz;
layout(location = 0) out vec4 o0;
#ifdef TWO
layout(location = 1) out vec4 o1;
#endif
vec4 bfly(vec4 a, vec4 b, vec2 w) { return vec4(a.xy + cmul(w, b.xy), a.zw + cmul(w, b.zw)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int idx = u_horiz == 1 ? p.x : p.y;
  int hs = u_sub >> 1;
  int ev = (idx / u_sub) * hs + (idx % hs);
  int od = ev + (u_N >> 1);
  ivec2 pe = u_horiz == 1 ? ivec2(ev, p.y) : ivec2(p.x, ev);
  ivec2 po = u_horiz == 1 ? ivec2(od, p.y) : ivec2(p.x, od);
  float ang = 2.0 * PI * float(idx % u_sub) / float(u_sub);
  vec2 w = vec2(cos(ang), sin(ang));
  o0 = bfly(texelFetch(u_in0, pe, 0), texelFetch(u_in0, po, 0), w);
#ifdef TWO
  o1 = bfly(texelFetch(u_in1, pe, 0), texelFetch(u_in1, po, 0), w);
#endif
}`;

const FS_MERGE = S(`
uniform sampler2D u_A, u_B;
uniform sampler2DArray u_turb;
uniform int u_layer;
uniform float u_lambda, u_dt, u_decay;
layout(location = 0) out vec4 oDisp;
layout(location = 1) out vec4 oDer;
layout(location = 2) out vec4 oTurb;
layout(location = 3) out vec4 oVar;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = ((p.x + p.y) & 1) == 0 ? 1.0 : -1.0;
  vec4 a = texelFetch(u_A, p, 0) * s;
  vec4 b = texelFetch(u_B, p, 0) * s;
  float jxx = 1.0 + u_lambda * b.z, jzz = 1.0 + u_lambda * b.w, jxz = u_lambda * a.w;
  float J = jxx * jzz - jxz * jxz;
  float prev = texelFetch(u_turb, ivec3(p, u_layer), 0).x;
  float t = min(J, prev + u_dt * u_decay / max(J, 0.5));
  oDisp = vec4(u_lambda * a.x, a.y, u_lambda * a.z, 1.0);
  oDer = vec4(b.x, b.y, u_lambda * b.z, u_lambda * b.w);
  oTurb = vec4(t, 0.0, 0.0, 1.0);
  oVar = vec4(b.x * b.x, b.y * b.y, b.x * b.y, 1.0);
}`);

const FS_REVO = S(CPLX + `
uniform sampler2D u_state;
uniform float u_L, u_N, u_dt, u_damp, u_visc;
uniform vec2 u_shift;
uniform int u_count;
uniform vec4 u_imp[16];
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 n = vec2(p) - 0.5 * u_N;
  vec2 k = n * (2.0 * PI / u_L);
  float kl = length(k);
  if (kl < 1e-6) { o = vec4(0.0); return; }
  vec4 s = texelFetch(u_state, p, 0);
  float sp = 2.0 * PI * fract(dot(n, u_shift / u_L));
  vec2 es = vec2(cos(sp), sin(sp));
  s = vec4(cmul(s.xy, es), cmul(s.zw, es));
  float w = sqrt(9.81 * kl + 7.4e-5 * kl * kl * kl);
  float c = cos(w * u_dt), sn = sin(w * u_dt);
  vec2 h = s.xy * c + s.zw * (sn / w);
  vec2 v = s.zw * c - s.xy * (w * sn);
  float d = exp(-(u_damp + u_visc * kl * kl) * u_dt);
  h *= d; v *= d;
  float hp = 1.0 - exp(-kl * kl * 40.0);
  for (int i = 0; i < 16; i++) {
    if (i >= u_count) break;
    vec4 q = u_imp[i];
    float r2 = q.w * q.w;
    float a = q.z * PI * r2 / (u_L * u_L) * exp(-0.25 * kl * kl * r2) * hp;
    float ph = -2.0 * PI * fract(dot(n, q.xy / u_L));
    h += a * vec2(cos(ph), sin(ph));
  }
  o = vec4(h, v);
}`);

const FS_RBUILD = S(CPLX + `
uniform sampler2D u_state;
uniform float u_L, u_N;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 k = (vec2(p) - 0.5 * u_N) * (2.0 * PI / u_L);
  vec2 H = texelFetch(u_state, p, 0).xy;
  o = vec4(H * (1.0 - k.x), imul(H) * k.y);
}`);

const FS_RFINAL = S(`
uniform sampler2D u_in;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = ((p.x + p.y) & 1) == 0 ? 1.0 : -1.0;
  vec4 r = texelFetch(u_in, p, 0) * s;
  o = vec4(r.x, r.y, r.z, 1.0);
}`);

const FS_SKYCUBE = S(`
in vec2 v_uv;
out vec4 o;
uniform int u_face;
uniform vec3 u_sunDir;
const float PI = 3.141592653589793;
const float RP = 6371e3, RA = 6471e3, HR = 8000.0, HM = 1200.0, GM = 0.76, ISUN = 20.0;
const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const vec3 BO = vec3(0.65e-6, 1.881e-6, 0.085e-6);
const float BM = 21e-6;
vec2 rsi(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c;
  if (d < 0.0) return vec2(1e9, -1e9);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}
vec3 atmo(vec3 rd, vec3 sd) {
  vec3 ro = vec3(0.0, RP + 2.0, 0.0);
  float tmax = rsi(ro, rd, RA).y;
  float mu = dot(rd, sd);
  float pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  float g2 = GM * GM;
  float pm = 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * GM * mu, 1.5));
  vec3 sr = vec3(0.0), sm = vec3(0.0);
  float odr = 0.0, odm = 0.0;
  const int NS = 20, NL = 6;
  for (int i = 0; i < NS; i++) {
    float f0 = float(i) / float(NS), f1 = float(i + 1) / float(NS);
    float t0 = tmax * f0 * f0, t1 = tmax * f1 * f1, ds = t1 - t0;
    vec3 pos = ro + rd * (0.5 * (t0 + t1));
    float h = length(pos) - RP;
    float hr = exp(-h / HR) * ds, hm = exp(-h / HM) * ds;
    odr += hr; odm += hm;
    if (rsi(pos, sd, RP).x > 0.0) continue;
    float tl = rsi(pos, sd, RA).y, dl = tl / float(NL);
    float lr = 0.0, lm = 0.0;
    for (int j = 0; j < NL; j++) {
      float hl = length(pos + sd * (dl * (float(j) + 0.5))) - RP;
      lr += exp(-hl / HR) * dl; lm += exp(-hl / HM) * dl;
    }
    vec3 att = exp(-((BR + BO) * (odr + lr) + BM * 1.1 * (odm + lm)));
    sr += hr * att; sm += hm * att;
  }
  return ISUN * (sr * BR * pr + sm * BM * pm);
}
vec3 faceDir(int f, vec2 uv) {
  vec2 c = uv * 2.0 - 1.0;
  if (f == 0) return vec3(1.0, -c.y, -c.x);
  if (f == 1) return vec3(-1.0, -c.y, c.x);
  if (f == 2) return vec3(c.x, 1.0, c.y);
  if (f == 3) return vec3(c.x, -1.0, -c.y);
  if (f == 4) return vec3(c.x, -c.y, 1.0);
  return vec3(-c.x, -c.y, -1.0);
}
void main() {
  vec3 d = normalize(faceDir(u_face, v_uv));
  d = normalize(vec3(d.x, max(d.y, 0.0) + 0.002, d.z));
  o = vec4(atmo(d, u_sunDir) + vec3(0.0004, 0.0008, 0.0019) * (1.0 + 1.6 * (1.0 - d.y)), 1.0);
}`);

const COMMON = `
const float PI = 3.141592653589793;
uniform samplerCube u_sky;
uniform vec3 u_sunDir, u_sunE, u_moonDir, u_moonE, u_water;
uniform float u_cloud, u_exposure, u_fog;
uniform vec2 u_cloudOff;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 7; i++) { if (i >= oct) break; s += a * vnoise(p); p = m * p + vec2(3.7, 1.3); a *= 0.5; }
  return s;
}
vec3 skyAmb() { return textureLod(u_sky, vec3(0.0, 1.0, 0.0), 6.0).rgb; }
vec3 horizonSky(vec3 d) { return textureLod(u_sky, normalize(vec3(d.x, 0.03, d.z)), 1.0).rgb; }
vec4 clouds(vec3 rd, int oct) {
  if (u_cloud < 0.01 || rd.y < 0.012) return vec4(0.0);
  float t = 1.0 / rd.y;
  vec2 p = rd.xz * t * 4.0 + u_cloudOff;
  float n = fbm(p, oct);
  float cov = mix(0.74, 0.24, u_cloud);
  float d = smoothstep(cov, cov + 0.2, n);
  if (d <= 0.0) return vec4(0.0);
  float n2 = fbm(p + u_sunDir.xz * 0.45, oct > 4 ? 4 : oct);
  float lit = clamp(0.55 + (n - n2) * 3.5, 0.0, 1.0);
  float thick = smoothstep(cov, cov + 0.42, n) * (0.6 + 0.4 * u_cloud);
  float fwd = pow(max(dot(rd, u_sunDir), 0.0), 8.0);
  vec3 col = u_sunE * (0.016 + 0.03 * lit + 0.06 * fwd * (1.0 - thick)) * (1.0 - 0.65 * thick)
           + u_moonE * (0.02 + 0.04 * lit) * (1.0 - 0.5 * thick) + skyAmb() * (1.15 - 0.6 * thick);
  col = mix(horizonSky(rd), col, exp(-t * 0.05));
  return vec4(col, d * smoothstep(0.012, 0.09, rd.y));
}
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 finish(vec3 c, vec2 fc) {
  vec3 x = c * u_exposure;
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  vec3 h = x * (aces(vec3(l)).r / max(l, 1e-6));
  h /= max(1.0, max(h.r, max(h.g, h.b)));
  c = pow(mix(aces(x), h, 0.35), vec3(1.0 / 2.2));
  return c + (hash12(fc) - 0.5) / 255.0;
}
`;

// islands: x, z, beach radius, seed. Shoreline radius varies with angle exactly as the island meshes do.
const ISL = `
uniform vec4 u_isl[4];
float islRf(vec4 q, vec2 rel) {
  float th = atan(rel.y, rel.x);
  return q.z * (1.0 + 0.05 * sin(th * 3.0 + q.w) + 0.03 * sin(th * 5.0 + q.w * 2.1) + 0.02 * sin(th * 9.0 + q.w));
}
float shoreDist(vec2 xz) {
  float m = 1e9;
  for (int i = 0; i < 4; i++) {
    vec4 q = u_isl[i]; vec2 r = xz - q.xy; float dl = length(r);
    m = min(m, dl > q.z * 1.15 + 60.0 ? dl - q.z * 1.1 : dl - islRf(q, r));
  }
  return m;
}
float shallow(vec2 xz) { return 1.0 - smoothstep(-6.0, 45.0, shoreDist(xz)); }
`;

const DISP = ISL + `
uniform sampler2DArray u_disp;
uniform sampler2D u_ripple;
uniform vec4 u_L;
uniform vec2 u_rO;
uniform float u_rL;
float rWin(vec2 uv) { vec2 a = smoothstep(vec2(0.0), vec2(0.12), uv) * (1.0 - smoothstep(vec2(0.88), vec2(1.0), uv)); return a.x * a.y; }
vec3 oceanDisp(vec2 xz, float sp) {
  vec3 d = vec3(0.0);
  for (int c = 0; c < 4; c++) {
    float lod = max(log2(sp * 256.0 / u_L[c]), 0.0);
    d += textureLod(u_disp, vec3(xz / u_L[c], float(c)), lod).xyz;
  }
  d *= mix(1.0, 0.12, shallow(xz));
  vec2 ruv = (xz - u_rO) / u_rL + 0.5;
  float w = rWin(ruv);
  if (w > 0.0) d.y += textureLod(u_ripple, ruv, max(log2(sp * 512.0 / u_rL), 0.0)).x * w;
  return d;
}
`;

const FS_SKY = S(COMMON + `
uniform mat4 u_invVP;
uniform vec3 u_cam, u_cel0, u_cel1, u_cel2;
uniform vec4 u_bstar[24];
uniform float u_night;
in vec2 v_uv;
out vec4 o;
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 starField(vec3 rd) {
  vec3 c = vec3(dot(u_cel0, rd), dot(u_cel1, rd), dot(u_cel2, rd));
  vec3 p = c * 150.0, i = floor(p), f = fract(p) - 0.5;
  float h = hash13(i);
  if (h < 0.982) return vec3(0.0);
  vec3 off = (vec3(hash13(i + 7.1), hash13(i + 3.3), hash13(i + 5.9)) - 0.5) * 0.6;
  float d = length(f - off), b = (h - 0.982) / 0.018;
  return mix(vec3(1.0, 0.82, 0.65), vec3(0.75, 0.85, 1.0), hash13(i + 1.7)) * (b * b * 0.5 + 0.02) * exp(-d * d * 90.0);
}
void main() {
  vec4 w = u_invVP * vec4(v_uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rd = normalize(w.xyz / w.w - u_cam);
  vec3 col;
  if (rd.y >= 0.0) {
    col = texture(u_sky, rd).rgb;
    float cs = dot(rd, u_sunDir);
    col += u_sunE * (smoothstep(0.99996, 0.99998, cs) * 1500.0 + pow(max(cs, 0.0), 1800.0) * 0.8 + pow(max(cs, 0.0), 90.0) * 0.015);
    if (u_night > 0.0) {
      vec3 st = starField(rd) * 0.25;
      for (int i = 0; i < 24; i++) {
        vec4 s = u_bstar[i];
        float e = 1.0 - dot(rd, s.xyz);
        st += vec3(0.95, 0.95, 1.0) * s.w * (exp(-e * 2.5e5) * 0.6 + exp(-e * 2.0e4) * 0.02);
      }
      col += st * u_night * smoothstep(0.0, 0.12, rd.y);
      float cm = dot(rd, u_moonDir);
      col += u_moonE * (smoothstep(0.99994, 0.99996, cm) * 400.0 + pow(max(cm, 0.0), 300.0) * 0.06);
    }
    vec4 cl = clouds(rd, 6);
    col = mix(col, cl.rgb, cl.a);
  } else {
    vec3 r = vec3(rd.x, -rd.y, rd.z);
    float F = 0.02 + 0.98 * pow(1.0 + rd.y, 5.0);
    col = F * textureLod(u_sky, r, 2.0).rgb + (1.0 - F) * u_water * (u_sunE * max(u_sunDir.y, 0.0) + u_moonE * max(u_moonDir.y, 0.0) + skyAmb() * PI);
    col = mix(col, horizonSky(rd), 0.75);
  }
  o = vec4(finish(col, gl_FragCoord.xy), 1.0);
}`);

const VS_OCEAN = S(DISP + `
in vec2 a_pos;
uniform vec2 u_center;
uniform mat4 u_vp;
uniform float u_ang;
out vec3 v_world;
out vec2 v_xz;
out float v_h;
void main() {
  vec2 xz = u_center + a_pos;
  float sp = max(length(a_pos) * u_ang, 0.02);
  vec3 d = oceanDisp(xz, sp);
  vec3 wp = vec3(xz.x, 0.0, xz.y) + d;
  v_world = wp; v_xz = xz; v_h = d.y;
  gl_Position = u_vp * vec4(wp, 1.0);
}`);

const FS_OCEAN = S(COMMON + ISL + `
uniform sampler2DArray u_deriv, u_var, u_turb;
uniform sampler2D u_ripple;
uniform vec4 u_L;
uniform vec2 u_rO;
uniform float u_rL;
uniform vec3 u_cam;
uniform float u_foam, u_baseVar, u_hs, u_time;
uniform vec4 u_fspot[8];
in vec3 v_world;
in vec2 v_xz;
in float v_h;
out vec4 o;
float rWin(vec2 uv) { vec2 a = smoothstep(vec2(0.0), vec2(0.12), uv) * (1.0 - smoothstep(vec2(0.88), vec2(1.0), uv)); return a.x * a.y; }
float Lambda(float c, float s2) { float v = c / sqrt(max(1.0 - c * c, 1e-6) * 2.0 * s2); return exp(-v * v) / (2.0 * v * 1.7724539); }
float sunSpec(vec3 L, vec3 V, vec3 N, float s2) {
  vec3 H = normalize(L + V);
  float zH = max(dot(H, N), 1e-3), zL = max(dot(L, N), 0.01), zV = max(dot(V, N), 0.01);
  float zH2 = zH * zH;
  float p = exp(-0.5 * ((1.0 - zH2) / zH2) / s2) / (2.0 * PI * s2);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  float Gs = 1.0 / (1.0 + Lambda(zL, s2) + Lambda(zV, s2));
  return F * p * Gs / (4.0 * zV * zH2 * zH2);
}
void main() {
  vec3 toCam = u_cam - v_world;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 sl = vec2(0.0), jj = vec2(0.0), vr = vec2(0.0);
  float tb = 0.0;
  float sd = shoreDist(v_xz);
  float sh = 1.0 - smoothstep(-6.0, 45.0, sd);
  for (int c = 0; c < 4; c++) {
    vec3 uvw = vec3(v_xz / u_L[c], float(c));
    vec4 d = texture(u_deriv, uvw);
    vec4 q = texture(u_var, uvw);
    sl += d.xy; jj += d.zw;
    vr += max(q.xy - d.xy * d.xy, vec2(0.0));
    tb += texture(u_turb, uvw).x - 1.0;
  }
  float damp = mix(1.0, 0.3, sh);
  sl *= damp; jj *= damp; tb *= damp;
  vec2 ruv = (v_xz - u_rO) / u_rL + 0.5;
  float rw = rWin(ruv);
  if (rw > 0.0) sl += texture(u_ripple, ruv).yz * rw;
  vec2 slope = sl / max(1.0 + jj, vec2(0.3));
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float s2 = 0.5 * (vr.x + vr.y) * damp + u_baseVar;
  float NV = dot(N, V);
  if (NV < 0.05) { N = normalize(N + V * (0.05 - NV)); NV = dot(N, V); }
  float F = 0.02 + 0.98 * pow(1.0 - clamp(NV, 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = textureLod(u_sky, R, clamp(log2(sqrt(s2) / 0.016), 0.0, 5.0)).rgb;
  vec4 cl = clouds(R, 3);
  refl = mix(refl, cl.rgb, cl.a * 0.9);
  vec3 L = u_sunDir;
  vec3 spec = u_sunE * sunSpec(L, V, N, s2) + u_moonE * sunSpec(u_moonDir, V, N, s2);
  vec3 amb = skyAmb();
  vec3 Ed = u_sunE * max(L.y, 0.0) + u_moonE * max(u_moonDir.y, 0.0) + amb * PI;
  vec3 tint = mix(u_water, vec3(0.006, 0.032, 0.03), sh * sh);
  vec3 body = tint * Ed;
  float hh = max(v_h / max(u_hs, 0.3) + 0.2, 0.0);
  float k1 = hh * pow(max(dot(L, -V), 0.0), 4.0) * pow(0.5 - 0.5 * dot(L, N), 3.0);
  vec3 sss = vec3(0.004, 0.03, 0.024) * u_sunE * k1;
  vec3 col = F * refl + spec + (1.0 - F) * (body + sss);
  float fc = clamp((-tb - (0.85 - 0.33 * u_foam)) * 2.5, 0.0, 1.0) * step(0.01, u_foam);
  float shore = (1.0 - smoothstep(0.0, 9.0, sd)) * smoothstep(0.3, 0.95, 0.5 + 0.5 * sin(sd * 0.8 - u_time * 1.3 + vnoise(v_xz * 0.12) * 6.0));
  fc = max(fc, shore * 0.8 + (1.0 - smoothstep(-1.0, 1.5, sd)) * 0.6);
  for (int i = 0; i < 8; i++) {
    vec4 f = u_fspot[i];
    if (f.w > 0.0) fc = max(fc, f.w * (1.0 - smoothstep(f.z * 0.25, f.z, length(v_xz - f.xy))));
  }
  if (fc > 0.0) {
    float fn = vnoise(v_xz * 1.3) * 0.5 + vnoise(v_xz * 3.7 + 11.0) * 0.3 + vnoise(v_xz * 9.1 + 3.0) * 0.2;
    float pat = mix(fc, smoothstep(0.6 - 0.5 * fc, 0.8 - 0.35 * fc, fn) * fc, clamp(1.0 - dist / 500.0, 0.0, 1.0));
    vec3 fcol = vec3(0.9) * ((u_sunE * max(dot(N, L), 0.0) + u_moonE * max(dot(N, u_moonDir), 0.0)) / PI + amb);
    col = mix(col, fcol, pat);
  }
  col = mix(col, horizonSky(-V), 1.0 - exp(-dist * u_fog));
  o = vec4(finish(col, gl_FragCoord.xy), 1.0);
}`);

const VS_OBJ = S(`
in vec3 a_pos;
in vec3 a_nrm;
in vec4 a_col;
uniform mat4 u_vp, u_local;
uniform vec4 u_obj, u_anim;
uniform vec2 u_ys;
uniform float u_time;
uniform sampler2D u_float;
uniform int u_fidx;
out vec3 v_n;
out vec3 v_world;
out vec4 v_col;
void main() {
  vec3 lp = (u_local * vec4(a_pos, 1.0)).xyz;
  vec3 ln = mat3(u_local) * a_nrm;
  if (u_anim.x > 0.0) {
    float w = 1.0 - smoothstep(-1.8, 1.2, lp.z);
    lp.x += sin(lp.z * u_anim.y - u_time * u_anim.z) * u_anim.x * (0.2 + w);
  }
  float cy = cos(u_obj.z), sy = sin(u_obj.z);
  mat3 R = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  vec3 P = vec3(u_obj.x, u_ys.x, u_obj.y);
  if (u_obj.w > 0.5) {
    vec4 fp = texelFetch(u_float, ivec2(u_fidx * 2, 0), 0);
    P = fp.xyz + vec3(0.0, u_ys.x, 0.0);
    if (u_obj.w < 1.5) {
      vec3 up = texelFetch(u_float, ivec2(u_fidx * 2 + 1, 0), 0).xyz;
      vec3 rt = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
      R = mat3(rt, up, cross(rt, up)) * R;
    } else P.y = fp.y * 0.9 + u_ys.x;
  }
  vec3 wp = P + R * (lp * u_ys.y);
  v_world = wp; v_n = R * ln; v_col = a_col;
  gl_Position = u_vp * vec4(wp, 1.0);
}`);

const FS_FLOAT = S(DISP + `
uniform sampler2D u_params;
out vec4 o;
void main() {
  int x = int(gl_FragCoord.x);
  vec4 q = texelFetch(u_params, ivec2(x / 2, 0), 0);
  float e = q.z;
  vec3 d0 = oceanDisp(q.xy, e);
  if ((x & 1) == 0) { o = vec4(q.x + d0.x, d0.y, q.y + d0.z, 1.0); return; }
  vec3 px = oceanDisp(q.xy + vec2(e, 0.0), e) - oceanDisp(q.xy - vec2(e, 0.0), e) + vec3(2.0 * e, 0.0, 0.0);
  vec3 pz = oceanDisp(q.xy + vec2(0.0, e), e) - oceanDisp(q.xy - vec2(0.0, e), e) + vec3(0.0, 0.0, 2.0 * e);
  o = vec4(normalize(mix(vec3(0.0, 1.0, 0.0), normalize(cross(pz, px)), q.w)), 1.0);
}`);

const FS_OBJ = S(COMMON + `
uniform vec3 u_cam, u_tint;
uniform float u_emis, u_hi, u_time, u_spec;
in vec3 v_n;
in vec3 v_world;
in vec4 v_col;
out vec4 o;
void main() {
  vec3 N = normalize(v_n);
  vec3 V = normalize(u_cam - v_world);
  if (dot(N, V) < 0.0) N = -N;
  vec3 alb = v_col.rgb * u_tint;
  vec3 amb = textureLod(u_sky, normalize(vec3(N.x, abs(N.y) + 0.05, N.z)), 4.0).rgb * (N.y < 0.0 ? 0.4 : 1.0);
  vec3 col = alb * ((u_sunE * max(dot(N, u_sunDir), 0.0) + u_moonE * max(dot(N, u_moonDir), 0.0)) / PI + amb);
  vec3 H = normalize(u_sunDir + V);
  float F = 0.04 + 0.96 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  col += u_sunE * F * pow(max(dot(N, H), 0.0), 40.0) * 1.9 * max(dot(N, u_sunDir), 0.0) * u_spec;
  if (v_col.a > 0.5) col = alb * (0.3 + 40.0 * u_emis);
  col += alb * u_hi * (0.55 + 0.35 * sin(u_time * 6.0)) * (skyAmb() * 5.0 + 0.03);
  float dist = length(u_cam - v_world);
  col = mix(col, horizonSky(-V), 1.0 - exp(-dist * u_fog));
  o = vec4(finish(col, gl_FragCoord.xy), 1.0);
}`);

const FS_PROBE = S(DISP + `
uniform vec4 u_probe[${PROBES}];
out vec4 o;
void main() { vec4 q = u_probe[int(gl_FragCoord.x)]; o = vec4(oceanDisp(q.xy, q.z), 1.0); }`);

const FS_RAIN = S(`
uniform float u_rain, u_time, u_aspect;
uniform vec3 u_tint;
in vec2 v_uv;
out vec4 o;
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec2 uv = vec2(v_uv.x * u_aspect, v_uv.y);
  float a = 0.0;
  for (int l = 0; l < 3; l++) {
    float fl = float(l), sc = 26.0 + fl * 22.0;
    vec2 p = vec2((uv.x + uv.y * 0.18) * sc, uv.y * sc * 0.09 + u_time * (5.0 + fl * 2.5));
    vec2 i = floor(p), f = fract(p);
    float h = h12(i + fl * 17.0);
    if (h > 1.0 - 0.45 * u_rain) {
      float x = abs(f.x - fract(h * 13.7) * 0.8 - 0.1);
      a += (1.0 - smoothstep(0.0, 0.05, x)) * smoothstep(0.0, 0.35, f.y) * (1.0 - smoothstep(0.55, 1.0, f.y)) * (0.32 - fl * 0.08);
    }
  }
  o = vec4(u_tint, clamp(a * u_rain, 0.0, 0.5));
}`);

export function createPrograms(ctx) {
  const { program } = ctx;
  return {
    spec: program(VS_FULL, FS_SPEC),
    fft2: program(VS_FULL, S(FFT_BODY, '#define TWO\n')),
    fft1: program(VS_FULL, S(FFT_BODY)),
    merge: program(VS_FULL, FS_MERGE),
    revo: program(VS_FULL, FS_REVO),
    rbuild: program(VS_FULL, FS_RBUILD),
    rfinal: program(VS_FULL, FS_RFINAL),
    skycube: program(VS_FULL, FS_SKYCUBE),
    sky: program(VS_FULL, FS_SKY),
    probe: program(VS_FULL, FS_PROBE),
    float: program(VS_FULL, FS_FLOAT),
    rain: program(VS_FULL, FS_RAIN),
    ocean: program(VS_OCEAN, FS_OCEAN, ['a_pos']),
    obj: program(VS_OBJ, FS_OBJ, ['a_pos', 'a_nrm', 'a_col'])
  };
}
