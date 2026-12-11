// 共用工具：渲染器、輸入、角色模型、方塊字貼圖、簡易物理
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
export { THREE };

export const GLYPH_FONT = '"LXGW WenKai TC","Noto Serif TC","Songti TC","PMingLiU","Noto Serif CJK TC",serif';

// 只下載用得到的字（Google Fonts 的 text= 子集），失敗就用系統字型
export async function loadFonts(chars) {
  const add = fam => new Promise(res => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${fam}:wght@700&display=block&text=${encodeURIComponent(chars)}`;
    l.onload = res; l.onerror = res;
    document.head.append(l);
  });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    await Promise.race([
      (async () => {
        await Promise.all([add('LXGW+WenKai+TC'), add('Noto+Serif+TC')]);
        await Promise.all([
          document.fonts.load('700 64px "LXGW WenKai TC"', chars),
          document.fonts.load('700 64px "Noto Serif TC"', chars),
        ]);
      })(),
      wait(3500),
    ]);
  } catch (e) { /* 用系統字型 */ }
}

// ---------- 材質 ----------
const grad = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1);
grad.minFilter = grad.magFilter = THREE.NearestFilter;
grad.needsUpdate = true;
export const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...o });

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1b1424, side: THREE.BackSide });
outlineMat.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * 0.011;');
};

// ---------- 方塊字 ----------
const texCache = new Map();
export function glyphTexture(ch, style = {}) {
  const { bg = '#f6eedc', ink = '#2b1d14', border = '#2b1d14', glow = null } = style;
  const key = [ch, bg, ink, border, glow].join('|');
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 256, 256); }
  if (border) { g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(14, 14, 228, 228); }
  g.fillStyle = ink;
  g.font = `700 176px ${GLYPH_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (glow) { g.shadowColor = glow; g.shadowBlur = 26; g.fillText(ch, 128, 138); }
  g.fillText(ch, 128, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

export function glyphCube(ch, size = 1, style = {}, glowColor = null) {
  const tex = glyphTexture(ch, style);
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
  if (glowColor) { m.emissive = new THREE.Color(glowColor); m.emissiveMap = tex; m.emissiveIntensity = 0.55; }
  return new THREE.Mesh(new THREE.BoxGeometry(size, size, size), m);
}

export function glyphSprite(ch, color = '#fff6d8', glow = '#ffb84a', size = 0.9) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glyphTexture(ch, { bg: null, border: null, ink: color, glow }), transparent: true, depthWrite: false,
  }));
  s.scale.set(size, size, 1);
  return s;
}

// ---------- 角色 ----------
function rig(colors) {
  const g = new THREE.Group();
  const parts = [];
  const add = (parent, geo, color, pos, outline = true) => {
    const m = new THREE.Mesh(geo, toon(color));
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    parent.add(m);
    if (outline) m.add(new THREE.Mesh(geo, outlineMat));
    parts.push(m);
    return m;
  };
  const pivot = (x, y, z, parent = g) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  return { g, parts, add, pivot, C: colors };
}

function addFace(head, add, eyeColor, r = 0.2) {
  for (const s of [-1, 1]) {
    const e = add(head, new THREE.SphereGeometry(0.034, 12, 10), eyeColor, [s * 0.072, -0.03, r - 0.017], false);
    e.scale.set(0.85, 1.35, 0.45);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(s * 0.072 + 0.012, -0.012, r);
    head.add(hl);
    const bl = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.45 }));
    bl.position.set(s * 0.108, -0.088, r - 0.04);
    bl.rotation.y = s * 0.55;
    head.add(bl);
  }
}

export function makeGirl(o = {}) {
  const C = Object.assign({ skin: 0xffe3d3, hair: 0x2f2545, top: 0xffffff, skirt: 0x34507a, accent: 0xe0485a, leg: 0x2a2838, eye: 0x6a3f8a }, o);
  const { g, add, pivot } = rig(C);
  const legGeo = new THREE.CylinderGeometry(0.055, 0.048, 0.72, 8).translate(0, -0.36, 0);
  const shoeGeo = new THREE.BoxGeometry(0.1, 0.07, 0.17);
  const hipL = pivot(-0.085, 0.78, 0), hipR = pivot(0.085, 0.78, 0);
  for (const h of [hipL, hipR]) { add(h, legGeo, C.leg); add(h, shoeGeo, 0x3b2a2a, [0, -0.73, 0.03]); }
  add(g, new THREE.CylinderGeometry(0.16, 0.34, 0.36, 16), C.skirt, [0, 0.8, 0]);
  add(g, new THREE.CylinderGeometry(0.125, 0.155, 0.42, 12), C.top, [0, 1.17, 0]);
  add(g, new THREE.BoxGeometry(0.13, 0.06, 0.04), C.accent, [0, 1.31, 0.125], false);
  add(g, new THREE.ConeGeometry(0.03, 0.13, 6), C.accent, [0, 1.23, 0.14], false);
  const armGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.5, 8).translate(0, -0.25, 0);
  const armL = pivot(-0.19, 1.35, 0), armR = pivot(0.19, 1.35, 0);
  for (const a of [armL, armR]) { add(a, armGeo, C.top); add(a, new THREE.SphereGeometry(0.045, 8, 6), C.skin, [0, -0.52, 0]); }
  armL.rotation.z = -0.12; armR.rotation.z = 0.12;
  add(g, new THREE.CylinderGeometry(0.045, 0.05, 0.09, 8), C.skin, [0, 1.42, 0], false);
  const head = pivot(0, 1.6, 0);
  add(head, new THREE.SphereGeometry(0.2, 20, 16), C.skin);
  add(head, new THREE.SphereGeometry(0.218, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.47), C.hair, [0, 0.012, -0.006]);
  const back = add(head, new THREE.CapsuleGeometry(0.17, 0.46, 6, 12), C.hair, [0, -0.28, -0.1]);
  back.scale.set(1.12, 1, 0.6);
  for (const s of [-1, 1]) {
    const l = add(head, new THREE.CapsuleGeometry(0.045, 0.28, 4, 8), C.hair, [s * 0.178, -0.13, 0.04]);
    l.rotation.z = s * 0.08;
  }
  for (let i = -2; i <= 2; i++) {
    const b = add(head, new THREE.ConeGeometry(0.052, 0.15, 6), C.hair, [i * 0.068, 0.075, 0.168 - Math.abs(i) * 0.022], false);
    b.rotation.x = Math.PI + 0.38;
    b.rotation.z = -i * 0.16;
  }
  const rib = add(head, new THREE.BoxGeometry(0.12, 0.06, 0.04), C.accent, [0.15, 0.13, -0.06]);
  rib.rotation.z = 0.5;
  addFace(head, add, C.eye);
  return { group: g, hipL, hipR, armL, armR, head };
}

export function makeTraveler(o = {}) {
  const C = Object.assign({ cloak: 0x2f6f73, inner: 0xe9dcc3, skin: 0xffe3d3, hair: 0x4a3326, leg: 0x3a3a46, eye: 0x2a2a2a, scarf: 0xf2b134 }, o);
  const { g, add, pivot } = rig(C);
  const legGeo = new THREE.CylinderGeometry(0.06, 0.055, 0.72, 8).translate(0, -0.36, 0);
  const hipL = pivot(-0.09, 0.76, 0), hipR = pivot(0.09, 0.76, 0);
  for (const h of [hipL, hipR]) { add(h, legGeo, C.leg); add(h, new THREE.BoxGeometry(0.11, 0.08, 0.18), 0x3b2a22, [0, -0.72, 0.03]); }
  add(g, new THREE.ConeGeometry(0.4, 1.0, 16, 1, true), C.cloak, [0, 1.0, 0]);
  add(g, new THREE.CylinderGeometry(0.13, 0.17, 0.4, 12), C.inner, [0, 1.12, 0]);
  add(g, new THREE.TorusGeometry(0.12, 0.05, 8, 16), C.scarf, [0, 1.36, 0]).rotation.x = Math.PI / 2;
  const armGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.5, 8).translate(0, -0.25, 0);
  const armL = pivot(-0.21, 1.33, 0), armR = pivot(0.21, 1.33, 0);
  for (const a of [armL, armR]) { add(a, armGeo, C.cloak); add(a, new THREE.SphereGeometry(0.048, 8, 6), C.skin, [0, -0.52, 0]); }
  armL.rotation.z = -0.15; armR.rotation.z = 0.15;
  const head = pivot(0, 1.58, 0);
  add(head, new THREE.SphereGeometry(0.19, 18, 14), C.skin);
  add(head, new THREE.SphereGeometry(0.205, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), C.hair, [0, 0.015, -0.01]);
  const hood = add(head, new THREE.SphereGeometry(0.25, 16, 12, Math.PI * 0.15, Math.PI * 1.7), C.cloak, [0, -0.02, -0.04]);
  hood.rotation.y = Math.PI;
  addFace(head, add, C.eye, 0.19);
  return { group: g, hipL, hipR, armL, armR, head };
}

export function animateWalk(m, phase, amt) {
  const s = Math.sin(phase) * amt;
  m.hipL.rotation.x = s * 0.65;
  m.hipR.rotation.x = -s * 0.65;
  m.armL.rotation.x = -s * 0.5;
  m.armR.rotation.x = s * 0.5;
}

// ---------- 渲染器 ----------
export function setupRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);
  const cam = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
  const size = { w: 1, h: 1 };
  const resize = () => {
    size.w = container.clientWidth || 1;
    size.h = container.clientHeight || 1;
    renderer.setSize(size.w, size.h);
    cam.aspect = size.w / size.h;
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  return { renderer, cam, size, dispose: () => { ro.disconnect(); renderer.dispose(); renderer.forceContextLoss(); } };
}

// ---------- 輸入（鍵盤、滑鼠拖曳、觸控搖桿） ----------
export class Input {
  constructor(el, root) {
    this.down = new Set(); this.hit = new Set();
    this.yaw = 0; this.pitch = 0.38; this.dist = 7;
    this.joy = { x: 0, y: 0 };
    this.ptrs = new Map();
    this.joyEl = document.createElement('div');
    this.joyEl.className = 'joy';
    this.joyEl.innerHTML = '<i></i>';
    root.append(this.joyEl);
    const L = this.listeners = [];
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); L.push([t, ev, fn, opt]); };
    const block = ['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
    on(window, 'keydown', e => {
      if (block.includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code); this.hit.add(e.code);
    });
    on(window, 'keyup', e => this.down.delete(e.code));
    on(window, 'blur', () => this.down.clear());
    on(el, 'pointerdown', e => {
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      const joy = e.pointerType === 'touch' && e.clientX < innerWidth * 0.45;
      this.ptrs.set(e.pointerId, { joy, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
      if (joy) {
        const r = root.getBoundingClientRect();
        this.joyEl.style.left = (e.clientX - r.left) + 'px';
        this.joyEl.style.top = (e.clientY - r.top) + 'px';
        this.joyEl.classList.add('on');
      }
    });
    on(el, 'pointermove', e => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (p.joy) {
        let jx = (p.x - p.x0) / 50, jy = (p.y - p.y0) / 50;
        const l = Math.hypot(jx, jy);
        if (l > 1) { jx /= l; jy /= l; }
        this.joy.x = jx; this.joy.y = jy;
        this.joyEl.firstChild.style.transform = `translate(${jx * 32}px,${jy * 32}px)`;
      } else {
        this.yaw -= dx * 0.0065;
        this.pitch = Math.min(1.25, Math.max(-0.15, this.pitch + dy * 0.005));
      }
    });
    const up = e => {
      const p = this.ptrs.get(e.pointerId);
      if (p && p.joy) { this.joy.x = this.joy.y = 0; this.joyEl.classList.remove('on'); this.joyEl.firstChild.style.transform = ''; }
      this.ptrs.delete(e.pointerId);
    };
    on(el, 'pointerup', up);
    on(el, 'pointercancel', up);
    on(el, 'wheel', e => { e.preventDefault(); this.dist = Math.min(16, Math.max(3, this.dist + e.deltaY * 0.006)); }, { passive: false });
    for (const b of root.querySelectorAll('[data-key]')) {
      on(b, 'pointerdown', e => { e.preventDefault(); this.down.add(b.dataset.key); this.hit.add(b.dataset.key); });
      const rel = () => this.down.delete(b.dataset.key);
      on(b, 'pointerup', rel);
      on(b, 'pointerleave', rel);
    }
  }
  axis() {
    let x = this.joy.x, z = this.joy.y;
    const d = this.down;
    if (d.has('KeyW') || d.has('ArrowUp')) z -= 1;
    if (d.has('KeyS') || d.has('ArrowDown')) z += 1;
    if (d.has('KeyA') || d.has('ArrowLeft')) x -= 1;
    if (d.has('KeyD') || d.has('ArrowRight')) x += 1;
    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    return { x, z };
  }
  pressed(...codes) { return codes.some(c => this.hit.has(c)); }
  endFrame() { this.hit.clear(); }
  // 依鏡頭方向換算移動向量
  wish(speed) {
    const a = this.axis();
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    return { x: (rx * a.x - fx * a.z) * speed, z: (rz * a.x - fz * a.z) * speed, amt: Math.hypot(a.x, a.z) };
  }
  dispose() { for (const [t, ev, fn, opt] of this.listeners) t.removeEventListener(ev, fn, opt); this.joyEl.remove(); }
}

// ---------- 簡易物理（AABB） ----------
export const box = (x0, y0, z0, x1, y1, z1, extra = {}) => ({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1), ...extra });

const STEP = 0.36;
function overlaps(b, c) {
  return b.p.x + b.r > c.min.x && b.p.x - b.r < c.max.x &&
    b.p.z + b.r > c.min.z && b.p.z - b.r < c.max.z &&
    b.p.y + b.h > c.min.y && b.p.y < c.max.y;
}
function resolveH(b, cols, axis, vel) {
  for (const c of cols) {
    if (c.off || !overlaps(b, c)) continue;
    if (c.max.y - b.p.y <= STEP && b.wasGround) { b.p.y = c.max.y; continue; }
    if (vel > 0) b.p[axis] = c.min[axis] - b.r - 1e-4;
    else if (vel < 0) b.p[axis] = c.max[axis] + b.r + 1e-4;
    else {
      const a = b.p[axis] - c.min[axis], d = c.max[axis] - b.p[axis];
      b.p[axis] = a < d ? c.min[axis] - b.r - 1e-4 : c.max[axis] + b.r + 1e-4;
    }
  }
}
export function moveBody(b, dt, cols, floorAt, gravity = 20) {
  b.wasGround = b.onGround;
  b.v.y = Math.max(-30, b.v.y - gravity * dt);
  b.p.x += b.v.x * dt; resolveH(b, cols, 'x', b.v.x);
  b.p.z += b.v.z * dt; resolveH(b, cols, 'z', b.v.z);
  const prevY = b.p.y;
  b.p.y += b.v.y * dt;
  b.onGround = false;
  for (const c of cols) {
    if (c.off || !overlaps(b, c)) continue;
    if (b.v.y <= 0) { b.p.y = c.max.y; b.v.y = 0; b.onGround = true; }
    else { b.p.y = c.min.y - b.h; b.v.y = 0; }
  }
  const f = floorAt(b.p.x, b.p.z);
  if (b.p.y <= f + 1e-4 && prevY >= f - 0.05) { b.p.y = f; if (b.v.y < 0) b.v.y = 0; b.onGround = true; }
}
// 從上往下找落點高度（放東西用）
export function dropHeight(x, z, r, cols, floorAt, fromY = 50) {
  let h = floorAt(x, z);
  for (const c of cols) {
    if (c.off || c.noDrop) continue;
    if (x + r > c.min.x && x - r < c.max.x && z + r > c.min.z && z - r < c.max.z && c.max.y <= fromY) h = Math.max(h, c.max.y);
  }
  return h;
}

// ---------- 第三人稱鏡頭（會避開大型牆面） ----------
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _dir = new THREE.Vector3(), _q = new THREE.Vector3();
function blocked(p, cols, m) {
  for (const c of cols) {
    if (c.off) continue;
    const sx = c.max.x - c.min.x, sy = c.max.y - c.min.y, sz = c.max.z - c.min.z;
    if (sx * sy * sz < 2) continue;
    if (p.x > c.min.x - m && p.x < c.max.x + m && p.y > c.min.y - m && p.y < c.max.y + m && p.z > c.min.z - m && p.z < c.max.z + m) return true;
  }
  return false;
}
export function followCamera(cam, input, target, dt, lift = 1.3, cols = null) {
  const cp = Math.cos(input.pitch);
  _t.set(target.x, target.y + lift, target.z);
  _dir.set(Math.sin(input.yaw) * cp, Math.sin(input.pitch), Math.cos(input.yaw) * cp);
  let dist = input.dist;
  if (cols) {
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      const d = dist * i / steps;
      _q.copy(_dir).multiplyScalar(d).add(_t);
      if (blocked(_q, cols, 0.3)) { dist = Math.max(0.6, d - dist / steps); break; }
    }
  }
  _d.copy(_dir).multiplyScalar(dist).add(_t);
  const k = dist < input.dist - 0.01 ? 30 : 10;
  cam.position.lerp(_d, 1 - Math.exp(-k * dt));
  cam.lookAt(_t);
}

// ---------- 對話泡泡 ----------
const _v = new THREE.Vector3();
export class Bubble {
  constructor(root, cls = '') {
    this.el = document.createElement('div');
    this.el.className = 'bubble ' + cls;
    root.append(this.el);
    this.t = 0;
  }
  say(text, dur = 3.2) { this.el.textContent = text; this.t = dur; this.el.classList.add('on'); }
  update(dt, pos, cam, size) {
    if (this.t > 0) { this.t -= dt; if (this.t <= 0) this.el.classList.remove('on'); }
    _v.copy(pos).project(cam);
    const vis = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2;
    this.el.style.visibility = vis ? '' : 'hidden';
    this.el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * size.w}px,${(-_v.y * 0.5 + 0.5) * size.h}px) translate(-50%,-100%)`;
  }
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export function store(key, val) {
  try {
    if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) { return null; }
  return val;
}
