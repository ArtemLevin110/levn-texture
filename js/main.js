import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(pointer: fine)').matches;

/* =========================================================
   3D-модель камеры
   ========================================================= */
const MODEL_URL = 'models/camera.glb';
// Поворот модели, чтобы объектив смотрел на зрителя (ось +Z). Подбирается под конкретный файл.
const MODEL_FIX = { x: 0, y: -Math.PI / 2, z: 0 }; // у Canon со Sketchfab объектив смотрит в +X

// Материалы бесплатной версии модели плоские (почти всё roughness≈1, металл сделан серым пластиком,
// плашки надписей без текстур — белые). Настраиваем по имени материала из файла.
const MATERIAL_TUNE = [
  // плашки, где должны быть текстуры надписей, — под цвет корпуса
  // (у LABELS3 в файле белое свечение emissive = 1 — гасим)
  { match: /^labels/i,                       color: 0x0b0b0b, roughness: 0.38, metalness: 0, emissive: 0x000000 },
  // металлические детали: башмак, кольца, винты
  { match: /^(metal_white|metal_polished|srebro)/i, color: 0x6e6e6e, roughness: 0.3, metalness: 1 },
  { match: /^lens_text/i,                    color: 0xd8d8d8, roughness: 0.5,  metalness: 0 },
  // корпус: полуглянцевый чёрный пластик
  { match: /^(plasticmaterial|shiny_plastic|metal_black|material\.01[46])/i, color: 0x0c0c0c, roughness: 0.3, metalness: 0 },
  { match: /^leather/i,                      color: 0x111111, roughness: 0.62, metalness: 0 },
  { match: /^(rubber|guma)/i,                color: 0x0a0a0a, roughness: 0.55, metalness: 0 },
  // экран и стекло видоискателя
  { match: /^(screen|glass\.)/i,             color: 0x050505, roughness: 0.06, metalness: 0.2 },
  { match: /^material\.015/i,                roughness: 0.35 }, // красное кольцо объектива
];
function tuneMaterial(m) {
  const rule = MATERIAL_TUNE.find((r) => r.match.test(m.name || ''));
  if (!rule) return;
  if (rule.color !== undefined) m.color.setHex(rule.color);
  if (rule.roughness !== undefined) m.roughness = rule.roughness;
  if (rule.metalness !== undefined) m.metalness = rule.metalness;
  if (rule.emissive !== undefined && m.emissive) m.emissive.setHex(rule.emissive);
  m.needsUpdate = true;
}
const MODEL_SIZE = 3.6; // размер модели по самой длинной стороне (в единицах сцены)

/* =========================================================
   Плавный скролл
   ========================================================= */
const lenis = new Lenis({ lerp: 0.085, smoothWheel: true });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

$$('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    if (id.length < 2) { e.preventDefault(); return; }
    const target = $(id);
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(id === '#hero' ? 0 : target, { duration: 1.8 });
  });
});

/* =========================================================
   Сцена
   ========================================================= */
const canvas = $('#gl');
// Если WebGL недоступен — сайт работает без 3D
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
} catch (err) {
  console.warn('WebGL недоступен, 3D отключено:', err);
  renderer = null;
  canvas.remove();
}

const scene = new THREE.Scene();
if (renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
}

const view = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
view.position.set(0, 0, 14);

const key = new THREE.DirectionalLight(0xffffff, 2.0);
key.position.set(5, 7, 9);
const rim = new THREE.DirectionalLight(0xff3a24, 2.5);
rim.position.set(-7, 2, -6);
scene.add(key, rim);

const rig = new THREE.Group();   // позиция и масштаб
const tilt = new THREE.Group();  // реакция на курсор
const spin = new THREE.Group();  // вращение от скролла
rig.add(tilt); tilt.add(spin);
scene.add(rig);

const envMaterials = new Set();
let envNow = -1;
function setEnvIntensity(v) {
  if (Math.abs(v - envNow) < 0.002) return;
  envNow = v;
  envMaterials.forEach((m) => (m.envMapIntensity = v));
}

function loadModel() {
  if (!renderer) return Promise.resolve(null);
  return new Promise((resolve) => {
    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => {
        const obj = gltf.scene;
        obj.rotation.set(MODEL_FIX.x, MODEL_FIX.y, MODEL_FIX.z);
        obj.updateMatrixWorld(true);
        // центрируем и приводим к единому размеру
        const box = new THREE.Box3().setFromObject(obj);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        obj.position.sub(center);
        const wrap = new THREE.Group();
        wrap.add(obj);
        wrap.scale.setScalar(MODEL_SIZE / Math.max(size.x, size.y, size.z));
        obj.traverse((o) => {
          if (o.isMesh && o.material) {
            [].concat(o.material).forEach((m) => {
              if ('envMapIntensity' in m) envMaterials.add(m);
              tuneMaterial(m);
            });
          }
        });
        envNow = -1;
        setEnvIntensity(1);
        spin.add(wrap);
        resolve(wrap);
      },
      undefined,
      (err) => {
        console.warn(`3D-модель не загрузилась (${MODEL_URL}). Положи файл camera.glb в папку models.`, err);
        resolve(null);
      },
    );
  });
}

/* Позы камеры по секциям.
   x, y — доля от половины экрана (-1..1), r* — радианы, s — масштаб.
   ry растёт — камера крутится; y падает — камера спускается. */
const TAU = Math.PI * 2;
const POSES = [
  { id: 'hero',     x: 0.0,   y: 0.04,  rx: 0.18,  ry: -0.6,           rz: 0.04,  s: 1.0 },
  { id: 'reel',     x: 0.76,  y: 0.0,   rx: 0.1,   ry: 1.9,            rz: -0.1,  s: 0.6 },
  { id: 'about',    x: 0.6,   y: -0.08, rx: -0.12, ry: TAU + 0.9,      rz: 0.08,  s: 0.85 },
  { id: 'works',    x: -0.6,  y: -0.32, rx: 0.25,  ry: TAU + 2.6,      rz: -0.06, s: 0.75 },
  { id: 'services', x: 0.62,  y: -0.3,  rx: 0.3,   ry: 2 * TAU + 1.2,  rz: 0.1,   s: 0.75 },
  { id: 'contact',  x: 0.5,   y: -0.28, rx: 0.1,   ry: 3 * TAU - 0.4,  rz: 0.0,   s: 1.0 },
];
const KEYS = ['x', 'y', 'rx', 'ry', 'rz', 's'];
let anchors = [];
let maxScroll = 1;

// Для каждой секции — точка входа и выхода: внутри секции камера держит место
// (медленно докручиваясь и опускаясь), а перелетает в промежутке между секциями.
function computeAnchors() {
  maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  anchors = [];
  POSES.forEach((p, i) => {
    const el = $('#' + p.id);
    const top = el.getBoundingClientRect().top + scrollY;
    const start = i === 0 ? 0 : i === POSES.length - 1 ? maxScroll : top - innerHeight * 0.12;
    anchors.push({ at: Math.min(start, maxScroll), p });
    if (i > 0 && i < POSES.length - 1) {
      const end = top + el.offsetHeight - innerHeight * 0.95;
      if (end > start + 80) anchors.push({ at: Math.min(end, maxScroll), p: { ...p, ry: p.ry + 0.7, y: p.y - 0.05 } });
    }
  });
}

const smooth = (t) => t * t * (3 - 2 * t);
const target = {};
function sampleAt(y) {
  const a = anchors;
  if (y <= a[0].at) { KEYS.forEach((k) => (target[k] = a[0].p[k])); return target; }
  for (let i = 0; i < a.length - 1; i++) {
    if (y <= a[i + 1].at) {
      const t = smooth(THREE.MathUtils.clamp((y - a[i].at) / Math.max(1, a[i + 1].at - a[i].at), 0, 1));
      KEYS.forEach((k) => (target[k] = a[i].p[k] + (a[i + 1].p[k] - a[i].p[k]) * t));
      return target;
    }
  }
  KEYS.forEach((k) => (target[k] = a[a.length - 1].p[k]));
  return target;
}

let halfH = 1, halfW = 1, isMobile = false;
function resize() {
  const w = innerWidth, h = innerHeight;
  if (renderer) renderer.setSize(w, h, false);
  view.aspect = w / h;
  view.updateProjectionMatrix();
  halfH = Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) * view.position.z;
  halfW = halfH * view.aspect;
  isMobile = w < 760;
  computeAnchors();
}

const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
});

const intro = { v: reduceMotion ? 1 : 0 };
const cur = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, s: 1 };
let firstFrame = true;
let darkMix = 0;

function renderFrame(time, dtMs) {
  if (!renderer) return;
  const dt = Math.min(dtMs / 1000, 0.1);
  const t = sampleAt(scrollY);
  const k = firstFrame ? 1 : 1 - Math.exp(-dt * 4.5);
  KEYS.forEach((key) => (cur[key] += (t[key] - cur[key]) * k));
  firstFrame = false;

  const base = Math.min(halfH, halfW * 1.25) * (isMobile ? 0.2 : 0.29);
  const xMul = isMobile ? 0.25 : 1;

  // интро: камера опускается сверху с докруткой
  const iv = intro.v;
  const drop = (1 - iv) * halfH * 1.8;

  rig.position.set(cur.x * halfW * xMul, cur.y * halfH + drop + Math.sin(time * 1.1) * 0.05, 0);
  rig.scale.setScalar(base * cur.s * (0.6 + 0.4 * iv));
  spin.rotation.set(cur.rx, cur.ry - (1 - iv) * 2.4, cur.rz);

  pointer.sx += (pointer.x - pointer.sx) * 0.06;
  pointer.sy += (pointer.y - pointer.sy) * 0.06;
  tilt.rotation.set(pointer.sy * 0.14, pointer.sx * 0.24, 0);

  // на тёмном фоне — сильнее контровой свет и отражения
  const wantDark = document.body.classList.contains('is-dark') ? 1 : 0;
  darkMix += (wantDark - darkMix) * 0.05;
  rim.intensity = 1.2 + darkMix * 4;
  key.intensity = 2.0 + darkMix * 0.8;
  setEnvIntensity(1 + darkMix * 0.3);

  renderer.render(scene, view);
}

/* =========================================================
   Прогресс скролла, шапка
   ========================================================= */
const progress = $('.progress i');
const nav = $('.nav');
let lastY = 0;
lenis.on('scroll', ({ scroll }) => {
  nav.classList.toggle('is-scrolled', scroll > innerHeight * 0.5);
  nav.classList.toggle('is-hidden', scroll > innerHeight && scroll > lastY + 2);
  if (scroll < lastY - 2 || scroll < innerHeight) nav.classList.remove('is-hidden');
  lastY = scroll;
});

gsap.ticker.add((time, dt) => {
  renderFrame(time, dt);
  progress.style.transform = `scaleX(${THREE.MathUtils.clamp(scrollY / maxScroll, 0, 1)})`;
});

/* =========================================================
   Анимации секций
   ========================================================= */
function setupScrollAnimations() {
  // тёмная тема на блоке работ
  ScrollTrigger.create({
    trigger: '#works',
    start: 'top 55%',
    end: 'bottom 45%',
    onToggle: (self) => document.body.classList.toggle('is-dark', self.isActive),
  });

  // текст проявляется по словам
  $$('[data-split]').forEach((el) => {
    const words = el.innerHTML.trim().split(/\s+/);
    el.innerHTML = words.map((w) => `<span class="w">${w}</span>`).join(' ');
    gsap.to(el.querySelectorAll('.w'), {
      opacity: 1, stagger: 0.08, ease: 'none',
      scrollTrigger: { trigger: el, start: 'top 78%', end: 'bottom 45%', scrub: true },
    });
  });

  $$('.title, .contact__title').forEach((el) => {
    gsap.from(el, { y: 50, opacity: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 85%' } });
  });

  gsap.fromTo('.reel__frame',
    { clipPath: 'inset(42% 0% 42% 0% round 14px)' },
    { clipPath: 'inset(0% 0% 0% 0% round 14px)', ease: 'none',
      scrollTrigger: { trigger: '.reel__frame', start: 'top 92%', end: 'top 35%', scrub: true } });

  [['.works__list li', '.works__list'], ['.services__list li', '.services__list'], ['.about__facts > div', '.about__facts']].forEach(([items, trigger]) => {
    gsap.from(items, { y: 36, opacity: 0, stagger: 0.07, duration: 1, ease: 'expo.out', scrollTrigger: { trigger, start: 'top 82%' } });
  });

  gsap.from('.contact__mail, .contact__links li', {
    y: 30, opacity: 0, stagger: 0.06, duration: 1, ease: 'expo.out',
    scrollTrigger: { trigger: '.contact__mail', start: 'top 90%' },
  });
}

/* =========================================================
   Превью работ за курсором (только если указан data-video)
   ========================================================= */
function setupPreview() {
  if (!finePointer) return;
  const box = $('.preview');
  const video = $('video', box);
  const pos = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { pos.tx = e.clientX; pos.ty = e.clientY; });
  gsap.ticker.add(() => {
    pos.x += (pos.tx - pos.x) * 0.14;
    pos.y += (pos.ty - pos.y) * 0.14;
    box.style.translate = `${pos.x + 28}px ${pos.y - box.offsetHeight / 2}px`;
  });

  $$('.works__list a').forEach((a) => {
    a.addEventListener('mouseenter', () => {
      const src = a.dataset.video;
      if (!src) return;
      if (video.getAttribute('src') !== src) video.src = src;
      video.play().catch(() => {});
      box.classList.add('is-on');
    });
    a.addEventListener('mouseleave', () => { box.classList.remove('is-on'); video.pause(); });
    if (a.getAttribute('href') === '#') a.addEventListener('click', (e) => e.preventDefault());
  });
}

/* =========================================================
   Шоурил
   ========================================================= */
function setupReel() {
  const frame = $('.reel__frame');
  const btn = $('.reel__play');
  btn.addEventListener('click', () => {
    const src = frame.dataset.src;
    if (!src) {
      gsap.fromTo(btn, { scale: 0.9 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1, .3)' });
      return;
    }
    const v = document.createElement('video');
    v.src = src; v.controls = true; v.playsInline = true; v.autoplay = true;
    $('.reel__screen', frame).appendChild(v);
    btn.remove();
  });
}

/* =========================================================
   Лоадер (отсчёт 3-2-1) и интро
   ========================================================= */
function runLoader() {
  const loader = $('.loader');
  document.body.classList.add('is-loading');
  lenis.stop();
  return new Promise((resolve) => {
    if (reduceMotion) { loader.remove(); resolve(); return; }
    const num = $('.loader__num', loader);
    const sweep = $('.loader__sweep', loader);
    const tl = gsap.timeline({ onComplete: resolve });
    [3, 2, 1].forEach((n) => {
      tl.call(() => (num.textContent = n));
      tl.fromTo(sweep, { '--a': '0deg' }, { '--a': '360deg', duration: 0.6, ease: 'none' });
    });
  });
}

function hideLoader() {
  const loader = $('.loader');
  if (!loader) return Promise.resolve();
  return new Promise((resolve) => {
    gsap.to(loader, {
      clipPath: 'inset(0% 0% 100% 0%)', duration: 0.9, ease: 'expo.inOut',
      onComplete: () => { loader.remove(); resolve(); },
    });
    gsap.delayedCall(0.55, () => { document.body.classList.remove('is-loading'); lenis.start(); playIntro(); });
  });
}

function playIntro() {
  gsap.from('.hero__word > span', { yPercent: 110, duration: 1.4, ease: 'expo.out', stagger: 0.07 });
  gsap.from('.hero__edit', { opacity: 0, y: 30, duration: 1.4, delay: 0.35, ease: 'expo.out' });
  gsap.from('.hero__bottom > *, .nav > *', { opacity: 0, y: 16, duration: 1, delay: 0.2, stagger: 0.05, ease: 'expo.out' });
  gsap.to(intro, { v: 1, duration: 2.4, ease: 'expo.out' });
}

/* =========================================================
   Старт
   ========================================================= */
resize();
addEventListener('resize', () => { resize(); ScrollTrigger.refresh(); });
ScrollTrigger.addEventListener('refresh', computeAnchors);

setupScrollAnimations();
setupPreview();
setupReel();

// отсчёт идёт, пока грузятся шрифты и модель (модель ждём не дольше 10 секунд)
const modelReady = Promise.race([loadModel(), new Promise((r) => setTimeout(r, 10000))]);
Promise.all([runLoader(), document.fonts ? document.fonts.ready : Promise.resolve(), modelReady]).then(() => {
  ScrollTrigger.refresh();
  hideLoader();
});
