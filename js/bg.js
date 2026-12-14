/* =========================================================
   Живой фон: полноэкранный шейдер (WebGL1) под всем сайтом.
   Варианты оформления (look) выбираются параметром ?look=… — см. LOOKS.
   Каждый вариант задаёт сцену фона, базовую тему (тёмная/светлая) и акцентный цвет.
   Фон реагирует на курсор (свет/параллакс), прокрутку (скорость разгоняет движение,
   под контентом фон затихает), смену темы на блоке работ и наведение на работы (вспышка акцента).
   ========================================================= */

export const LOOKS = {
  noir:   { mode: 'SILK',   dark: true,  accent: '#e3120b', onAccent: '#ffffff', title: 'Чёрный шёлк' },
  pearl:  { mode: 'SILK',   dark: false, accent: '#2b3dff', onAccent: '#ffffff', title: 'Жемчуг' },
  vortex: { mode: 'VORTEX', dark: true,  accent: '#c6ff1a', onAccent: '#0b0b0b', title: 'Воронка' },
  mist:   { mode: 'FOG',    dark: false, accent: '#ff5a1f', onAccent: '#ffffff', title: 'Туман' },
  storm:  { mode: 'FOG',    dark: true,  accent: '#8fd3ff', onAccent: '#0b0b0b', title: 'Шторм' },
};

export function currentLook() {
  const id = document.documentElement.dataset.look;
  return id && LOOKS[id] ? { id, ...LOOKS[id] } : null;
}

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

/* ---------- SILK: глянцевые складки, по ним бегут блики ---------- */
float silkH(vec2 p, float t) {
  vec2 q = p;
  q += 0.28 * vec2(sin(q.y * 1.6 + t * 0.9), sin(q.x * 1.2 - t * 0.7));
  float h = sin(q.x * 2.1 + q.y * 1.2 + t) * 0.55;
  h += sin(-q.x * 1.0 + q.y * 2.7 - t * 1.3 + sin(q.x * 1.4 + t) * 1.3) * 0.32;
  h += sin(length(q - vec2(0.7, -0.35)) * 3.6 - t * 1.6) * 0.14;
  return h;
}
vec3 scene(vec2 p, out float strength) {
  float t = uPhase;
#if defined(SILK)
  p = p * 1.45 + uMouse * vec2(0.06, -0.05);
  float e = 0.003;
  float h = silkH(p, t);
  vec2 g = vec2(silkH(p + vec2(e, 0.0), t) - h, silkH(p + vec2(0.0, e), t) - h) / e;
  vec3 n = normalize(vec3(-g * 0.75, 1.0));
  vec3 L = normalize(vec3(-0.45 + uMouse.x * 0.7, 0.55 - uMouse.y * 0.5, 0.75));
  float dif = clamp(dot(n, L), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 42.0);
  float fres = pow(1.0 - n.z, 1.5);
  // композиция: складки сильнее справа-сверху, слева у текста спокойнее
  float comp = smoothstep(-1.1, 0.7, p.x * 0.9 + p.y * 0.5);
  strength = comp;
  float soft = pow(dif, 4.0);
  vec3 dark = vec3(0.025) + vec3(0.42) * soft + vec3(1.0) * spec + uAccent * fres * 0.12;
  vec3 light = vec3(0.935, 0.932, 0.915) * (0.60 + 0.40 * pow(dif, 1.6)) + vec3(0.12) * spec;
  vec3 baseC = mix(vec3(0.925, 0.922, 0.905), vec3(0.03), uDark);
  return mix(baseC, mix(light, dark, uDark), 0.3 + 0.7 * comp);
#elif defined(VORTEX)
  vec2 c = uFocus + uMouse * vec2(0.03, -0.03);
  vec2 d = p - c;
  float r = length(d);
  float a = atan(d.y, d.x);
  float lr = log(r + 0.001);
  float phi = 2.0 * a + 3.2 * lr - t * 1.6;          // поперёк витка
  float psi = 3.0 * a - 2.0 * lr * 1.6 + t * 0.6;     // вдоль витка
  float tube = 0.5 + 0.5 * sin(phi);
  float body = smoothstep(0.25, 0.95, tube);
  float ribs = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(psi * 22.0), 2.0);
  float stripe = pow(max(sin(phi + 0.9 + uMouse.x * 0.6), 0.0), 10.0);
  float depth = smoothstep(0.03, 0.45, r) * (0.55 + 0.45 * smoothstep(1.3, 0.35, r));
  strength = depth;
  float lum = body * ribs * (0.18 + 0.9 * stripe) * depth;
  vec3 dark = vec3(0.03) + vec3(lum) + uAccent * stripe * body * depth * 0.07;
  vec3 light = vec3(0.925, 0.922, 0.905) - vec3(0.42) * body * (1.0 - ribs * 0.6) * depth + vec3(0.06) * stripe * depth;
  return mix(light, dark, uDark);
#else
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
    float ridge = 1.0 - abs(noise(vec2(x * 2.2, z * 7.0)) * 2.0 - 1.0);
    float hgt = base + 0.28 * fbm(vec2(x * 1.3, z * 5.0)) + 0.08 * ridge * par;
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
#endif
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float strength;
  vec3 col = scene(p, strength);
  // под контентом фон затихает, чтобы не мешать тексту
  vec3 base = mix(vec3(0.925, 0.922, 0.905), vec3(0.04), uDark);
#if defined(FOG)
  base = col;
#endif
  col = mix(col, mix(base, col, 0.45), uCalm);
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
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, `#define ${look.mode}\n${FRAG}`));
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
  const SCALE = look.mode === 'FOG' ? 0.4 : 0.5;
  function resize() {
    canvas.width = Math.max(2, Math.round(innerWidth * SCALE));
    canvas.height = Math.max(2, Math.round(innerHeight * SCALE));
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
