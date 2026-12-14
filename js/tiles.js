/* =========================================================
   Услуги: объёмные 3D-плитки (как в референсе) — тёмный «металл с блёстками»,
   иконка и название выдавлены внутрь. Плитки висят группой и сами слегка покачиваются.
   При наведении плитка выравнивается к зрителю, гравировка загорается лаймом,
   рядом появляется рамка с описанием. Рисуются только пока раздел на экране.
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TEX = 512;       // разрешение лицевой текстуры плитки
const SIZE = 1.6;      // сторона плитки (единицы сцены)
const DEPTH = 0.32;    // толщина
const GLOW = 0xc6ff1a; // цвет подсветки гравировки (акцент)
// раскладка группой: x, y, наклоны (rx, ry, rz) — как россыпь в референсе
const LAYOUT = [
  // между колонками — проход, где появляется рамка с описанием
  { x: -1.82, y: 1.02, rx: 0.30, ry: 0.34, rz: 0.10 },
  { x: 1.88, y: 0.88, rx: 0.22, ry: -0.38, rz: -0.12 },
  { x: -1.92, y: -1.02, rx: -0.28, ry: 0.30, rz: -0.08 },
  { x: 1.78, y: -1.12, rx: -0.24, ry: -0.34, rz: 0.14 },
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
  const side = new THREE.MeshStandardMaterial({ color: 0x18181a, metalness: 0.85, roughness: 0.32, envMapIntensity: 0.9 });

  const group = new THREE.Group();
  scene.add(group);
  const tiles = items.map(({ label, desc }, i) => {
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
      emissive: GLOW, emissiveMap: tex('glow'), emissiveIntensity: 0,
    });
    const mesh = new THREE.Mesh(geo, [face, side]);
    const L = LAYOUT[i % LAYOUT.length];
    const pivot = new THREE.Group();
    pivot.position.set(L.x, L.y, 0);
    pivot.add(mesh);
    group.add(pivot);
    return { mesh, face, pivot, L, label, desc, phase: i * 1.7, h: 0 };
  });

  // рамка с описанием (HTML поверх холста)
  const tip = document.createElement('div');
  tip.className = 'svc3d__tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.innerHTML = '<b></b><p></p>';
  host.appendChild(tip);

  // наведение: луч от курсора только по плиткам
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hover = -1;
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, view);
    const hit = ray.intersectObjects(tiles.map((t) => t.mesh), false)[0];
    const idx = hit ? tiles.findIndex((t) => t.mesh === hit.object) : -1;
    if (idx !== hover) { hover = idx; showTip(); }
  }
  canvas.addEventListener('pointermove', pick);
  canvas.addEventListener('pointerleave', () => { hover = -1; showTip(); });
  const kick = () => { if (visible && !raf) raf = requestAnimationFrame(frame); };
  canvas.addEventListener('pointermove', kick);
  canvas.addEventListener('pointerleave', kick);

  const v = new THREE.Vector3();
  function showTip() {
    canvas.style.cursor = hover >= 0 ? 'pointer' : '';
    if (hover < 0) { tip.classList.remove('is-on'); return; }
    const t = tiles[hover];
    tip.querySelector('b').textContent = t.label;
    tip.querySelector('p').textContent = t.desc;
    // центр и полуширина плитки на экране (в пикселях холста)
    const w = host.clientWidth, h = host.clientHeight;
    t.pivot.getWorldPosition(v); const cx = v.x, cy = v.y;
    v.project(view);
    const px = (v.x + 1) / 2 * w, py = (1 - v.y) / 2 * h;
    v.set(cx + SIZE / 2 + 0.08, cy, 0).project(view);
    const half = (v.x + 1) / 2 * w - px;
    // рамка — в проходе между колонками, со стороны центра
    const left = px > w / 2;
    const room = Math.abs(w / 2 - px) * 2 - half * 2;
    const gap = 14, tw = Math.round(Math.min(240, Math.max(180, room - gap * 2)));
    tip.style.width = `${tw}px`;
    const x = left ? px - half - gap - tw : px + half + gap;
    tip.style.left = `${Math.round(x)}px`;
    tip.style.top = `${Math.round(Math.min(Math.max(py, 80), h - 80))}px`;
    tip.style.setProperty('--tx', left ? '-8px' : '8px');
    tip.classList.add('is-on');
  }

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    view.aspect = w / h;
    // вписываем группу (~6 × 4.4 единицы) в холст
    const halfH = 2.55, halfW = 3.0;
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
    const now = clock.getElapsedTime(), dt = Math.min(now - last, 0.1); last = now;
    const ease = 1 - Math.exp(-dt * 9), easeD = 1 - Math.exp(-dt * 6);
    const gz = Math.sin(t * 0.12) * 0.06;
    group.rotation.z = gz;
    tiles.forEach((tile, i) => {
      const { mesh, face, L, phase } = tile;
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
      face.emissiveIntensity = h * 2.2;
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
