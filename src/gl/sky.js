import { SKY, hourOf } from '../data/constants.js';
import { clamp, rad, sstep } from '../math/mat4.js';
import { STARS, celestial, sunIrradiance, zenithLum } from '../math/celestial.js';

export function createSky(ctx, P) {
  const { gl, framebuffer, fullscreen } = ctx;

  const skyTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, skyTex);
  gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 7, gl.RGBA16F, SKY, SKY);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const skyF = [0, 1, 2, 3, 4, 5].map(f => framebuffer([{ tex: skyTex, face: f }]));

  let skyFace = 0, skyDirty = 6, lastSkySun = [NaN, NaN, NaN];
  let cacheT = NaN, cacheCloud = NaN, baseExp = 1;

  function resetCache() {
    cacheT = NaN;
    cacheCloud = NaN;
    skyDirty = 6;
  }

  function updateValues(G, R) {
    const adaptTarget = R.foot ? 0.6 + 0.4 * R.night : 1;
    if (G.t !== cacheT || R.wx.cloud !== cacheCloud || R.skyAll) {
      cacheT = G.t; cacheCloud = R.wx.cloud;
      const H = rad((hourOf(G.t) - 12) * 15);
      R.sun = celestial(H, 0);
      R.moon = celestial(H + Math.PI * 0.93, rad(-6));
      const overcast = 1 - 0.8 * clamp((R.wx.cloud - 0.55) / 0.45, 0, 1);
      R.sunE = sunIrradiance(R.sun).map(v => v * overcast);
      const me = sunIrradiance(R.moon);
      R.moonE = [me[0] * 0.015, me[1] * 0.018, me[2] * 0.024].map(v => v * sstep(-0.02, 0.1, R.moon[1]));
      R.night = sstep(0.08, -0.12, R.sun[1]);
      R.cel = [celestial(H, 0), celestial(H - Math.PI / 2, 0), celestial(0, Math.PI / 2)];
      STARS.forEach(([ra, dec, b], i) => {
        const d = celestial(H - ra * Math.PI / 12, rad(dec));
        R.bstar.set([d[0], d[1], d[2], b], i * 4);
      });
      baseExp = clamp(0.66 / Math.pow(zenithLum(R.sun), 0.25), 0.4, 9) * (1 + 2.2 * R.night);
    }
    R.adapt = (R.adapt || 1) + (adaptTarget - (R.adapt || 1)) * 0.03;
    R.exposure = baseExp * (1 + R.flash * 3) * R.adapt;
  }

  function step(sunDir, all) {
    if (all) skyDirty = 6;
    else if (Math.abs(sunDir[0] - lastSkySun[0]) + Math.abs(sunDir[1] - lastSkySun[1]) + Math.abs(sunDir[2] - lastSkySun[2]) > 1e-5) skyDirty = 6;
    if (!skyDirty) return;
    lastSkySun = [...sunDir];
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.viewport(0, 0, SKY, SKY);
    gl.useProgram(P.skycube.p);
    gl.uniform3fv(P.skycube.u.u_sunDir, sunDir);
    const n = all ? 6 : 1;
    for (let i = 0; i < n; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, skyF[skyFace]);
      gl.uniform1i(P.skycube.u.u_face, skyFace);
      fullscreen();
      skyFace = (skyFace + 1) % 6;
    }
    skyDirty = Math.max(0, skyDirty - n);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, skyTex);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }

  return { skyTex, resetCache, updateValues, step };
}
