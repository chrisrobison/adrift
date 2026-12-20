/* WebGL2 context initialization, resource helpers, and context-loss handling */

export function createGLContext(canvas, { onError, onContextLost }) {
  const fail = (msg, canReload = false) => {
    if (onError) onError({ title: 'The game could not start', message: msg, canReload });
    throw new Error(msg);
  };

  let lost = false;
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    lost = true;
    if (onContextLost) onContextLost();
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) fail('Adrift needs WebGL2, which this browser or device does not offer.');
  if (!gl.getExtension('EXT_color_buffer_float')) {
    fail('Adrift needs floating-point render targets (EXT_color_buffer_float), which this GPU does not offer.');
  }
  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
  const ANISO = anisoExt ? Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
      fail('A shader failed to compile: ' + log);
    }
    return s;
  }

  function program(vs, fs, attribs = []) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail('A shader failed to link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
    }
    return { p, u: new Proxy(u, { get: (t, k) => t[k] ?? null }) };
  }

  function tex2D(w, h, fmt, { levels = 1, filter = gl.NEAREST, wrap = gl.CLAMP_TO_EDGE } = {}) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  function texArray(w, h, layers, levels) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA16F, w, h, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (ANISO) gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, ANISO);
    return t;
  }

  function framebuffer(atts) {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    atts.forEach((a, i) => {
      const slot = gl.COLOR_ATTACHMENT0 + i;
      if (a.layer !== undefined) gl.framebufferTextureLayer(gl.FRAMEBUFFER, slot, a.tex, 0, a.layer);
      else if (a.face !== undefined) gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_CUBE_MAP_POSITIVE_X + a.face, a.tex, a.level || 0);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, a, 0);
    });
    gl.drawBuffers(atts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) fail('A render target could not be created (status 0x' + st.toString(16) + ').');
    return f;
  }

  function bind(unit, target, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, tex);
  }

  const emptyVAO = gl.createVertexArray();
  function fullscreen() {
    gl.bindVertexArray(emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    gl, canvas, ANISO,
    isLost: () => lost,
    compile, program, tex2D, texArray, framebuffer, bind, fullscreen
  };
}
