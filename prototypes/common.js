// 共用工具：渲染器（光暈後製、陰影、自動降畫質）、輸入、動漫角色模型、方塊字、簡易物理
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE, RoundedBoxGeometry, mergeGeometries };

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

// ---------- 顏色小工具 ----------
export const css = c => '#' + new THREE.Color(c).getHexString();
export const mix = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();

// ---------- 材質 ----------
function gradTex(vals) {
  const d = new Uint8Array(vals.length * 4);
  vals.forEach((v, i) => d.set([v, v, v, 255], i * 4));
  const t = new THREE.DataTexture(d, vals.length, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
const grad = gradTex([120, 190, 255]);
const gradSoft = gradTex([175, 222, 255]);
export const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...o });
export const toonSoft = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: gradSoft, ...o });

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x24151f, side: THREE.BackSide });
outlineMat.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * 0.0075;');
};

// ---------- 方塊字 ----------
const texCache = new Map();
export function glyphTexture(ch, style = {}) {
  const { bg = '#f6eedc', ink = '#2b1d14', border = '#2b1d14', glow = null, w = 1 } = style;
  const key = [ch, bg, ink, border, glow, w].join('|');
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 256 * w; c.height = 256;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, 256); }
  if (border) { g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(14, 14, c.width - 28, 228); }
  g.fillStyle = ink;
  g.font = `700 ${w > 1 ? 150 : 176}px ${GLYPH_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (glow) { g.shadowColor = glow; g.shadowBlur = 26; g.fillText(ch, c.width / 2, 138); }
  g.fillText(ch, c.width / 2, 138);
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

// 凝結的話：深色玻璃方塊裡發光的字（配合光暈後製）
const speechCache = new Map();
export function speechMaterial(ch, color, intensity = 2.2) {
  const key = ch + '|' + color + '|' + intensity;
  if (speechCache.has(key)) return speechCache.get(key);
  const col = new THREE.Color(color);
  const mk = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const font = `700 168px ${GLYPH_FONT}`;
  const map = mk(g => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, mix(col, 0x1a1030, 0.55));
    gr.addColorStop(1, mix(col, 0x0c0818, 0.82));
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = mix(col, 0xffffff, 0.15); g.globalAlpha = 0.8; g.lineWidth = 7; g.strokeRect(12, 12, 232, 232);
    g.globalAlpha = 1;
    g.fillStyle = mix(col, 0xffffff, 0.75); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, 128, 140);
  });
  const emi = mk(g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#555'; g.lineWidth = 5; g.strokeRect(12, 12, 232, 232);
    g.fillStyle = '#fff'; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#fff'; g.shadowBlur = 18; g.fillText(ch, 128, 140);
    g.shadowBlur = 0; g.fillText(ch, 128, 140);
  });
  const m = new THREE.MeshStandardMaterial({ map, emissive: col, emissiveMap: emi, emissiveIntensity: intensity, roughness: 0.28, metalness: 0.15 });
  speechCache.set(key, m);
  return m;
}
const rbCache = new Map();
export function speechBlock(ch, color, size = 0.8, intensity) {
  if (!rbCache.has(size)) rbCache.set(size, new RoundedBoxGeometry(size, size, size, 3, size * 0.14));
  const m = new THREE.Mesh(rbCache.get(size), speechMaterial(ch, color, intensity));
  m.castShadow = true;
  return m;
}
// 一整句話做成一張貼圖（遠景用，省效能）
export function phraseSprite(text, color = '#fff3d6', glow = '#ffb84a', size = 0.7, opacity = 0.7) {
  const n = [...text].length;
  const c = document.createElement('canvas');
  c.width = n * 128 + 32; c.height = 160;
  const g = c.getContext('2d');
  g.font = `700 104px ${GLYPH_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.shadowColor = glow; g.shadowBlur = 22;
  [...text].forEach((ch, i) => { g.fillText(ch, 16 + i * 128 + 64, 84); g.fillText(ch, 16 + i * 128 + 64, 84); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity }));
  s.scale.set(size * c.width / 128, size * 160 / 128, 1);
  return s;
}

// ---------- 動漫角色 ----------
const sp = (r, th, pf) => new THREE.Vector3(r * Math.sin(th) * Math.sin(pf), r * Math.cos(th), r * Math.sin(th) * Math.cos(pf));

// 漸細的髮束（沿曲線、往外側壓扁）
function strandGeo(pts, w0, flat = 0.45, seg = 12, rad = 6) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const pos = [], idx = [];
  const T = new THREE.Vector3(), O = new THREE.Vector3(), S = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, T);
    O.copy(p); O.addScaledVector(T, -O.dot(T));
    if (O.lengthSq() < 1e-8) O.set(0, 0, 1);
    O.normalize();
    S.crossVectors(T, O).normalize();
    const w = w0 * Math.pow(1 - t, 0.85) * (0.8 + 0.4 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5));
    for (let j = 0; j < rad; j++) {
      const a = j / rad * Math.PI * 2, cx = Math.cos(a) * w, cy = Math.sin(a) * w * flat;
      pos.push(p.x + S.x * cx + O.x * cy, p.y + S.y * cx + O.y * cy, p.z + S.z * cx + O.z * cy);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * rad + j, b = i * rad + (j + 1) % rad, c = a + rad, d = b + rad;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function hairStrands(C) {
  const L = [], P = Math.PI;
  const add = (pts, w, flat) => L.push(strandGeo(pts, w, flat));
  const short = C.hairStyle === 'short';
  const bangs = short || C.simple ? [-2, -1, 0, 1, 2] : [-3, -2, -1, 0, 1, 2, 3];
  for (const k of bangs) {
    const a = Math.abs(k), pf = k * (short ? 0.27 : 0.22);
    const tip = ([0.5, 0.465, 0.48, 0.57][a] - (short ? 0.035 : 0)) * P;
    add([sp(0.19, 0.12 * P, pf * 0.5), sp(0.236, 0.32 * P, pf), sp(0.214, tip, pf * 1.06 + Math.sign(k) * 0.04)], short ? 0.075 : 0.064);
  }
  if (!short) {
    for (const s of [-1, 1]) {
      const low = C.hairStyle === 'long' ? -0.44 : -0.27;
      add([sp(0.205, 0.33 * P, s * 1.05), sp(0.23, 0.56 * P, s * 1.12), new THREE.Vector3(s * 0.19, -0.18, 0.08), new THREE.Vector3(s * 0.17, low, 0.07)], 0.052);
    }
  }
  if (C.hairStyle === 'long') {
    for (let i = 0; i < 9; i++) {
      const pf = P + (i - 4) * 0.33, p2 = sp(0.25, 0.62 * P, pf);
      const zb = Math.min(p2.z, -0.1);
      add([sp(0.2, 0.3 * P, pf), p2, new THREE.Vector3(p2.x * 0.9, -0.48, zb - 0.1), new THREE.Vector3(p2.x * 0.72, -0.98 - Math.abs(i - 4) * 0.02, zb - 0.13)], 0.088, 0.35);
    }
  } else if (C.hairStyle === 'bob') {
    for (let i = 0; i < 11; i++) {
      const pf = P + (i - 5) * 0.26;
      add([sp(0.2, 0.3 * P, pf), sp(0.246, 0.58 * P, pf), sp(0.236, 0.74 * P, pf), sp(0.17, 0.81 * P, pf)], 0.082, 0.4);
    }
  } else {
    for (let i = 0; i < 10; i++) {
      const pf = P + (i - 4.5) * 0.36;
      add([sp(0.19, 0.2 * P, pf), sp(0.236, 0.45 * P, pf), sp(0.222, 0.63 * P, pf + 0.12)], 0.075, 0.45);
    }
  }
  if (C.ahoge) add([sp(0.2, 0.05 * P, 0.3), new THREE.Vector3(0.012, 0.262, 0.0), new THREE.Vector3(0.022, 0.285, 0.055), new THREE.Vector3(0.028, 0.255, 0.1)], 0.02, 0.5);
  return L;
}

function faceTexture(C, closed) {
  const k = C.simple ? 0.5 : 1;
  const c = document.createElement('canvas');
  c.width = 1024 * k; c.height = 512 * k;
  const g = c.getContext('2d');
  g.scale(k, k);
  g.fillStyle = css(C.skin); g.fillRect(0, 0, 1024, 512);
  const st = C.eyeStyle, boy = st === 'boy', simple = st === 'simple';
  const cx = 256, ey = 284, dx = boy ? 60 : 58, ew = boy ? 24 : 26, eh = boy ? 24 : 31;
  const lash = css(C.lash ?? 0x2a1a22), irisDark = mix(C.eye, 0x0a0410, 0.62), irisMid = css(C.eye), irisLight = mix(C.eye, 0xffffff, 0.5);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // 腮紅
  if (!boy && !simple) for (const s of [-1, 1]) {
    const bx = cx + s * 84, by = ey + 42;
    const rg = g.createRadialGradient(bx, by, 2, bx, by, 36);
    rg.addColorStop(0, 'rgba(255,110,130,.5)'); rg.addColorStop(1, 'rgba(255,110,130,0)');
    g.fillStyle = rg; g.beginPath(); g.ellipse(bx, by, 36, 20, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(225,80,100,.5)'; g.lineWidth = 2.2;
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(bx + i * 10 - 4, by + 6); g.lineTo(bx + i * 10 + 4, by - 6); g.stroke(); }
  }
  // 眉毛
  g.strokeStyle = mix(C.hair, 0x000000, 0.25); g.lineWidth = boy || simple ? 5.5 : 3.5;
  for (const s of [-1, 1]) {
    const x = cx + s * dx;
    g.beginPath(); g.moveTo(x - s * 18, ey - eh - 22); g.quadraticCurveTo(x + s * 2, ey - eh - 32, x + s * 22, ey - eh - 22); g.stroke();
  }
  for (const s of [-1, 1]) {
    const x = cx + s * dx;
    if (simple) {
      g.fillStyle = lash; g.beginPath(); g.ellipse(x, ey, 7, 10, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 2, ey - 4, 2.5, 0, Math.PI * 2); g.fill();
      continue;
    }
    if (closed) {
      g.strokeStyle = lash; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x - ew, ey); g.quadraticCurveTo(x, ey + 13, x + ew, ey); g.stroke();
      continue;
    }
    g.save();
    g.beginPath();
    g.moveTo(x - ew, ey - eh * 0.45);
    g.quadraticCurveTo(x, ey - eh * 1.25, x + ew, ey - eh * 0.45);
    g.quadraticCurveTo(x + ew * 1.02, ey + eh * 0.95, x, ey + eh);
    g.quadraticCurveTo(x - ew * 1.02, ey + eh * 0.95, x - ew, ey - eh * 0.45);
    g.closePath();
    g.fillStyle = '#fbf8ff'; g.fill();
    g.clip();
    const ig = g.createLinearGradient(0, ey - eh, 0, ey + eh);
    ig.addColorStop(0, irisDark); ig.addColorStop(0.5, irisMid); ig.addColorStop(1, irisLight);
    g.fillStyle = ig;
    g.beginPath(); g.ellipse(x, ey + 2, ew * 0.8, eh * 0.96, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 3; g.strokeStyle = irisDark; g.stroke();
    g.fillStyle = irisDark; g.beginPath(); g.ellipse(x, ey, ew * 0.34, eh * 0.42, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(40,16,40,.32)'; g.fillRect(x - ew * 1.1, ey - eh * 1.4, ew * 2.2, eh * 0.62);
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(x + ew * 0.32, ey - eh * 0.34, ew * 0.27, eh * 0.25, -0.3, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x - ew * 0.32, ey + eh * 0.46, ew * 0.12, 0, Math.PI * 2); g.fill();
    g.restore();
    g.strokeStyle = lash; g.lineWidth = boy ? 5 : 7.5;
    g.beginPath(); g.moveTo(x - ew - 2, ey - eh * 0.4); g.quadraticCurveTo(x, ey - eh * 1.3, x + ew + 2, ey - eh * 0.4); g.stroke();
    if (!boy) {
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(x + s * (ew - 1), ey - eh * 0.45); g.quadraticCurveTo(x + s * (ew + 8), ey - eh * 0.55, x + s * (ew + 13), ey - eh * 0.9); g.stroke();
    }
    g.globalAlpha = 0.55; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(x - ew * 0.5, ey + eh * 1.03); g.quadraticCurveTo(x, ey + eh * 1.12, x + ew * 0.55, ey + eh * 1.0); g.stroke();
    g.globalAlpha = 1;
  }
  // 鼻子、嘴
  g.fillStyle = 'rgba(190,110,100,.45)'; g.beginPath(); g.ellipse(cx + 3, ey + 36, 3, 2, 0, 0, Math.PI * 2); g.fill();
  const my = ey + 60;
  if (C.mouth === 'open') {
    g.fillStyle = '#a63a48';
    g.beginPath(); g.moveTo(cx - 10, my - 2); g.quadraticCurveTo(cx, my + 16, cx + 10, my - 2); g.closePath(); g.fill();
    g.fillStyle = '#f08a96'; g.beginPath(); g.ellipse(cx, my + 6, 5, 3, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = '#a5505a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx - 8, my); g.quadraticCurveTo(cx, my + (C.mouth === 'flat' ? 2 : 6), cx + 8, my); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function pleatedSkirt(rTop, rBot, h, n = 26) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, n * 2, 2, true);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const j = Math.round((Math.atan2(z, x) + Math.PI) / (Math.PI * 2) * n * 2);
    const f = 1 + (j % 2 ? 0.07 : -0.03) * (0.5 - y / h);
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeChar(o = {}) {
  const C = {
    skin: 0xffe3d4, hair: 0x2f2545, hairStyle: 'long', eye: 0x6a3f8a, eyeStyle: 'girl', mouth: 'smile',
    top: 0xf2f4fb, sleeve: null, shortSleeve: false, collar: 0x26345c, tie: 0xe0485a, skirt: 0x34507a, pants: null, sock: 0x24222c, shoe: 0x2e2226,
    ribbon: null, clip: null, ahoge: true, cloak: null, scarf: null, hood: false, earphones: false, simple: false, outline: true, ring: true,
    ...o,
  };
  const g = new THREE.Group();
  const mats = new Map();
  const M = (c, side) => { const k = c + '|' + (side || 0); if (!mats.has(k)) mats.set(k, toon(c, side ? { side } : {})); return mats.get(k); };
  const add = (parent, geo, mat, pos, outline = true) => {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    m.castShadow = true;
    parent.add(m);
    if (outline && C.outline) m.add(new THREE.Mesh(geo, outlineMat));
    return m;
  };
  const pivot = (x, y, z, parent = g) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };

  // 腿
  const hipL = pivot(-0.078, 0.8, 0), hipR = pivot(0.078, 0.8, 0);
  const pants = C.pants != null;
  const legGeo = pants ? new THREE.CylinderGeometry(0.07, 0.056, 0.74, 10).translate(0, -0.37, 0) : new THREE.CylinderGeometry(0.06, 0.04, 0.78, 10).translate(0, -0.39, 0);
  const sockGeo = new THREE.CylinderGeometry(0.049, 0.044, 0.42, 10).translate(0, -0.55, 0);
  const shoeGeo = new THREE.SphereGeometry(0.06, 12, 8);
  for (const h of [hipL, hipR]) {
    add(h, legGeo, M(pants ? C.pants : C.skin));
    if (!pants) add(h, sockGeo, M(C.sock));
    const shoe = add(h, shoeGeo, M(C.shoe), [0, -0.755, 0.035]);
    shoe.scale.set(pants ? 1.1 : 0.95, 0.75, 1.6);
  }
  // 身體
  const torsoPts = [[0.001, 0.76], [0.13, 0.78], [0.124, 0.9], [0.117, 0.98], [0.13, 1.08], [0.153, 1.18], [0.158, 1.26], [0.145, 1.34], [0.1, 1.4], [0.05, 1.43], [0.001, 1.44]];
  const torso = add(g, new THREE.LatheGeometry(torsoPts.map(([r, y]) => new THREE.Vector2(r, y)), 20), M(C.top));
  torso.scale.z = 0.72;
  if (!pants) {
    const sk = add(g, pleatedSkirt(0.13, 0.31, 0.36), M(C.skirt, THREE.DoubleSide), [0, 0.8, 0]);
    sk.scale.z = 0.86;
  } else {
    add(g, new THREE.CylinderGeometry(0.13, 0.15, 0.2, 14), M(C.pants), [0, 0.8, 0]).scale.z = 0.8;
  }
  if (C.collar != null) {
    const cm = M(C.collar, THREE.DoubleSide);
    const col = add(g, new THREE.CylinderGeometry(0.112, 0.19, 0.12, 24, 1, true, 0.55, Math.PI * 2 - 1.1), cm, [0, 1.36, 0]);
    col.scale.z = 0.8;
    const flap = add(g, new THREE.BoxGeometry(0.27, 0.2, 0.012), cm, [0, 1.28, -0.12]);
    flap.rotation.x = 0.18;
    const wm = M(0xf4f1ea);
    for (const dy of [-0.075, -0.05]) add(flap, new THREE.BoxGeometry(0.25, 0.008, 0.016), wm, [0, dy, 0], false);
  }
  if (C.tie != null) {
    const tm = M(C.tie);
    for (const s of [-1, 1]) {
      const w = add(g, new THREE.ConeGeometry(0.035, 0.09, 4), tm, [s * 0.042, 1.3, 0.118]);
      w.rotation.z = s * Math.PI / 2; w.scale.z = 0.4;
      const t = add(g, new THREE.BoxGeometry(0.03, 0.12, 0.008), tm, [s * 0.02, 1.235, 0.118]);
      t.rotation.z = s * 0.25;
    }
    add(g, new THREE.SphereGeometry(0.022, 8, 6), tm, [0, 1.3, 0.12]);
  }
  if (C.cloak != null) {
    const cl = add(g, new THREE.CylinderGeometry(0.19, 0.4, 1.0, 28, 1, true, 0.32, Math.PI * 2 - 0.64), M(C.cloak, THREE.DoubleSide), [0, 0.9, 0]);
    cl.scale.z = 0.82;
  }
  if (C.scarf != null) {
    const sc = add(g, new THREE.TorusGeometry(0.1, 0.042, 8, 20), M(C.scarf), [0, 1.42, 0]);
    sc.rotation.x = Math.PI / 2;
    const tail = add(g, new THREE.BoxGeometry(0.07, 0.24, 0.03), M(C.scarf), [0.06, 1.3, 0.12]);
    tail.rotation.z = 0.12;
  }
  // 手臂
  const armL = pivot(-0.175, 1.355, 0), armR = pivot(0.175, 1.355, 0);
  const sleeveGeo = new THREE.CylinderGeometry(0.05, 0.043, 0.28, 10).translate(0, -0.14, 0);
  const foreGeo = new THREE.CylinderGeometry(0.037, 0.03, 0.26, 10).translate(0, -0.4, 0);
  const handGeo = new THREE.SphereGeometry(0.036, 10, 8);
  for (const a of [armL, armR]) {
    add(a, sleeveGeo, M(C.sleeve ?? C.cloak ?? C.top));
    add(a, foreGeo, M(C.shortSleeve ? C.skin : C.cloak ?? C.sleeve ?? C.top));
    add(a, handGeo, M(C.skin), [0, -0.55, 0.005]).scale.set(0.85, 1.2, 0.7);
  }
  armL.rotation.z = -0.1; armR.rotation.z = 0.1;
  add(g, new THREE.CylinderGeometry(0.035, 0.04, 0.12, 10), M(C.skin), [0, 1.46, 0], false);

  // 頭
  const head = pivot(0, 1.6, 0);
  const faces = [faceTexture(C, false), C.simple ? null : faceTexture(C, true)];
  const faceMat = toonSoft(0xffffff, { map: faces[0], emissive: 0x2c2c2c, emissiveMap: faces[0] });
  add(head, new THREE.SphereGeometry(0.2, C.simple ? 24 : 40, C.simple ? 18 : 28), faceMat).scale.set(0.96, 1, 0.98);
  const hm = M(C.hair, THREE.DoubleSide);
  if (C.hood) {
    const hood = add(head, new THREE.SphereGeometry(0.258, 28, 16, Math.PI / 2 + 1.12, Math.PI * 2 - 2.24, 0, Math.PI * 0.7), M(C.cloak ?? C.top, THREE.DoubleSide), [0, 0.01, -0.01]);
    hood.scale.set(1.02, 1.02, 1.06);
  }
  add(head, new THREE.SphereGeometry(0.217, 36, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), hm);
  const shellTh = { long: 0.62, bob: 0.66, short: 0.58 }[C.hairStyle] ?? 0.6;
  add(head, new THREE.SphereGeometry(0.222, 36, 16, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * shellTh), hm);
  add(head, mergeGeometries(hairStrands(C)), hm);
  if (C.ring && !C.simple && !C.hood) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.008, 6, 40, Math.PI * 1.25).rotateZ(-0.125 * Math.PI),
      new THREE.MeshBasicMaterial({ color: mix(C.hair, 0xffffff, 0.5), transparent: true, opacity: 0.55, depthWrite: false }));
    ring.position.y = 0.152; ring.rotation.x = Math.PI / 2;
    head.add(ring);
  }
  if (C.ribbon != null) {
    const rb = pivot(0, 0.12, -0.19, head);
    rb.rotation.x = 0.35;
    const rm = M(C.ribbon);
    for (const s of [-1, 1]) {
      const loop = add(rb, new THREE.TorusGeometry(0.052, 0.02, 6, 14), rm, [s * 0.065, 0.015, 0]);
      loop.scale.set(1.35, 0.8, 0.6); loop.rotation.z = s * 0.3;
      const tail = add(rb, new THREE.BoxGeometry(0.035, 0.16, 0.01), rm, [s * 0.035, -0.08, -0.01]);
      tail.rotation.z = s * 0.3;
    }
    add(rb, new THREE.SphereGeometry(0.028, 8, 6), rm);
  }
  if (C.clip != null) {
    const cp = add(head, new THREE.BoxGeometry(0.07, 0.018, 0.02), M(C.clip), [0.15, 0.1, 0.12]);
    cp.rotation.set(0, 0.8, 0.5);
  }
  if (C.earphones) {
    const em = toon(0xd8dbe6);
    for (const s of [-1, 1]) {
      const pts = [new THREE.Vector3(s * 0.175, -0.1, 0.06), new THREE.Vector3(s * 0.12, -0.3, 0.12), new THREE.Vector3(s * 0.03, -0.44, 0.15), new THREE.Vector3(0.0, -0.52, 0.15)];
      head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0026, 4), em));
    }
  }
  // 眨眼
  let bt = 2 + Math.random() * 3, closed = false;
  const tick = dt => {
    if (!faces[1]) return;
    bt -= dt;
    const want = bt < 0.13;
    if (bt < 0) bt = 2 + Math.random() * 3.5;
    if (want !== closed) { closed = want; faceMat.map = faceMat.emissiveMap = faces[closed ? 1 : 0]; }
  };
  return { group: g, hipL, hipR, armL, armR, head, torso, tick };
}

export function makeGirl(o = {}) {
  return makeChar({ ...o, tie: o.accent ?? o.tie, ribbon: o.ribbon ?? o.accent, sock: o.leg ?? o.sock });
}
export function makeTraveler(o = {}) {
  return makeChar({
    hairStyle: 'short', eyeStyle: 'boy', mouth: 'flat', ahoge: false, collar: null, tie: null, hood: true,
    hair: o.hair ?? 0x3a2a24, eye: o.eye ?? 0x3a3050, skin: o.skin ?? 0xffe3d4, top: o.inner ?? 0x343a58,
    cloak: o.cloak ?? 0x2f7f86, scarf: o.scarf ?? 0xff8f6b, pants: o.leg ?? 0x2c2c3a, shoe: 0x2a2020,
  });
}

export function animateWalk(m, phase, amt) {
  const s = Math.sin(phase) * amt;
  m.hipL.rotation.x = s * 0.65;
  m.hipR.rotation.x = -s * 0.65;
  m.armL.rotation.x = -s * 0.5;
  m.armR.rotation.x = s * 0.5;
}

// ---------- 渲染器 ----------
// opts.post：光暈後製＋ACES 色調；opts.shadows：陰影。跑太慢會自動降低解析度，最後關掉光暈。網址加 ?hq 鎖定最高畫質。
export function setupRenderer(container, opts = {}) {
  const post = !!opts.post;
  const coarse = matchMedia('(pointer:coarse)').matches;
  const levels = post ? [Math.min(devicePixelRatio, coarse ? 1.5 : 2), 1.25, 1, 0.8].filter((v, i, a) => i === 0 || v < a[0]) : [Math.min(devicePixelRatio, 2)];
  const Q = { level: 0, levels, bloom: post, fixed: location.search.includes('hq'), mobile: coarse };
  const renderer = new THREE.WebGLRenderer({ antialias: !post, powerPreference: 'high-performance' });
  renderer.setPixelRatio(levels[0]);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (post) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = opts.exposure ?? 1; }
  if (opts.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  container.append(renderer.domElement);
  const cam = new THREE.PerspectiveCamera(opts.fov ?? 55, 1, 0.1, 700);
  const size = { w: 1, h: 1 };
  let composer = null, renderPass = null, rt = null;
  if (post) {
    rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: coarse ? 2 : 4 });
    composer = new EffectComposer(renderer, rt);
    renderPass = new RenderPass(new THREE.Scene(), cam);
    composer.addPass(renderPass);
    const b = opts.bloom || {};
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), b.strength ?? 0.75, b.radius ?? 0.55, b.threshold ?? 0.85));
    composer.addPass(new OutputPass());
  }
  const resize = () => {
    size.w = container.clientWidth || 1;
    size.h = container.clientHeight || 1;
    renderer.setSize(size.w, size.h);
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(size.w, size.h); }
    cam.aspect = size.w / size.h;
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  let acc = 0, frames = 0, slow = 0, warm = 0;
  const frame = dt => {
    if (Q.fixed || !post) return;
    warm += dt;
    if (warm < 2.5) return;
    acc += dt; frames++;
    if (acc < 1.5) return;
    const fps = frames / acc;
    acc = 0; frames = 0;
    if (fps >= 34) { slow = 0; return; }
    if (++slow < 2) return;
    slow = 0;
    if (Q.level < levels.length - 1) { Q.level++; renderer.setPixelRatio(levels[Q.level]); resize(); }
    else if (Q.bloom && fps < 26) Q.bloom = false;
  };
  const render = scene => {
    if (composer && Q.bloom) { renderPass.scene = scene; composer.render(); }
    else renderer.render(scene, cam);
  };
  const dispose = () => {
    ro.disconnect();
    if (composer) { composer.dispose(); rt.dispose(); }
    renderer.dispose();
    renderer.forceContextLoss();
  };
  return { renderer, cam, size, render, frame, quality: Q, dispose };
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
// 碰撞盒加上 bounce: 速度，就是彈跳床
export function moveBody(b, dt, cols, floorAt, gravity = 20) {
  b.wasGround = b.onGround;
  b.bounced = null;
  b.v.y = Math.max(-30, b.v.y - gravity * dt);
  b.p.x += b.v.x * dt; resolveH(b, cols, 'x', b.v.x);
  b.p.z += b.v.z * dt; resolveH(b, cols, 'z', b.v.z);
  const prevY = b.p.y;
  b.p.y += b.v.y * dt;
  b.onGround = false;
  for (const c of cols) {
    if (c.off || !overlaps(b, c)) continue;
    if (b.v.y <= 0) {
      b.p.y = c.max.y; b.v.y = 0; b.onGround = true;
      if (c.bounce) { b.v.y = c.bounce; b.onGround = false; b.bounced = c; }
    } else { b.p.y = c.min.y - b.h; b.v.y = 0; }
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
    if (this._txt !== this.el.textContent) { this._txt = this.el.textContent; this._w = this.el.offsetWidth; }
    const half = (this._w || 0) / 2, x = (_v.x * 0.5 + 0.5) * size.w;
    const cx = size.w > half * 2 + 16 ? clamp(x, half + 8, size.w - half - 8) : x;
    this.el.style.setProperty('--tail', `${x - cx}px`);
    this.el.style.transform = `translate(${cx}px,${(-_v.y * 0.5 + 0.5) * size.h}px) translate(-50%,-100%)`;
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
