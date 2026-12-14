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
// у Canon со Sketchfab объектив смотрит в −Z, а корпус завален на ~22° — разворачиваем и выравниваем
const MODEL_FIX = { x: 0, y: Math.PI, z: 0.37 };
const SCREEN_MATERIAL = /^material\.016$/i;   // задний дисплей модели (Screen_2 — это верхний индикатор)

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

// Телефон/планшет (узкий экран или сенсор) — класс ставится в <head> index.html.
// На них: без 3D, без плавного скролла Lenis (родной скролл iOS/Android плавнее и не лагает в Telegram).
const NO_3D = document.documentElement.classList.contains('no-3d');

// Оформление «Шторм»: живой фон (js/bg.js), тёмная тема, акцент — кислотный лайм
const LOOK = NO_3D ? null : { dark: true, accent: '#c6ff1a' };
const BASE_DARK = !!(LOOK && LOOK.dark);
let bg = null;
// bg.js грузим с той же меткой версии (?v=…), что и main.js, — чтобы кэш не подсунул старый файл
if (LOOK) {
  import(`./bg.js${new URL(import.meta.url).search}`)
    .then((m) => { bg = m.createBackground(LOOK); })
    .catch((err) => console.warn('Фон отключён:', err));
}
// тёмный ли сейчас фон (тёмные варианты тёмные целиком, у светлых тёмный блок работ)
const isDarkNow = () => BASE_DARK || document.body.classList.contains('is-dark');

/* =========================================================
   Скролл: Lenis на компьютере, родной — на телефонах
   ========================================================= */
// Минимальная замена Lenis с тем же интерфейсом (on / scrollTo / stop / start / raf / velocity)
function createNativeScroll() {
  const handlers = [];
  addEventListener('scroll', () => handlers.forEach((h) => h({ scroll: scrollY })), { passive: true });
  return {
    velocity: 0,
    on: (event, fn) => { if (event === 'scroll') handlers.push(fn); },
    scrollTo: (target) => {
      const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY;
      window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
    },
    stop() {}, start() {}, raf() {},
  };
}
const lenis = NO_3D ? createNativeScroll() : new Lenis({ lerp: 0.085, smoothWheel: true });
if (!NO_3D) {
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
}
gsap.ticker.lagSmoothing(0);
// на телефонах адресная строка при прокрутке меняет высоту окна — не пересчитываем из-за этого анимации
ScrollTrigger.config({ ignoreMobileResize: true });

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
if (NO_3D) {
  canvas.remove();
} else try {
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
const rim = new THREE.DirectionalLight(LOOK ? LOOK.accent : 0xff3a24, 2.5);
rim.position.set(-7, 2, -6);
scene.add(key, rim);

const rig = new THREE.Group();   // позиция и масштаб
const tilt = new THREE.Group();  // резерв (наклон отключён: камера — неподвижная навигация)
const spin = new THREE.Group();  // вращение от скролла
rig.add(tilt); tilt.add(spin);
// порядок YXZ: сначала разворот (Y), потом кивок вокруг собственной поперечной оси камеры —
// так наклон от прокрутки идёт строго по вертикали, без диагонального перекоса
spin.rotation.order = 'YXZ';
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
        buildScreen(wrap, obj);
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

/* =========================================================
   Экран камеры: меню разделов
   Поверх экрана модели кладём свою плоскость с canvas-текстурой.
   При прокрутке экран включается, активный раздел подсвечен, пункты кликабельны.
   ========================================================= */
const SCREEN_ITEMS = [
  { id: 'reel', label: 'Шоурил' },
  { id: 'about', label: 'Обо мне' },
  { id: 'works', label: 'Работы' },
  { id: 'services', label: 'Услуги' },
  { id: 'contact', label: 'Контакт' },
];
const screenUI = { mesh: null, canvas: null, ctx: null, tex: null, on: 0, active: -2, hover: -2, drawnActive: -3, drawnHover: -3 };

function buildScreen(wrap, obj) {
  let target = null;
  obj.traverse((o) => { if (o.isMesh && SCREEN_MATERIAL.test(o.material.name || '')) target = o; });
  if (!target) { console.warn('Экран на модели не найден'); return; }

  // Меню рисуется прямо на дисплее модели — по его собственной UV-развёртке (дисплей 3:2)
  const W = 720, H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  mat.color.setScalar(0); // выключен — просто чёрный дисплей
  target.material = mat;

  Object.assign(screenUI, { mesh: target, canvas, ctx: canvas.getContext('2d'), tex, W, H });
  drawScreen();
}

/* VHS-меню: зелёный люминофор, моноширинный капс, сканлайны, шум, полоса трекинга, сбои строк.
   Раскладка пунктов (MENU_TOP / MENU_ROW) общая для отрисовки и для кликов. */
const MENU_TOP = 110;
const MENU_ROW = 60;
const VHS_GREEN = '#86ff6e';
const vhsFont = (size, weight = 500) => `${weight} ${size}px "IBM Plex Mono", ui-monospace, monospace`;

function drawScreen(time = 0) {
  const { ctx, W, H, active, hover } = screenUI;
  if (!ctx) return;

  // фон с виньеткой
  const bg = ctx.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.62);
  bg.addColorStop(0, '#0a2210');
  bg.addColorStop(1, '#010502');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(134,255,110,.8)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = VHS_GREEN;
  ctx.strokeStyle = VHS_GREEN;

  // верхняя строка
  ctx.font = vhsFont(24);
  ctx.fillText('LEVN EDIT', 36, 34);
  const blink = Math.floor(time * 1.25) % 2 === 0;
  ctx.textAlign = 'right';
  ctx.fillText(blink ? 'PLAY ▶' : 'PLAY  ', W - 36, 34);
  ctx.textAlign = 'center';
  ctx.font = vhsFont(30);
  ctx.fillText('------ МЕНЮ ------', W / 2, 78);
  ctx.textAlign = 'left';

  // пункты
  ctx.font = vhsFont(46);
  SCREEN_ITEMS.forEach((it, i) => {
    const y = MENU_TOP + i * MENU_ROW;
    const label = it.label.toUpperCase();
    const tw = ctx.measureText(label).width;
    if (i === active) {
      ctx.fillStyle = VHS_GREEN;
      ctx.fillRect(68, y + 5, tw + 28, MENU_ROW - 10);
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#04140a';
      ctx.fillText(label, 82, y + MENU_ROW / 2 + 1);
      ctx.restore();
    } else {
      if (i === hover) {
        ctx.lineWidth = 2;
        ctx.strokeRect(68, y + 6, tw + 28, MENU_ROW - 12);
      }
      ctx.fillStyle = VHS_GREEN;
      ctx.fillText(label, 82, y + MENU_ROW / 2 + 1);
    }
  });

  // разделитель и нижняя строка
  const lineY = MENU_TOP + SCREEN_ITEMS.length * MENU_ROW + 8;
  ctx.fillRect(68, lineY, 420, 2);
  ctx.restore();

  // сбой: иногда сдвигаем полосу кадра по горизонтали
  if (Math.random() < 0.06) {
    const sy = Math.random() * H, sh = 6 + Math.random() * 22;
    ctx.drawImage(screenUI.canvas, 0, sy, W, sh, (Math.random() - 0.5) * 24, sy, W, sh);
  }
  // полоса трекинга, бегущая вниз
  const band = ((time * 70) % (H + 120)) - 60;
  ctx.fillStyle = 'rgba(134,255,110,.05)';
  ctx.fillRect(0, band, W, 34);
  for (let k = 0; k < 40; k++) {
    ctx.fillStyle = `rgba(190,255,180,${Math.random() * 0.18})`;
    ctx.fillRect(Math.random() * W, band + Math.random() * 34, 8 + Math.random() * 40, 1);
  }
  // шум
  for (let k = 0; k < 420; k++) {
    ctx.fillStyle = `rgba(170,255,160,${Math.random() * 0.09})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 1);
  }
  // сканлайны
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);

  screenUI.tex.needsUpdate = true;
}

let screenLastDraw = -1;
function updateScreen(dt, time) {
  if (!screenUI.mesh) return;
  // включается, как только посетитель начал прокручивать
  const want = scrollY > innerHeight * 0.15 ? 1 : 0;
  screenUI.on += (want - screenUI.on) * (1 - Math.exp(-dt * (want ? 3 : 6)));
  // мерцание при включении
  const flicker = want && screenUI.on < 0.7 ? 0.5 + Math.random() * 0.5 : 0.94 + Math.random() * 0.06;
  screenUI.mesh.material.color.setScalar(screenUI.on * flicker);

  // активный раздел — тот, что пересекает середину экрана
  const mid = scrollY + innerHeight * 0.5;
  screenUI.active = SCREEN_ITEMS.findIndex(({ id }) => {
    const el = document.getElementById(id);
    const top = el.getBoundingClientRect().top + scrollY;
    return mid >= top && mid < top + el.offsetHeight;
  });
  // экран живой (шум, трекинг) — перерисовываем ~30 раз в секунду, пока он включён
  if (screenUI.on > 0.01 && time - screenLastDraw > 1 / 30) {
    drawScreen(time);
    screenLastDraw = time;
  }
}

// клики и наведение по экрану
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function screenItemAt(clientX, clientY) {
  if (!screenUI.mesh || screenUI.on < 0.5) return -1;
  ndc.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, view);
  // луч проверяем только по дисплею (он лицевой стороной к зрителю — сзади не ловится), это дёшево
  const hit = raycaster.intersectObject(screenUI.mesh, false)[0];
  if (!hit || !hit.uv) return -1;
  const y = (1 - hit.uv.y) * screenUI.H;
  const i = Math.floor((y - MENU_TOP) / MENU_ROW);
  return i >= 0 && i < SCREEN_ITEMS.length ? i : -1;
}
// наведение проверяем не чаще раза за кадр
let hoverPending = null;
addEventListener('pointermove', (e) => {
  if (!finePointer) return;
  if (!hoverPending) requestAnimationFrame(() => {
    const i = screenItemAt(hoverPending.x, hoverPending.y);
    hoverPending = null;
    screenUI.hover = i;
    document.documentElement.style.cursor = i >= 0 ? 'pointer' : '';
  });
  hoverPending = { x: e.clientX, y: e.clientY };
});
addEventListener('click', (e) => {
  const i = screenItemAt(e.clientX, e.clientY);
  if (i < 0) return;
  e.preventDefault();
  e.stopPropagation();
  lenis.scrollTo(document.getElementById(SCREEN_ITEMS[i].id), { duration: 1.8 });
}, true);

/* Позы камеры. x, y — доля от половины экрана (-1..1), r* — радианы, s — масштаб.
   HERO — на первом экране между LEVN и edit (считается по .hero__gap).
   DOCK — навигационная панель справа: камера стоит на месте экраном-меню к посетителю.
   Переход HERO → DOCK — один раз, за первые ~3/4 экрана прокрутки; дальше камера неподвижна. */
const PI = Math.PI;
const HERO = { x: 0, y: 0, rx: 0.12, ry: -0.55, rz: 0.03, s: 1 };
const DOCK = { x: 0.58, y: -0.02, rx: 0.06, ry: PI - 0.28, rz: 0, s: 0.9 };
const DOCK_MOBILE = { x: 0.52, y: -0.68, rx: 0.06, ry: PI - 0.28, rz: 0, s: 0.6 };
const baseScale = () => Math.min(halfH, halfW * 1.25) * (isMobile ? 0.26 : 0.36);

// камера на первом экране — в промежутке между LEVN и edit, по его ширине
function fitHeroPose() {
  const gap = $('.hero__gap');
  if (!gap) return;
  const r = gap.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + scrollY + r.height / 2;
  const hero = HERO;
  hero.x = (cx / innerWidth) * 2 - 1;
  hero.y = 1 - (cy / innerHeight) * 2;
  const ppu = innerHeight / (2 * halfH); // пикселей на единицу сцены
  hero.s = (r.width * 0.9 / ppu) / MODEL_SIZE / baseScale();
}
// SERVICES — на слайде услуг камеры нет: она плавно уезжает за правый край и возвращается после
const SERVICES = { x: 1.75, y: -0.02, rx: 0.06, ry: PI - 0.28, rz: 0, s: 0.9 };
let svcTop = 0, svcEnd = 0;
function fitServicesPose() {
  const sec = $('#services');
  if (!sec) return;
  svcTop = sec.getBoundingClientRect().top + scrollY;
  svcEnd = svcTop + sec.offsetHeight - innerHeight;
}
const KEYS = ['x', 'y', 'rx', 'ry', 'rz', 's'];
let maxScroll = 1;

function computeLayout() {
  maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  fitHeroPose();
  fitServicesPose();
}

const smooth = (t) => t * t * (3 - 2 * t);
let svcCam = 0;
const target = {};
function sampleAt(y) {
  const dock = isMobile ? DOCK_MOBILE : DOCK;
  const t = smooth(THREE.MathUtils.clamp(y / (innerHeight * 0.75), 0, 1));
  KEYS.forEach((k) => (target[k] = HERO[k] + (dock[k] - HERO[k]) * t));
  // въезд на слайд услуг за полэкрана до закрепления и выезд за полэкрана после
  // камера уезжает заранее, пока слайд ещё подъезжает, и возвращается после ухода слайда
  const H = innerHeight;
  svcCam = isMobile ? 0 : smooth(THREE.MathUtils.clamp((y - (svcTop - 1.1 * H)) / (0.6 * H), 0, 1))
    * smooth(THREE.MathUtils.clamp((svcEnd + 0.5 * H - y) / (0.5 * H), 0, 1));
  if (svcCam > 0) KEYS.forEach((k) => (target[k] += (SERVICES[k] - target[k]) * svcCam));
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
  computeLayout();
}

const intro = { v: reduceMotion ? 1 : 0 };
const cur = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, s: 1 };
let firstFrame = true;
let darkMix = BASE_DARK ? 1 : 0;

// затухающая пружина: x тянется к цели, v — скорость; k — жёсткость, d — демпфирование
const wob = { rx: { x: 0, v: 0 }, rz: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
let lastScrollY = scrollY, scrollVel = 0;
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = (e.clientY / innerHeight) * 2 - 1;
});
function springStep(s, targetVal, dt, k = 55, d = 7) {
  const steps = Math.ceil(dt / 0.016); // устойчиво и при редких кадрах
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += ((targetVal - s.x) * k - s.v * d) * h;
    s.x += s.v * h;
  }
}

function renderFrame(time, dtMs) {
  if (!renderer) return;
  const dt = Math.min(dtMs / 1000, 0.1);
  const t = sampleAt(scrollY);
  const k = firstFrame ? 1 : 1 - Math.exp(-dt * 4.5);
  KEYS.forEach((key) => (cur[key] += (t[key] - cur[key]) * k));
  firstFrame = false;

  // интро при загрузке: камера опускается сверху на своё место
  const iv = intro.v;
  const drop = (1 - iv) * halfH * 1.8;

  // «живая» камера.
  // 1) Удар от прокрутки: скорость считаем сами по изменению scrollY (работает при любом способе
  //    прокрутки — колесо, тачпад, полоса прокрутки, клавиши). Камера кивает, кренится и проседает,
  //    а при остановке пружинит обратно с перехлёстом.
  const sy = scrollY;
  const rawVel = dt > 0 ? (sy - lastScrollY) / dt : 0; // пикселей в секунду
  lastScrollY = sy;
  scrollVel += (rawVel - scrollVel) * Math.min(1, dt * 12);
  const push = Math.tanh(scrollVel / 1400); // -1..1, мягко насыщается
  // при прокрутке вниз камера по инерции запрокидывается вверх (и наоборот)
  // (знак учитывает порядок поворотов YXZ и разворот камеры экраном к зрителю)
  springStep(wob.rx, push * 0.2, dt);    // кивок
  springStep(wob.rz, 0, dt);             // крен от прокрутки убран: наклон строго вертикальный
  springStep(wob.y, -push * 0.22, dt);   // проседание

  // 2) Плавание в покое: медленное покачивание и поворот, чтобы камера не была картинкой
  const idle = reduceMotion ? 0 : 1;
  const floatY = Math.sin(time * 1.1) * 0.09 * idle;
  const swayY = (Math.sin(time * 0.55) * 0.09 + Math.sin(time * 1.3) * 0.025) * idle;
  const swayX = Math.sin(time * 0.8 + 1) * 0.04 * idle;
  const swayZ = Math.sin(time * 0.9 + 2) * 0.01 * idle;

  // 3) Лёгкий поворот за курсором; над экраном-меню гасим, чтобы было удобно кликать
  const follow = screenUI.hover >= 0 ? 0 : 1;
  mouse.sx += (mouse.x * follow - mouse.sx) * Math.min(1, dt * 3);
  mouse.sy += (mouse.y * follow - mouse.sy) * Math.min(1, dt * 3);

  rig.position.set(cur.x * halfW, cur.y * halfH + drop + wob.y.x + floatY, 0);
  rig.scale.setScalar(baseScale() * cur.s);
  spin.rotation.set(
    cur.rx + wob.rx.x + swayX + mouse.sy * 0.12,
    cur.ry + swayY + mouse.sx * 0.2,
    cur.rz + wob.rz.x + swayZ,
  );

  // на тёмном фоне — сильнее контровой свет и отражения
  const wantDark = isDarkNow() ? 1 : 0;
  darkMix += (wantDark - darkMix) * (1 - Math.exp(-dt * 3));
  rim.intensity = 1.2 + darkMix * 4;
  key.intensity = 2.0 + darkMix * 0.8;
  setEnvIntensity(1 + darkMix * 0.3);

  updateScreen(dt, time);
  renderer.render(scene, view);

  if (bg) {
    pulse += ((pulseOn ? 1 : 0) - pulse) * (1 - Math.exp(-dt * 5));
    bg.update({
      time, dt,
      scroll: scrollY / innerHeight,
      vel: push,
      dark: darkMix,
      pulse,
      calm: smooth(THREE.MathUtils.clamp((scrollY / innerHeight - 0.35) / 0.6, 0, 1)),
      mouse: { x: mouse.sx, y: mouse.sy },
      focus: { x: rig.position.x / halfW, y: rig.position.y / halfH },
    });
  }
}
// вспышка акцента на фоне при наведении на работу
let pulse = 0, pulseOn = false;
$$('.works__list a').forEach((a) => {
  a.addEventListener('mouseenter', () => (pulseOn = true));
  a.addEventListener('mouseleave', () => (pulseOn = false));
});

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

// полоска прогресса — только при прокрутке, а не каждый кадр
const updateProgress = () => { progress.style.transform = `scaleX(${THREE.MathUtils.clamp(scrollY / maxScroll, 0, 1)})`; };
lenis.on('scroll', updateProgress);
// 3D рендерится каждый кадр только там, где он есть
if (!NO_3D) gsap.ticker.add((time, dt) => renderFrame(time, dt));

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

  if (NO_3D) {
    // на телефоне — простое появление (маска по скроллу перерисовывает кадр на каждом пикселе прокрутки)
    gsap.from('.reel__frame', { y: 40, opacity: 0, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.reel__frame', start: 'top 88%' } });
  } else {
    gsap.fromTo('.reel__frame',
      { clipPath: 'inset(42% 0% 42% 0% round 14px)' },
      { clipPath: 'inset(0% 0% 0% 0% round 14px)', ease: 'none',
        scrollTrigger: { trigger: '.reel__frame', start: 'top 92%', end: 'top 35%', scrub: true } });
  }

  [['.works__list li', '.works__list'], ['.about__facts > div', '.about__facts']].forEach(([items, trigger]) => {
    gsap.from(items, { y: 36, opacity: 0, stagger: 0.07, duration: 1, ease: 'expo.out', scrollTrigger: { trigger, start: 'top 82%' } });
  });

  gsap.from('.contact__mail, .contact__links li', {
    y: 30, opacity: 0, stagger: 0.06, duration: 1, ease: 'expo.out',
    scrollTrigger: { trigger: '.contact__mail', start: 'top 90%' },
  });
}

/* =========================================================
   Услуги: веер карточек. Слайд закреплён (CSS sticky), прокрутка поворачивает веер;
   у каждой карточки — пауза, чтобы она успела постоять в центре.
   ========================================================= */
// Колесо карточек: STEP градусов между соседними; d — сдвиг карточки от верхней (активной) позиции.
const WHEEL_STEP = 360 / 20; // 4 услуги + 16 декоративных карточек
function placeBlade(card, d, isService) {
  const ad = Math.abs(d), sg = Math.sign(d);
  card.style.setProperty('--a', (d * WHEEL_STEP).toFixed(3));
  // соседние почти ребром к зрителю, дальние чуть раскрываются — как веер в примере
  card.style.setProperty('--ry', (sg * Math.max(28, Math.min(ad, 1) * 62 - Math.max(ad - 1, 0) * 8)).toFixed(2));
  card.style.setProperty('--glow', isService ? Math.max(0, 1 - ad).toFixed(3) : '0');
  card.style.zIndex = String(100 - Math.round(ad * 4));
}
function setupServices() {
  const sec = $('#services');
  const stage = $('.services__stage', sec);
  const dim = $('.services__dim', sec);
  const cards = $$('.svc', sec);
  const lights = $$('.services__lights i', sec);
  const M = cards.length;                       // всего карточек в круге
  const N = cards.filter((c) => !c.classList.contains('is-deco')).length; // услуг
  const CARDS_PART = 0.8; // доля закреплённой прокрутки на карточки; остальное — уход слайда
  let last = -1, lastExit = -1, lastDim = -1;
  gsap.ticker.add(() => {
    const r = sec.getBoundingClientRect();
    const span = sec.offsetHeight - innerHeight;
    // затемнение: появляется, пока слайд подъезжает, и уходит вместе со слайдом
    const enter = smooth(THREE.MathUtils.clamp(1 - r.top / (innerHeight * 0.7), 0, 1));
    const t = THREE.MathUtils.clamp(-r.top / span, 0, 1);
    const e = smooth(THREE.MathUtils.clamp((t - CARDS_PART) / (1 - CARDS_PART), 0, 1));
    const dv = r.bottom < 0 ? 0 : enter * (1 - e);
    if (Math.abs(dv - lastDim) > 0.001) { lastDim = dv; dim.style.opacity = dv.toFixed(3); }
    if (r.bottom < -50 || r.top > innerHeight + 50) return;
    // колесо: запас в начале и в конце + «залипание» на каждой услуге
    const tc = Math.min(t / CARDS_PART, 1);
    const x = THREE.MathUtils.clamp(tc * (N - 1 + 0.7) - 0.35, 0, N - 1);
    const k = Math.floor(x);
    const p = Math.min(N - 1, k + smooth(x - k));
    if (Math.abs(p - last) > 0.0005) {
      last = p;
      cards.forEach((c, i) => {
        let d = (((i - p) % M) + M) % M;
        if (d > M / 2) d -= M;
        placeBlade(c, d, i < N);
      });
      lights.forEach((l, i) => (l.style.opacity = Math.max(0, 1 - Math.abs(i - p)).toFixed(3)));
    }
    if (Math.abs(e - lastExit) > 0.0005) {
      lastExit = e;
      stage.style.setProperty('--exit', e.toFixed(4));
    }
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
  gsap.from('.hero__bottom > *, .nav > *', { opacity: 0, y: 16, duration: 1, delay: 0.2, stagger: 0.05, ease: 'expo.out' });
  gsap.to(intro, { v: 1, duration: 2.4, ease: 'expo.out' });
}

/* =========================================================
   Старт
   ========================================================= */
resize();
// пересчёт только при смене ширины: на телефонах высота «прыгает» от адресной строки во время прокрутки
let lastW = innerWidth;
addEventListener('resize', () => {
  if (NO_3D && innerWidth === lastW) return;
  lastW = innerWidth;
  resize();
  ScrollTrigger.refresh();
});
ScrollTrigger.addEventListener('refresh', computeLayout);

setupScrollAnimations();
setupPreview();
setupReel();
setupServices();

// отсчёт идёт, пока грузятся шрифты и модель (модель ждём не дольше 10 секунд)
const modelReady = Promise.race([loadModel(), new Promise((r) => setTimeout(r, 10000))]);
Promise.all([runLoader(), document.fonts ? document.fonts.ready : Promise.resolve(), modelReady]).then(() => {
  ScrollTrigger.refresh();
  hideLoader();
});
