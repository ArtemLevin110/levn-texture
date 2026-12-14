/* =========================================================
   Живой фон «Шторм»: полноэкранный шейдер (WebGL1) под всем сайтом —
   грозовое небо, облака, хребты в дымке. Реагирует на курсор (параллакс),
   прокрутку (скорость разгоняет облака и туман, земля уходит вниз, фон слегка темнеет)
   и наведение на работы (вспышка акцента у курсора).
   (Другие варианты — шёлк, воронка, светлый туман — есть в истории git.)
   ========================================================= */

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uPhase, uScroll, uVel, uDark, uPulse, uCalm;
uniform vec2 uMouse, uFocus;
uniform vec3 uAccent;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

vec3 scene(vec2 p, out float strength) {
  float t = uPhase;
  // FOG: туманный пейзаж — небо, облака, хребты в дымке; при прокрутке земля уходит вниз
  vec3 skyD = mix(vec3(0.16, 0.165, 0.175), vec3(0.50, 0.505, 0.51), smoothstep(-0.45, 0.7, p.y));
  vec3 skyL = mix(vec3(0.97, 0.968, 0.958), vec3(0.86, 0.862, 0.855), smoothstep(-0.4, 0.7, p.y));
  vec3 sky = mix(skyL, skyD, uDark);
  float cl = fbm(vec2(p.x * 1.2 - t * 0.25, p.y * 2.2 + t * 0.05) + uMouse * 0.05);
  sky = mix(sky, sky * mix(1.04, 0.70, uDark), smoothstep(0.35, 0.8, cl) * 0.9);
  vec3 col = sky;
  vec3 rockD = vec3(0.018), rockL = vec3(0.50, 0.50, 0.49);
  vec3 rock = mix(rockL, rockD, uDark);
  strength = 0.0;
  for (int i = 3; i >= 0; i--) {
    float z = float(i);
    float par = 1.0 / (1.0 + z * 0.8);
    float x = p.x + uMouse.x * 0.05 * par + t * 0.02 * par + z * 3.7;
    float base = -0.18 - 0.11 * (3.0 - z) - uScroll * 0.55 * par;
    // Верхняя граница хребта: fbm < 1, ridge <= 1. Выше видим только небо.
    if (p.y > base + 0.28 + 0.08 * par + 0.004) continue;
    float ridge = 1.0 - abs(noise(vec2(x * 2.2, z * 7.0)) * 2.0 - 1.0);
    float hgt = base + 0.28 * fbm(vec2(x * 1.3, z * 5.0)) + 0.08 * ridge * par;
    if (p.y > hgt + 0.004) continue;
    float inside = smoothstep(0.004, -0.004, p.y - hgt);
    float tex = fbm(vec2(x * 9.0, p.y * 9.0)) * 0.35;
    float haze = clamp(z * mix(0.24, 0.2, uDark) + mix(0.1, 0.0, uDark), 0.0, 0.85);
    vec3 lc = mix(rock * (0.8 + tex), sky, haze);
    col = mix(col, lc, inside);
    strength = max(strength, inside * (1.0 - haze));
    // туман у подножия хребта
    float mist = fbm(vec2(x * 1.6 - t * 0.35, p.y * 4.0 + z));
    float band = smoothstep(0.25, 0.0, abs(p.y - hgt + 0.06)) * smoothstep(0.35, 0.75, mist);
    col = mix(col, sky * mix(1.02, 1.15, uDark), band * 0.75);
  }
  return col;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float strength;
  vec3 col = scene(p, strength);
  // при первой прокрутке фон чуть темнеет (за первый экран)
  col *= 1.0 - 0.2 * smoothstep(0.0, 1.0, uScroll);
  // виньетка
  vec2 v = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(v, v) * mix(0.12, 0.6, uDark);
  // вспышка акцента у курсора (наведение на работы)
  vec2 m = vec2(uMouse.x, -uMouse.y) * vec2(uRes.x / uRes.y, 1.0) * 0.5;
  col = mix(col, uAccent, uPulse * 0.22 * exp(-length(p - m) * 3.0));
  // плёночное зерно
  col += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 100.0) - 0.5) * 0.035;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createBackground(look) {
  const canvas = document.createElement('canvas');
  canvas.className = 'bg';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) {
    console.warn('Фон-шейдер не собрался:', err);
    return null;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  ['uRes', 'uTime', 'uPhase', 'uScroll', 'uVel', 'uDark', 'uPulse', 'uCalm', 'uMouse', 'uFocus', 'uAccent']
    .forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
  gl.uniform3fv(U.uAccent, hex(look.accent));

  document.body.prepend(canvas);

  // фон мягкий — рендерим в пониженном разрешении (слабая видеокарта), браузер растягивает
  let lastDraw = -1;
  function resize() {
    lastDraw = -1;
    const scale = Math.min(0.4, Math.sqrt(185000 / (innerWidth * innerHeight)));
    canvas.width = Math.max(2, Math.round(innerWidth * scale));
    canvas.height = Math.max(2, Math.round(innerHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
  }
  resize();
  addEventListener('resize', resize);

  let phase = 0;
  return {
    canvas,
    // s: { time, dt, scroll (экраны), vel (-1..1), dark (0..1), pulse, calm, mouse {x,y}, focus {x,y} в NDC }
    update(s) {
      if (document.hidden) return;
      phase += s.dt * (0.12 + Math.abs(s.vel) * 0.9);
      // Фаза накапливается каждый кадр, но медленные облака обновляем реже.
      if (s.time - lastDraw < 1 / (s.lowPower ? 15 : 24) - 0.001) return;
      lastDraw = s.time;
      const aspect = canvas.width / canvas.height;
      gl.uniform1f(U.uTime, s.time);
      gl.uniform1f(U.uPhase, phase);
      gl.uniform1f(U.uScroll, s.scroll);
      gl.uniform1f(U.uVel, s.vel);
      gl.uniform1f(U.uDark, s.dark);
      gl.uniform1f(U.uPulse, s.pulse);
      gl.uniform1f(U.uCalm, s.calm);
      gl.uniform2f(U.uMouse, s.mouse.x, s.mouse.y);
      gl.uniform2f(U.uFocus, s.focus.x * aspect * 0.5, s.focus.y * 0.5);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
