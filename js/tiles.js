/* =========================================================
   Услуги: объёмные 3D-плитки (как в референсе) — тёмный «металл с блёстками»,
   иконка и название выдавлены внутрь. Плитки висят группой и сами слегка покачиваются.
   Гравировка светится белым; при наведении плитка выравнивается к зрителю,
   гравировка и контур загораются лаймом. Рисуются только пока раздел на экране.
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TEX = 512;       // разрешение лицевой текстуры плитки
const SIZE = 1.6;      // сторона плитки (единицы сцены)
const DEPTH = 0.32;    // толщина
const WHITE = new THREE.Color(0xffffff); // гравировка светится белым всегда…
const LIME = new THREE.Color(0xc6ff1a);  // …и лаймом при наведении (вместе с контуром плитки)
// раскладка группой: x, y, наклоны (rx, ry, rz) — как россыпь в референсе
const LAYOUT = [
  { x: -1.12, y: 1.02, rx: 0.30, ry: 0.34, rz: 0.10 },
  { x: 1.18, y: 0.88, rx: 0.22, ry: -0.38, rz: -0.12 },
  { x: -1.22, y: -1.02, rx: -0.28, ry: 0.30, rz: -0.08 },
  { x: 1.08, y: -1.12, rx: -0.24, ry: -0.34, rz: 0.14 },
];

// иконки рисуются тонкой «гравировкой» на canvas (белое — поверхность, чёрное — углубление)
const ICONS = {
  'Монтаж'(c) {
    const r = (x, y, w, h) => { c.beginPath(); c.roundRect(x, y, w, h, 10); c.fill(); };
    r(118, 108, 110, 40); r(244, 108, 150, 40);
    r(118, 164, 170, 40); r(304, 164, 90, 40);
    r(118, 220, 80, 40); r(214, 220, 180, 40);
    c.fillRect(196, 88, 10, 192);
  },
  'Моушн-дизайн'(c) {
    c.lineWidth = 16; c.lineCap = 'round';
    c.beginPath(); c.moveTo(120, 262); c.bezierCurveTo(200, 262, 190, 96, 262, 96); c.bezierCurveTo(330, 96, 330, 210, 392, 210); c.stroke();
    [[120, 262, 16], [392, 210, 16], [262, 96, 24]].forEach(([x, y, rr]) => { c.beginPath(); c.arc(x, y, rr, 0, 7); c.fill(); });
  },
  'Цветокоррекция'(c) {
    c.lineWidth = 14;
    [[256, 140], [214, 214], [298, 214]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 62, 0, 7); c.stroke(); });
  },
  'Звук'(c) {
    c.lineWidth = 18; c.lineCap = 'round';
    [44, 84, 140, 100, 160, 92, 52].forEach((h, i) => {
      const x = 148 + i * 36;
      c.beginPath(); c.moveTo(x, 184 - h / 2); c.lineTo(x, 184 + h / 2); c.stroke();
    });
  },
};

function faceCanvas(label, kind) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const c = cv.getContext('2d');
  // kind: 'bump' — карта рельефа (белое высоко, чёрное — гравировка); 'rough' — шероховатость;
  // 'color' — цвет с блёстками; 'glow' — маска свечения (светится только гравировка)
  const base = { bump: '#fff', rough: '#a0a0a0', color: '#38383c', glow: '#000' }[kind];
  const ink = { bump: '#000', rough: '#404040', color: '#08080a', glow: '#fff' }[kind];
  c.fillStyle = base;
  c.fillRect(0, 0, TEX, TEX);
  if (kind === 'color') {
    // блёстки: мелкие светлые точки разной яркости
    for (let i = 0; i < 4200; i++) {
      c.fillStyle = `rgba(255,255,255,${Math.random() ** 3 * 0.7})`;
      c.fillRect(Math.random() * TEX, Math.random() * TEX, 1.6, 1.6);
    }
  }
  c.fillStyle = ink; c.strokeStyle = ink;
  ICONS[label](c);
  let fs = 62;
  c.font = `700 ${fs}px Montserrat, sans-serif`;
  while (c.measureText(label).width > TEX - 70 && fs > 30) { fs -= 2; c.font = `700 ${fs}px Montserrat, sans-serif`; }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, TEX / 2, 372);
  return cv;
}

function roundedSquare(s, r) {
  const h = s / 2, sh = new THREE.Shape();
  sh.moveTo(-h + r, -h);
  sh.lineTo(h - r, -h); sh.quadraticCurveTo(h, -h, h, -h + r);
  sh.lineTo(h, h - r); sh.quadraticCurveTo(h, h, h - r, h);
  sh.lineTo(-h + r, h); sh.quadraticCurveTo(-h, h, -h, h - r);
  sh.lineTo(-h, -h + r); sh.quadraticCurveTo(-h, -h, -h + r, -h);
  return sh;
}

export async function createTiles(host, items) {
  if (document.fonts) await document.fonts.load('700 60px Montserrat').catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.className = 'svc3d__gl';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const view = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  view.position.set(0, 0, 10);
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(-4, 5, 6);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4);
  rim.position.set(5, -2, -3);
  scene.add(key, rim);

  // скругление и фаска по краю — как у плиток в референсе
  const geo = new THREE.ExtrudeGeometry(roundedSquare(SIZE, 0.34), {
    depth: DEPTH, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 5, curveSegments: 14,
  });
  geo.translate(0, 0, -DEPTH / 2);

  const group = new THREE.Group();
  scene.add(group);
  const tiles = items.map((label, i) => {
    const tex = (kind) => {
      const t = new THREE.CanvasTexture(faceCanvas(label, kind));
      // UV лицевой стороны = координаты формы (-SIZE/2..SIZE/2) → растягиваем текстуру на плитку
      t.repeat.set(1 / SIZE, 1 / SIZE);
      t.offset.set(0.5, 0.5);
      t.anisotropy = 4;
      if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const face = new THREE.MeshStandardMaterial({
      map: tex('color'), bumpMap: tex('bump'), bumpScale: 4, roughnessMap: tex('rough'),
      color: 0xffffff, metalness: 0.4, roughness: 1, envMapIntensity: 1.0,
      emissive: 0xffffff, emissiveMap: tex('glow'), emissiveIntensity: 0.3,
    });
    // бока и фаска — свой материал у каждой плитки: при наведении это светящийся контур
    const side = new THREE.MeshStandardMaterial({
      color: 0x18181a, metalness: 0.85, roughness: 0.32, envMapIntensity: 0.9, emissive: LIME, emissiveIntensity: 0,
    });
    const mesh = new THREE.Mesh(geo, [face, side]);
    const L = LAYOUT[i % LAYOUT.length];
    const pivot = new THREE.Group();
    pivot.position.set(L.x, L.y, 0);
    pivot.add(mesh);
    group.add(pivot);
    return { mesh, face, side, pivot, L, phase: i * 1.7, h: 0 };
  });

  // наведение: луч от курсора по неподвижным невидимым «мишеням» (по одной на плитку).
  // По самой плитке целиться нельзя: она поворачивается при наведении, край уходит из-под
  // курсора — и подсветка мигала или не включалась.
  const hitGeo = new THREE.PlaneGeometry(SIZE + 0.2, SIZE + 0.2);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  tiles.forEach((t) => { t.hit = new THREE.Mesh(hitGeo, hitMat); t.pivot.add(t.hit); });
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hover = -1, pointer = null;
  function pick() {
    let idx = -1;
    if (pointer) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((pointer.x - r.left) / r.width) * 2 - 1, -((pointer.y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, view);
      const hit = ray.intersectObjects(tiles.map((t) => t.hit), false)[0];
      idx = hit ? tiles.findIndex((t) => t.hit === hit.object) : -1;
    }
    if (idx !== hover) { hover = idx; canvas.style.cursor = hover >= 0 ? 'pointer' : ''; }
  }
  const kick = () => { if (visible && !raf) raf = requestAnimationFrame(frame); };
  canvas.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; pick(); kick(); });
  canvas.addEventListener('pointerleave', () => { pointer = null; pick(); kick(); });
  // при прокрутке колесом курсор стоит, а плитки едут под ним — перепроверяем
  addEventListener('scroll', () => { if (pointer && visible) pick(); }, { passive: true });

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    view.aspect = w / h;
    // вписываем группу (~4.4 × 4.4 единицы) в холст
    const halfH = 2.55, halfW = 2.55;
    const fit = Math.max(halfH, halfW / view.aspect);
    view.position.z = fit / Math.tan(THREE.MathUtils.degToRad(view.fov / 2));
    view.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = false, raf = 0;
  const clock = new THREE.Clock();
  let last = 0;
  function frame() {
    raf = 0;
    if (!visible) return;
    const t = reduce ? 0 : clock.getElapsedTime();
    // каждая плитка медленно и чуть-чуть покачивается вокруг своего наклона
    if (pointer) pick();
    const now = clock.getElapsedTime(), dt = Math.min(now - last, 0.1); last = now;
    const ease = 1 - Math.exp(-dt * 9), easeD = 1 - Math.exp(-dt * 6);
    const gz = Math.sin(t * 0.12) * 0.06;
    group.rotation.z = gz;
    tiles.forEach((tile, i) => {
      const { mesh, face, side, L, phase } = tile;
      // h: 0 — обычное покачивание, 1 — плитка ровно смотрит на зрителя и светится
      tile.h += ((i === hover ? 1 : 0) - tile.h) * (reduce ? 1 : ease);
      const h = tile.h, k = 1 - h;
      const dim = hover >= 0 && i !== hover ? 1 : 0;
      mesh.rotation.set(
        (L.rx + Math.sin(t * 0.55 + phase) * 0.12) * k,
        (L.ry + Math.sin(t * 0.42 + phase * 1.3) * 0.2) * k,
        (L.rz + Math.sin(t * 0.33 + phase) * 0.05) * k - gz * h,
      );
      mesh.position.z = Math.sin(t * 0.6 + phase) * 0.12 * k + h * 0.35;
      face.emissive.copy(WHITE).lerp(LIME, h);
      face.emissiveIntensity = 0.3 + h * 0.85; // белое — тусклое, лайм — как раньше
      side.emissiveIntensity = h * 0.55;
      tile.d = (tile.d || 0) + (dim - (tile.d || 0)) * (reduce ? 1 : easeD);
      face.color.setScalar(1 - tile.d * 0.35);
    });
    renderer.render(scene, view);
    // при reduced-motion перерисовываем только пока идёт переход наведения
    const settling = tiles.some((x) => Math.abs(x.h - (tiles.indexOf(x) === hover ? 1 : 0)) > 0.01);
    if (!reduce || settling) raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(frame);
  }, { rootMargin: '100px 0px' }).observe(host);

  host.classList.add('has-3d');
  return { renderer };
}
