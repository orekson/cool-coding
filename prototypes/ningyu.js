// 《凝語之城》：B《漢字煉成》× C《凍結之城》的融合原型
// 17:03:00 整座城停住了。所有人正在說的話凝成方塊字。讀字、組字、讓小篆念出來，再用局部解凍，救下晚晴。
import {
  THREE, RoundedBoxGeometry, mergeGeometries, GLYPH_FONT, toon, speechBlock, speechMaterial, phraseSprite, makeChar, animateWalk, mix,
  setupRenderer, Input, box, moveBody, dropHeight, followCamera, Bubble, clamp, rand, store,
} from './common.js';
import { loadVRMs, Actor, addEarphones } from './anime.js';

// 角色模型：VRoid Studio 範例模型（CC0），已縮小貼圖、只留需要的表情（見 models/README.md）
// 先找同資料夾的 models/*.vrm；找不到時改用發布頁上傳的素材（同一份檔案）
const MODELS = [
  { key: 'girl', urls: ['models/wanqing.vrm', '/_blob/991f1d4dbb375d49063e0a2575b1cd5b'], bytes: 4.49e6, height: 1.55 },
  { key: 'xz', urls: ['models/xiaozhuan.vrm', '/_blob/e879693baa9ae99bee9087c73f296ab1'], bytes: 3.66e6, height: 1.5 },
  { key: 'hero', urls: ['models/hero.vrm', '/_blob/528b734f55dfbafd916c7eddae041366'], bytes: 5.86e6, height: 1.68 },
  { key: 'phone', urls: ['models/phone.vrm', '/_blob/2bae30ffecf40c72a761299b3bad8900'], bytes: 2.79e6, height: 1.47 },
];

const LANE = 1.5, R_ZONE = 3.5, ZONE_T = 3, FINAL_T = 6, SIM_DT = 1 / 120, CHARGES = 2;
const RECIPES = [
  { a: '人', b: '木', r: '休', note: '在晚晴身邊念：讓她停下來歇一會兒' },
  { a: '木', b: '木', r: '林', note: '長出三棵樹，擋住去路' },
  { a: '日', b: '月', r: '明', note: '在晚晴身邊念：讓她發光，被人看見' },
  { a: '人', b: '亭', r: '停', note: '從天上落下一塊巨大的「停」' },
];
const recipeFor = (x, y) => RECIPES.find(r => (r.a === x && r.b === y) || (r.a === y && r.b === x));
const recipeOf = ch => RECIPES.find(r => r.r === ch);
const SOLS = [
  { id: 'pass', name: '搶先一步', hint: '讓卡車在她過馬路前開過去' },
  { id: 'ahead', name: '快步走過', hint: '讓她比卡車早一步過馬路' },
  { id: 'brake', name: '緊急煞車', hint: '讓卡車撞上你造出來的東西' },
  { id: 'stop', name: '擋住去路', hint: '在她要走的路上放一樣東西' },
  { id: 'seen', name: '看得見妳', hint: '讓司機在雨裡看見她' },
  { id: 'rest', name: '歇一會兒', hint: '讓她在路邊停下來休息' },
];
const DIARY = [
  '這把黃傘是外婆送的。她說：「下雨天，要讓別人看得見妳。」',
  '每天 17:00 放學，17:03 會走到這個路口。耳機裡的歌，三分鐘剛好聽完一首。',
  '如果時間能停下來就好了。——不是現在。是那一天。',
];
const SPEECH = {
  you: { who: '你的聲音', text: '晚晴！', color: 0xffc35a, note: '……你在叫她。她戴著耳機，沒有聽見。' },
  oldman: { who: '公車亭的老伯伯', text: '這雨下得真大啊', color: 0x86c4ff },
  kid: { who: '看閃電的小男孩', text: '哇', color: 0xff7fd6, note: '小孩的驚呼，踩上去會彈起來。' },
  couple: { who: '對著手機吵架的女生', text: '你根本就不懂', color: 0xff4d63, note: '她在錄語音訊息，對方聽不到她現在的表情。' },
  driver: { who: '卡車司機（正在講電話）', text: '我馬上到', color: 0xaebddb, note: '他在講電話，沒有在看路。' },
};
const CROWD = ['快下雨了', '等等我', '明天見', '回家吧', '對不起', '謝謝你', '好冷喔', '要遲到了', '晚餐吃什麼', '再見', '小心', '幾點了', '我到了', '傘呢'];
const SIGNS = ['書店', '茶', '麵', '藥局', '旅社', '牙科', '咖啡', '理髮', '冰', '電器', '眼鏡', '花店'];
export const CHARS = [...new Set([
  ...RECIPES.flatMap(r => [r.a, r.b, r.r]), ...Object.values(SPEECH).map(s => s.text), ...CROWD, ...SIGNS,
  '免青艮一尔候車亭停慢月日木人晚晴書凝語之城滿光旅社',
].join(''))].join('');
const SOL_KEY = 'ningyu-city-solutions';

const HUD = `
<div class="stage"></div>
<div class="hud ng">
  <div class="topbar">
    <button class="pill" data-act="exit">← 選單</button>
    <div class="goal"><b>目標</b><span data-id="goal"></span></div>
  </div>
  <div class="clock"><b data-id="clock">17:03:00.00</b><small data-id="zone"></small></div>
  <aside class="side">
    <div class="status">
      <div><span>局部解凍</span><b data-id="charges"></b></div>
      <div><span>念過的字</span><b data-id="word"></b></div>
      <div><span>日記</span><b data-id="diary"></b></div>
      <div><span>解法</span><b data-id="sols"></b></div>
    </div>
    <details class="dict"><summary>小篆認得的字</summary><ul data-id="dict"></ul></details>
    <button class="hint" data-key="KeyH">小篆的提示 <kbd>H</kbd></button>
  </aside>
  <div class="caption" data-id="caption"></div>
  <div class="prompt" data-id="prompt"></div>
  <div class="dock">
    <div class="formula" data-id="formula"></div>
    <div class="inv" data-id="inv"></div>
    <div class="actions">
      <button class="cast" data-id="cast" disabled>念出來 <kbd>Q</kbd></button>
      <button data-key="KeyF">局部解凍 <kbd>F</kbd></button>
      <button data-key="Enter" class="hot">全城解凍 <kbd>Enter</kbd></button>
      <button data-key="KeyR">重來 <kbd>R</kbd></button>
    </div>
  </div>
  <div class="touch"><button data-key="KeyE">讀取</button><button data-key="Space">跳</button></div>
  <div class="toast" data-id="toast"></div>
  <div class="overlay on" data-id="intro">
    <div class="card">
      <p class="kicker">B × C 融合原型</p>
      <h2>凝語之城</h2>
      <p class="lede">17:03:00。雨停在半空，城裡每個人正在說的話，都凝在空中，變成了字。</p>
      <p>整座城只剩兩個人能動：你，和言靈少女<b>小篆</b>。路口撐黃傘的女孩叫<b>晚晴</b>，時間一恢復，她就會走進卡車的路線。</p>
      <p>飄在你面前的那句「晚晴！」……是你的聲音。</p>
      <ul class="how">
        <li><b>踩</b><span>凝住的字都能踩。小孩的一聲「哇」會把你彈到高處。</span></li>
        <li><b>讀</b><span>只有<em>字</em>能讀：凝住的話、招牌、路上的字。拆出部首，交給小篆組成新字。</span></li>
        <li><b>說</b><span>小篆念出來的字，意思會變成真的。地上的虛線是她的「預知」：晚晴會走到哪裡、卡車會撞上哪裡。</span></li>
        <li><b>流</b><span>局部解凍：讓身邊的時間先走 3 秒（兩次）。準備好就全城解凍。</span></li>
      </ul>
      <ul class="keys">
        <li><kbd>WASD</kbd> 移動　<kbd>空白</kbd> 跳　拖曳畫面轉鏡頭</li>
        <li><kbd>E</kbd> 讀取　<kbd>1</kbd>–<kbd>8</kbd> 選部首　<kbd>Q</kbd> 念出來　<kbd>F</kbd> 局部解凍　<kbd>Enter</kbd> 全城解凍　<kbd>R</kbd> 重來</li>
        <li class="touchonly">左半邊拖曳移動，右半邊拖曳轉鏡頭；右下角按鈕讀取、跳。</li>
      </ul>
      <button class="go" data-act="start">走進 17:03</button>
    </div>
  </div>
  <div class="overlay" data-id="result">
    <div class="card">
      <p class="kicker" data-id="rk"></p>
      <h2 data-id="rt"></h2>
      <p data-id="rp"></p>
      <ul class="sols" data-id="rs"></ul>
      <div class="row"><button class="go" data-act="retry">回到 17:03:00 <kbd>R</kbd></button><button class="ghost" data-act="exit">回選單</button></div>
    </div>
  </div>
  <div class="overlay" data-id="note">
    <div class="card paper">
      <p class="kicker" data-id="nk"></p>
      <p class="hand" data-id="nt"></p>
      <button class="go" data-act="close">收起來 <kbd>E</kbd></button>
    </div>
  </div>
</div>`;

// ---------- 天空 ----------
const SKY_VS = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const SKY_FS = `
uniform vec3 sunDir; varying vec3 vP;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
void main(){
  vec3 d = normalize(vP); float h = d.y, hh = max(h, 0.0);
  float s = max(dot(d, sunDir), 0.0);
  vec3 zen = vec3(0.05, 0.05, 0.17), mid = vec3(0.36, 0.16, 0.38), hor = vec3(1.25, 0.46, 0.22);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.2, hh));
  col = mix(col, zen, smoothstep(0.16, 0.72, hh));
  col += vec3(1.1, 0.42, 0.14) * pow(s, 5.0) * (1.0 - smoothstep(0.0, 0.45, hh));
  col += vec3(1.0, 0.65, 0.35) * pow(s, 48.0) * 1.4;
  col += vec3(1.0, 0.88, 0.66) * smoothstep(0.9988, 0.9993, s) * 9.0;
  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.09);
    float n = fbm(uv * 0.5 + vec2(4.0, 9.0));
    float cl = smoothstep(0.5, 0.78, n) * smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(0.45, 0.9, h));
    vec3 cc = mix(vec3(0.22, 0.11, 0.24), vec3(1.35, 0.52, 0.3), pow(s, 2.5) * 0.95 + 0.06);
    col = mix(col, cc, cl * 0.9);
    float st = step(0.9965, h21(floor(d.xz / (h + 0.25) * 180.0))) * smoothstep(0.42, 0.9, h);
    col += st * 0.7;
  } else {
    col = mix(hor * 0.55, vec3(0.08, 0.05, 0.1), smoothstep(0.0, -0.22, h));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export function start(root, exit) {
  root.innerHTML = HUD;
  const $ = id => root.querySelector(`[data-id="${id}"]`);
  const hud = root.querySelector('.hud');
  const Rr = setupRenderer(root.querySelector('.stage'), { post: true, shadows: true, exposure: 0.92, fov: 52, bloom: { strength: 0.62, radius: 0.5, threshold: 1.05 } });
  const { renderer, cam, size, quality } = Rr;
  const input = new Input(renderer.domElement, root);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x5e3f60, 0.0085);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---------- 光、天空、環境反射 ----------
  const SUN_DIR = V(-1, 0.15, 0.16).normalize();
  scene.add(new THREE.HemisphereLight(0x8f80cf, 0x2a1d2c, 0.6));
  const sun = new THREE.DirectionalLight(0xffa060, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality.mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 170 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const skyMat = new THREE.ShaderMaterial({ uniforms: { sunDir: { value: SUN_DIR } }, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 24), skyMat);
  sky.renderOrder = -2;
  scene.add(sky);
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
    scene.environment = pmrem.fromScene(es, 0.02).texture;
    pmrem.dispose();
  }
  // 月亮（東方天空）
  const MOON_DIR = V(1, 0.5, -0.4).normalize();
  const moonTex = canvasTex(256, 256, g => {
    const gr = g.createRadialGradient(128, 128, 40, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,248,225,1)'); gr.addColorStop(0.5, 'rgba(255,240,210,1)'); gr.addColorStop(0.53, 'rgba(255,220,180,.35)'); gr.addColorStop(1, 'rgba(255,200,170,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(200,190,170,.35)';
    for (const [x, y, r] of [[100, 110, 14], [150, 140, 10], [120, 160, 8], [145, 95, 7]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  });
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, color: new THREE.Color(2.2, 2.1, 1.9), fog: false, depthWrite: false, transparent: true }));
  moon.scale.setScalar(26);
  moon.renderOrder = -1;
  scene.add(moon);

  // ---------- 小工具 ----------
  const cols = [];
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });
  const mesh = (geo, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = shadow;
    scene.add(m);
    return m;
  };
  const solid = (x0, y0, z0, x1, y1, z1, mat) => {
    const c = box(x0, y0, z0, x1, y1, z1);
    cols.push(c);
    if (mat) c.mesh = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return c;
  };
  const floorAt = () => 0;
  const groundY = z => (z > 3 || z < -3) ? 0.15 : 0;
  const glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), fog: true });
  const additive = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

  // ---------- 路面 ----------
  const roadMap = canvasTex(1024, 256, g => {
    g.fillStyle = '#3b3741'; g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 9000; i++) { const v = 40 + (Math.random() * 45 | 0); g.fillStyle = `rgba(${v},${v},${v + 8},.4)`; g.fillRect(Math.random() * 1024, Math.random() * 256, 2, 2); }
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(18,16,24,.22)'; g.fillRect(rand(0, 980), rand(0, 230), rand(30, 140), rand(8, 40)); }
  }, { repeat: [10, 1] });
  const roadRough = canvasTex(1024, 256, g => {
    g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 18; i++) {
      const x = rand(0, 1024), y = rand(0, 256), rx = rand(30, 120);
      const gr = g.createRadialGradient(x, y, 0, x, y, rx);
      gr.addColorStop(0, '#0c0c0c'); gr.addColorStop(0.65, '#1c1c1c'); gr.addColorStop(1, 'rgba(180,180,180,0)');
      g.save(); g.translate(x, y); g.scale(1, rand(0.25, 0.5)); g.translate(-x, -y);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }, { repeat: [10, 1], data: true });
  const road = mesh(new THREE.PlaneGeometry(240, 6), std(0xffffff, { map: roadMap, roughnessMap: roadRough, roughness: 1, envMapIntensity: 1.5 }), 0, 0, 0, false);
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  const paint = std(0xe9e6ee, { roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const yellowPaint = std(0xf0b93a, { roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const flat = (w, d, mat, x, z, y = 0.004) => { const m = mesh(new THREE.PlaneGeometry(w, d), mat, x, y, z, false); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };
  for (const dz of [-0.09, 0.09]) flat(240, 0.1, yellowPaint, 0, dz);
  for (const z of [-2.85, 2.85]) flat(240, 0.12, paint, 0, z);
  for (let z = -2.5; z <= 2.6; z += 0.85) flat(3.2, 0.45, paint, 0, z);
  flat(0.35, 3, paint, -2.4, 1.5); flat(0.35, 3, paint, 2.4, -1.5);
  // 路面上的「停」「慢」
  const roadWord = (ch, x, z, sz) => {
    const t = canvasTex(256, 256, g => { g.fillStyle = '#fff'; g.font = `700 230px ${GLYPH_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 128, 136); });
    const m = flat(sz, sz * 1.5, std(0xe9e6ee, { map: t, transparent: true, alphaTest: 0.4, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }), x, z, 0.006);
    m.rotation.z = -Math.PI / 2;
    return m;
  };
  const stopMark = roadWord('停', -5.4, LANE, 2);
  roadWord('慢', -17, LANE, 2);

  // ---------- 人行道 ----------
  const tileMap = canvasTex(256, 256, g => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const v = Math.random();
      g.fillStyle = v < 0.5 ? '#8c6a5e' : v < 0.8 ? '#7e7378' : '#9b7b66';
      g.fillRect(x * 64, y * 64, 64, 64);
      g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x * 64 + 4, y * 64 + 4, 56, 20);
    }
    g.strokeStyle = '#3e3238'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); }
  }, { repeat: [120, 2.1] });
  const walkTop = std(0xffffff, { map: tileMap, roughness: 0.5, envMapIntensity: 1.2 });
  const curb = std(0x9a94a0, { roughness: 0.7 });
  for (const [z0, z1] of [[3, 7.2], [-6.7, -3]]) {
    cols.push(box(-120, -0.2, z0, 120, 0.15, z1));
    const m = mesh(new THREE.BoxGeometry(240, 0.35, z1 - z0), [curb, curb, walkTop, curb, curb, curb], 0, -0.025, (z0 + z1) / 2, false);
    m.receiveShadow = true;
  }
  solid(-45, -1, -30, -44, 40, 30); solid(44, -1, -30, 45, 40, 30);

  // ---------- 建築 ----------
  const FACADES = ['#8d7f8a', '#9a8e78', '#6f7b8a', '#a27c70', '#7d8a7a'].map(makeFacade);
  const roofMat = std(0x2c2734);
  const neonTargets = [];
  const SIGN_COLORS = ['#ff4d5e', '#3ee0ff', '#ffb43c', '#ff6ad5', '#6dff9e', '#fff1b8'];
  let signIdx = 0;
  const building = (x0, x1, h, north, near) => {
    const z0 = north ? -22 : 7.2, z1 = north ? -6.7 : 22;
    if (near) cols.push(box(x0, 0, z0, x1, h, z1));
    const st = FACADES[(Math.random() * FACADES.length) | 0];
    const w = x1 - x0;
    const map = st.map.clone(), emi = st.emi.clone();
    for (const t of [map, emi]) { t.repeat.set(w / 16, h / 32); t.offset.set(((Math.random() * 8) | 0) / 8, 0); }
    const front = std(0xffffff, { map, emissive: 0xffffff, emissiveMap: emi, emissiveIntensity: near ? 0.62 : 0.5, roughness: 0.82, envMapIntensity: 0.3 });
    const side = std(st.wall, { roughness: 0.9, envMapIntensity: 0.3 });
    const mats = [side, side, roofMat, roofMat, north ? front : side, north ? side : front];
    mesh(new THREE.BoxGeometry(w, h, z1 - z0), mats, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, near);
    if (!near) return;
    const fz = north ? z1 : z0, dir = north ? 1 : -1;
    // 一樓店面、雨遮、招牌
    let x = x0 + 0.3;
    while (x < x1 - 1.5) {
      const sw = Math.min(rand(3.2, 5.2), x1 - 0.3 - x);
      const si = (Math.random() * SHOPS.length) | 0;
      const shop = mesh(new THREE.PlaneGeometry(sw - 0.2, 3), new THREE.MeshStandardMaterial({ map: SHOPS[si], emissive: 0xffffff, emissiveMap: SHOPS[si], emissiveIntensity: si < 4 ? 0.55 : 0.05, roughness: 0.6 }), x + sw / 2, 1.65, fz + dir * 0.02, false);
      if (!north) shop.rotation.y = Math.PI;
      const aw = mesh(new THREE.BoxGeometry(sw - 0.1, 0.06, 1.1), std(['#b8433d', '#2f6f6a', '#c9a23a', '#3b4f8a', '#8a3b6a'][(Math.random() * 5) | 0], { roughness: 0.6 }), x + sw / 2, 3.25, fz + dir * 0.55);
      aw.rotation.x = dir * 0.22;
      const label = SIGNS[(Math.random() * SIGNS.length) | 0];
      const board = mesh(new THREE.PlaneGeometry(Math.min(sw - 0.4, 2.6), 0.6), new THREE.MeshBasicMaterial({ map: signTex(label, SIGN_COLORS[(Math.random() * SIGN_COLORS.length) | 0], true), color: new THREE.Color(1.6, 1.6, 1.6) }), x + sw / 2, 3.75, fz + dir * 0.04, false);
      if (!north) board.rotation.y = Math.PI;
      x += sw;
    }
    // 直立霓虹招牌
    if (h > 9 && Math.random() < 0.75) {
      const sx = x0 + rand(0.8, w - 0.8);
      if (Math.abs(sx - 21) > 3.5 && Math.abs(sx) > 3.4) {
        const color = SIGN_COLORS[signIdx++ % SIGN_COLORS.length];
        const label = SIGNS[(Math.random() * SIGNS.length) | 0];
        const tex = signTex(label, color, false);
        const sh = 3.4, sy = rand(5.2, Math.min(h - 2, 8));
        const sMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.4, 2.4) });
        const frame = std(0x1c1a22, { roughness: 0.5 });
        mesh(new THREE.BoxGeometry(0.22, sh, 0.95), [sMat, sMat, frame, frame, frame, frame], sx, sy, fz + dir * 0.62);
        neonTargets.push({ x: sx, y: sy, z: fz + dir * 0.62, color });
      }
    }
    // 屋頂水塔
    if (Math.random() < 0.5) {
      const tx = x0 + rand(1, w - 1), tz = (z0 + z1) / 2 + rand(-4, 4);
      mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 12), std(0x8a8a92, { roughness: 0.5, metalness: 0.4 }), tx, h + 1.4, tz);
      for (const d of [-0.4, 0.4]) mesh(new THREE.BoxGeometry(0.08, 0.8, 0.08), std(0x2a2a30), tx + d, h + 0.4, tz);
    }
  };
  for (const north of [true, false]) {
    let x = -118;
    while (x < 118) {
      let x1 = x + rand(5, 9), h = 0;
      if (north && x1 > -4 && x < 3) {
        if (x < -4.5) x1 = -3;
        else { x = -3; x1 = 3; h = 12; }
      }
      if (north && x1 > 20.5 && x < 27) {
        if (x < 20) x1 = 20.6;
        else { x = 21; x1 = 27.5; h = 17; }
      }
      const near = x1 > -46 && x < 46;
      building(x, x1, h || (near ? rand(8, 19) : rand(10, 30)), north, near);
      x = x1 + 0.4;
    }
  }
  // 遠方的高樓（夕陽在它們中間落下）
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1, x = side * rand(130, 220), z = rand(-70, 70), w = rand(8, 18), h = rand(30, 90);
    const st = FACADES[i % FACADES.length];
    const emi = st.emi.clone(); emi.repeat.set(w / 16, h / 32);
    mesh(new THREE.BoxGeometry(w, h, w), std(0x3a3044, { emissive: 0xffffff, emissiveMap: emi, emissiveIntensity: 0.5 }), x, h / 2, z, false);
  }

  // 書店（陽台下）與 17:03 看板
  {
    const shop = mesh(new THREE.PlaneGeometry(4.6, 3), new THREE.MeshStandardMaterial({ map: SHOPS[0], emissive: 0xffffff, emissiveMap: SHOPS[0], emissiveIntensity: 1.1 }), 0, 1.65, -6.68, false);
    shop.renderOrder = 1;
    mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: signTex('書', '#ffd89a', true), color: new THREE.Color(1.8, 1.8, 1.8) }), 0, 3.6, -6.66, false);
    const led = canvasTex(256, 96, g => {
      g.fillStyle = '#120c18'; g.fillRect(0, 0, 256, 96);
      g.fillStyle = '#ff5a4e'; g.font = '700 70px ui-monospace,Menlo,Consolas,monospace';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff5a4e'; g.shadowBlur = 16;
      g.fillText('17:03', 128, 52);
    });
    mesh(new THREE.PlaneGeometry(3.2, 1.2), new THREE.MeshBasicMaterial({ map: led, color: new THREE.Color(2.6, 2.6, 2.6) }), 9, 7.5, -6.64, false);
    neonTargets.push({ x: 9, y: 7.5, z: -6.6, color: '#ff5a4e' });
  }
  // 陽台
  const metal = std(0x3a3644, { roughness: 0.45, metalness: 0.6 });
  solid(-1.4, 4.3, -6.7, 1.4, 4.45, -4.3, std(0x6a6070));
  solid(-1.4, 4.45, -4.42, 1.4, 5.05, -4.3);
  mesh(new THREE.BoxGeometry(2.8, 0.05, 0.05), metal, 0, 5.05, -4.36);
  for (let x = -1.35; x <= 1.36; x += 0.15) mesh(new THREE.BoxGeometry(0.025, 0.6, 0.025), metal, x, 4.75, -4.36);
  for (const x of [-0.9, 0.9]) {
    mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 10), toon(0xb8643c), x, 4.6, -4.75);
    mesh(new THREE.IcosahedronGeometry(0.24, 0), toon(0x4f8a52, { flatShading: true }), x, 4.95, -4.75);
  }

  // ---------- 街景道具 ----------
  const pole = std(0x2a2832, { roughness: 0.5, metalness: 0.5 });
  const lampHeads = [];
  const lamp = (x, z, light) => {
    const s = z > 0 ? -1 : 1;
    mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8), pole, x, 2.75, z);
    mesh(new THREE.BoxGeometry(0.08, 0.08, 1.4), pole, x, 5.3, z + s * 0.7);
    mesh(new THREE.BoxGeometry(0.35, 0.12, 0.6), pole, x, 5.24, z + s * 1.35);
    mesh(new THREE.BoxGeometry(0.3, 0.03, 0.5), glow(0xffd9a0, 3), x, 5.17, z + s * 1.35, false);
    const cone = mesh(new THREE.ConeGeometry(1.25, 4.9, 20, 1, true), additive(0xffc98a, 0.03), x, 2.65, z + s * 1.35, false);
    cone.renderOrder = 3;
    const pool = flat(4, 4, additive(0xffb060, 0.22), x, z + s * 1.35, z + s * 1.35 > 3 || z + s * 1.35 < -3 ? 0.16 : 0.01);
    pool.material.map = POOL;
    if (light) { const l = new THREE.PointLight(0xffc27a, 9, 13, 1.5); l.position.set(x, 4.9, z + s * 1.35); scene.add(l); }
    cols.push(box(x - 0.12, 0, z - 0.12, x + 0.12, 5.3, z + 0.12));
    neonTargets.push({ x, y: 5.1, z: z + s * 1.35, color: '#ffc98a' });
    lampHeads.push(cone);
  };
  lamp(1.4, 6.8, true); lamp(-6.5, -6.4, true); lamp(-16.5, 6.8); lamp(15.5, 6.8); lamp(-28, -6.4); lamp(30, -6.4); lamp(-36, 6.8);

  // 紅綠燈：車道是紅燈，行人是綠燈
  {
    mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 8), pole, -2.6, 2.15, 3.4);
    mesh(new THREE.BoxGeometry(0.34, 0.95, 0.34), pole, -2.6, 3.9, 3.4);
    mesh(new THREE.SphereGeometry(0.11, 10, 8), glow(0xff2a2a, 4), -2.78, 4.17, 3.4, false);
    mesh(new THREE.SphereGeometry(0.11, 10, 8), std(0x332222), -2.78, 3.9, 3.4, false);
    mesh(new THREE.SphereGeometry(0.11, 10, 8), std(0x223322), -2.78, 3.63, 3.4, false);
    neonTargets.push({ x: -2.78, y: 4.17, z: 3.4, color: '#ff2a2a' });
    mesh(new THREE.CylinderGeometry(0.07, 0.07, 3, 8), pole, 1.9, 1.65, -3.4);
    mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2), pole, 1.9, 2.9, -3.4);
    const man = canvasTex(64, 64, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#5dffa0'; g.beginPath(); g.arc(32, 14, 7, 0, 7); g.fill(); g.fillRect(26, 22, 12, 20); g.fillRect(22, 40, 8, 18); g.fillRect(36, 40, 8, 18); });
    mesh(new THREE.PlaneGeometry(0.32, 0.32), new THREE.MeshBasicMaterial({ map: man, color: new THREE.Color(3, 3, 3) }), 1.9, 2.9, -3.29, false);
    neonTargets.push({ x: 1.9, y: 2.9, z: -3.3, color: '#5dffa0' });
    cols.push(box(-2.7, 0, 3.3, -2.5, 4.4, 3.5), box(1.82, 0, -3.48, 1.98, 3.2, -3.32));
  }

  // 電線桿與電線
  const wireGeos = [];
  const sag = (a, b, s, out) => { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(V(0, -Math.sin(t * Math.PI) * s, 0))); } out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.018, 4)); };
  const polesX = [-38, -26, -14, -2.5, 10, 26, 38];
  for (const x of polesX) {
    mesh(new THREE.CylinderGeometry(0.13, 0.17, 9, 8), std(0x6d6a72), x, 4.5, -6.35);
    mesh(new THREE.BoxGeometry(0.12, 0.12, 1.6), std(0x4a4650), x, 8.4, -6.35);
    cols.push(box(x - 0.18, 0, -6.53, x + 0.18, 9, -6.17));
  }
  for (let i = 0; i < polesX.length - 1; i++) {
    for (const [dz, y] of [[-0.6, 8.45], [0, 8.45], [0.6, 8.45], [0, 7.4]]) sag(V(polesX[i], y, -6.35 + dz), V(polesX[i + 1], y, -6.35 + dz), 0.55, wireGeos);
  }
  for (const x of [-26, -2.5, 26]) sag(V(x, 8.3, -6.35), V(x + 3, 9.2, 7.3), 0.7, wireGeos);
  mesh(mergeGeometries(wireGeos), std(0x1a1820, { roughness: 0.6 }), 0, 0, 0, false);

  // 機車
  const scooter = (x, z, rot, color) => {
    const g = new THREE.Group();
    const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
    const body = std(color, { roughness: 0.35, metalness: 0.2 }), dark = std(0x1a1a20, { roughness: 0.6 });
    for (const pz of [-0.6, 0.6]) add(new THREE.TorusGeometry(0.2, 0.07, 8, 16), dark, 0, 0.27, pz).rotation.y = Math.PI / 2;
    add(new RoundedBoxGeometry(0.4, 0.38, 1.0, 2, 0.12), body, 0, 0.55, -0.15);
    add(new RoundedBoxGeometry(0.34, 0.12, 0.6, 2, 0.05), dark, 0, 0.8, -0.25);
    add(new RoundedBoxGeometry(0.38, 0.7, 0.18, 2, 0.06), body, 0, 0.72, 0.52).rotation.x = -0.25;
    add(new THREE.BoxGeometry(0.62, 0.05, 0.05), dark, 0, 1.08, 0.48);
    add(new THREE.BoxGeometry(0.14, 0.08, 0.04), glow(0xfff4d6, 1.5), 0, 0.86, 0.62);
    g.position.set(x, 0.15, z); g.rotation.y = rot;
    scene.add(g);
    cols.push(box(x - 0.45, 0.15, z - 0.45, x + 0.45, 1.05, z + 0.45));
  };
  [[9.5, 6.3], [10.5, 6.3], [11.5, 6.3], [12.5, 6.3], [-19, -5.9], [-18, -5.9], [-17, -5.9], [28, 6.3], [29, 6.3]].forEach(([x, z], i) => scooter(x, z, z > 0 ? Math.PI + rand(-0.15, 0.15) : rand(-0.15, 0.15), ['#d94b4b', '#e8e2d6', '#3b6fb6', '#2f2f36', '#7fbf9a'][i % 5]));

  // ---------- 行道樹 ----------
  const leafMats = [toon(0x2f6b55, { flatShading: true }), toon(0x3d7d5a, { flatShading: true }), toon(0x285d52, { flatShading: true })];
  const trunkMat = toon(0x5a3d2e);
  const things = [];
  const makeTree = (x, z, s = 1) => {
    const g = new THREE.Group();
    const y = groundY(z);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 2.6 * s, 7), trunkMat);
    t.position.y = 1.3 * s; t.castShadow = true; g.add(t);
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(0.7, 1.05) * s, 0), leafMats[i % 3]);
      b.position.set(rand(-0.6, 0.6) * s, (2.7 + rand(0, 1.1)) * s, rand(-0.6, 0.6) * s);
      b.rotation.set(rand(0, 3), rand(0, 3), 0);
      b.castShadow = true;
      g.add(b);
    }
    g.position.set(x, y, z);
    scene.add(g);
    const col = box(x - 0.25 * s, y, z - 0.25 * s, x + 0.25 * s, y + 2.4 * s, z + 0.25 * s);
    cols.push(col);
    return { g, col };
  };
  for (const [x, z] of [[-3.6, 6.2], [14.5, 6.4], [-13, -5.6], [14, -5.6], [-24, 6.4], [24, 6.4], [-33, -5.6], [34, -5.6]]) makeTree(x, z, rand(0.95, 1.15));

  // ---------- 公車亭 ----------
  {
    const frame = std(0x4b5a6b, { roughness: 0.4, metalness: 0.5 });
    for (const [x, z] of [[-10.9, 4.3], [-7.1, 4.3], [-10.9, 6.5], [-7.1, 6.5]]) solid(x - 0.06, 0, z - 0.06, x + 0.06, 2.48, z + 0.06, frame);
    solid(-11.1, 2.48, 4.1, -6.9, 2.6, 6.7, frame);
    mesh(new THREE.BoxGeometry(4, 2.3, 0.04), new THREE.MeshStandardMaterial({ color: 0x9fc4e0, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.3 }), -9, 1.32, 6.5, false);
    cols.push(box(-11, 0.15, 6.45, -7, 2.48, 6.55));
    solid(-10.4, 0.15, 5.8, -7.6, 0.55, 6.3, std(0x6b4f3a));
  }
  const shelterSign = mesh(new THREE.PlaneGeometry(2.4, 0.62), new THREE.MeshBasicMaterial({ map: signTex('候車亭', '#ffffff', true, '#20406a'), color: new THREE.Color(1.5, 1.5, 1.5) }), -9, 2.95, 4.08, false);
  shelterSign.rotation.y = Math.PI;
  mesh(new THREE.BoxGeometry(2.5, 0.7, 0.06), std(0x20406a), -9, 2.95, 4.12, false);

  // ---------- 凝結的雨 ----------
  const N = quality.mobile ? 1800 : 2800;
  const rain = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 3), new THREE.MeshBasicMaterial({ color: 0xc9dcff, transparent: true, opacity: 0.38, depthWrite: false }), N);
  rain.frustumCulled = false;
  const rx = new Float32Array(N), ry = new Float32Array(N), rz = new Float32Array(N), r0 = new Float32Array(N * 3), rAlive = new Uint8Array(N);
  for (let i = 0; i < N; i++) { r0[i * 3] = rand(-32, 32); r0[i * 3 + 1] = rand(0.3, 17); r0[i * 3 + 2] = rand(-9, 9.5); }
  const dm = new THREE.Matrix4(), dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.1)), dsOn = V(1, 1, 1), dsOff = V(0, 0, 0), dp = V();
  const setDrop = i => { dp.set(rx[i], ry[i], rz[i]); dm.compose(dp, dq, rAlive[i] ? dsOn : dsOff); rain.setMatrixAt(i, dm); };
  const resetRain = () => { for (let i = 0; i < N; i++) { rx[i] = r0[i * 3]; ry[i] = r0[i * 3 + 1]; rz[i] = r0[i * 3 + 2]; rAlive[i] = 1; setDrop(i); } rain.instanceMatrix.needsUpdate = true; };
  scene.add(rain);
  {
    const crowns = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.022, 0.03, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xd6e6ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), 220);
    for (let i = 0; i < 220; i++) { const z = rand(-6.5, 7); dm.compose(V(rand(-24, 24), groundY(z) + 0.015, z), new THREE.Quaternion(), V(1, 1, 1).multiplyScalar(rand(0.6, 1.2))); crowns.setMatrixAt(i, dm); }
    scene.add(crowns);
  }

  // ---------- 凝結的閃電 ----------
  const boltNodes = [];
  for (let i = 0; i < 10; i++) boltNodes.push(V(20.4 + (i % 2 ? 0.9 : -0.6) + i * 0.15, 3.1 + i * 1.1, -5 + (i % 2 ? -0.7 : 0.6)));
  const boltCols = boltNodes.map(n => solid(n.x - 0.42, n.y - 0.14, n.z - 0.42, n.x + 0.42, n.y, n.z + 0.42));
  const bolt = new THREE.Group();
  {
    const pts = [V(20, 4.6, -5), ...boltNodes, V(23, 18, -3), V(21.5, 22, -6), V(24, 27, -4), V(22, 34, -5)];
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(path, 200, 0.06, 6, false), glow(0xf6f0ff, 5)));
    const halo = new THREE.Mesh(new THREE.TubeGeometry(path, 200, 0.3, 8, false), additive(0x9d84ff, 0.18));
    halo.renderOrder = 3;
    bolt.add(halo);
    for (const [a, b] of [[3, V(19, 7.5, -2.5)], [6, V(23.8, 9.2, -3.2)], [12, V(26, 20, -6)]]) {
      const p = pts[a];
      bolt.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(p, b), 8, 0.035, 5), glow(0xe8e0ff, 4)));
    }
    for (const n of boltNodes) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), additive(0xb6a8ff, 0.35));
      disc.position.set(n.x, n.y - 0.02, n.z);
      bolt.add(disc);
    }
    const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 6, 4), glow(0xd8f2ff, 1.6), 140);
    for (let i = 0; i < 140; i++) { const n = boltNodes[i % 10]; dm.makeTranslation(n.x + rand(-0.4, 0.4), n.y + rand(-0.1, 0.2), n.z + rand(-0.4, 0.4)); drops.setMatrixAt(i, dm); }
    bolt.add(drops);
  }
  scene.add(bolt);
  const boltLight = new THREE.PointLight(0xb9a6ff, 30, 24, 1.4);
  boltLight.position.set(21, 9, -5);
  scene.add(boltLight);
  mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8), pole, 20, 2.35, -5);
  neonTargets.push({ x: 21, y: 8, z: -5, color: '#b9a6ff' });

  // ---------- 凝結的鳥 ----------
  const birdMat = toon(0x3e3a55), beakMat = toon(0xe8a23a);
  const birds = [];
  const bird = (x, y, z, rot, sit) => {
    const g = new THREE.Group();
    const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); g.add(m); return m; };
    add(new THREE.SphereGeometry(0.18, 10, 8), birdMat, 0, 0, 0).scale.set(1.6, 0.8, 0.9);
    add(new THREE.SphereGeometry(0.1, 8, 6), birdMat, 0.26, 0.08, 0);
    add(new THREE.ConeGeometry(0.035, 0.12, 5), beakMat, 0.38, 0.07, 0).rotation.z = -Math.PI / 2;
    if (!sit) for (const s of [-1, 1]) { const w = add(new THREE.BoxGeometry(0.38, 0.025, 0.62), birdMat, -0.04, 0.12, s * 0.34); w.rotation.x = s * 0.7; }
    g.rotation.y = rot;
    scene.add(g);
    const b = { g, bx: x, by: y, bz: z, x, y, z, dir: V(Math.cos(rot), 0, -Math.sin(rot)), sit };
    birds.push(b);
    return b;
  };
  const placeBird = b => b.g.position.set(b.x, b.y, b.z);
  for (let i = 0; i < 12; i++) bird(rand(-14, 16), rand(6.5, 13), rand(-4, 5), rand(0, 6), false);
  const wireY = x => { const i = polesX.findIndex((a, k) => x >= a && x <= polesX[k + 1]); const t = (x - polesX[i]) / (polesX[i + 1] - polesX[i]); return 8.45 - Math.sin(t * Math.PI) * 0.55; };
  for (const x of [-22, -20.5, -9, -7.8, 4, 5.3, 31]) bird(x, wireY(x) + 0.13, -6.35, Math.PI / 2, true);

  // ---------- 凝結的話 ----------
  const glyphs = [], sentences = [];
  const sentence = (key, layout, opt = {}) => {
    const sp = SPEECH[key], chars = [...sp.text];
    const s = { key, who: sp.who, text: sp.text, note: sp.note, glyphs: [], center: V(), r: opt.r ?? 3.2 };
    chars.forEach((ch, i) => {
      const [x, y, z, size = opt.size ?? 0.75] = layout[i];
      const m = speechBlock(ch, sp.color, size, opt.intensity);
      m.position.set(x, y, z);
      if (opt.tilt) m.rotation.set(rand(-opt.tilt, opt.tilt), rand(-0.6, 0.6), rand(-opt.tilt, opt.tilt));
      else m.rotation.y = rand(-0.25, 0.25);
      scene.add(m);
      const hs = size / 2;
      const col = box(x - hs, y - hs, z - hs, x + hs, y + hs, z + hs, opt.bounce ? { bounce: opt.bounce } : {});
      cols.push(col);
      const gl = { ch, m, col, s, color: sp.color, base: V(x, y, z), size, rot: m.rotation.clone(), alive: true, fade: 0, sq: 0 };
      glyphs.push(gl); s.glyphs.push(gl);
      s.center.add(gl.base);
    });
    s.center.divideScalar(chars.length);
    // 話從說話的人嘴裡出來：一條細細的光帶連到每個字
    if (opt.from) {
      const col = new THREE.Color(sp.color).multiplyScalar(1.7);
      const curve = new THREE.CatmullRomCurve3([opt.from, ...s.glyphs.map(g => g.base)], false, 'centripetal');
      const n = 24 * s.glyphs.length;
      const core = new THREE.Mesh(new THREE.TubeGeometry(curve, n, 0.018, 5), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, depthWrite: false }));
      const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, n, 0.075, 8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.ribbon = [core.material, halo.material];
      scene.add(core, halo);
      // 嘴邊的聲波
      const tan = curve.getTangent(0);
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07 + i * 0.05, 0.008, 6, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6 - i * 0.15, depthWrite: false }));
        ring.position.copy(curve.getPoint(0.012 + i * 0.012));
        ring.lookAt(ring.position.clone().add(tan));
        scene.add(ring);
        s.ribbon.push(ring.material);
      }
      for (const m of s.ribbon) m.userData.o = m.opacity;
    }
    sentences.push(s);
    return s;
  };
  sentence('you', [[2.75, 2.25, 5.1, 0.62], [1.95, 2.35, 4.75, 0.62], [1.3, 2.4, 4.5, 0.5]], { r: 3.4, from: V(4.25, 1.6, 5.7) });
  sentence('oldman', [[-4.1, 0.55, 5.6], [-4.9, 1.3, 4.7], [-5.9, 2.0, 5.4], [-6.75, 2.6, 4.6], [-7.7, 3.6, 3.5], [-8.8, 4.3, 3.2], [-10.0, 5.0, 3.6]], { r: 4, from: V(-4.97, 1.42, 6.3) });
  sentence('kid', [[18.2, 0.75, -4.3, 1.2]], { bounce: 12.5, r: 3, intensity: 2.6, from: V(16.95, 0.87, -5.42) });
  sentence('couple', [[-6.9, 0.6, -3.9], [-5.9, 1.4, -4.9], [-4.8, 2.2, -4.1], [-3.7, 3.0, -5.0], [-2.6, 3.8, -4.3], [-1.2, 5.9, -3.5]], { tilt: 0.3, r: 4, from: V(-8.42, 1.3, -4.42) });
  sentence('driver', [[-11.0, 3.2, 1.0, 0.55], [-10.3, 3.35, 1.3, 0.55], [-9.6, 3.5, 1.6, 0.55], [-8.9, 3.65, 1.9, 0.55]], { r: 3.6, intensity: 1.5, from: V(-12.3, 1.75, 1.05) });
  const glyphOf = ch => glyphs.find(g => g.ch === ch);
  // 窗口飄出來的話（遠景）
  const crowd = [];
  for (let i = 0; i < 16; i++) {
    const text = CROWD[i % CROWD.length], north = i % 2 === 0;
    const sp = phraseSprite(text, mix(['#ffe6b8', '#bfe0ff', '#ffc8e6', '#d8ffd8'][i % 4], '#ffffff', 0.2), ['#ffb84a', '#6aa8ff', '#ff7fc8', '#7fffa8'][i % 4], rand(0.45, 0.75), rand(0.45, 0.75));
    sp.position.set(rand(-40, 40), rand(4.5, 15), north ? rand(-6.3, -5.2) : rand(5.8, 6.9));
    if (Math.abs(sp.position.x - 21) < 4) sp.position.x += 9;
    scene.add(sp);
    crowd.push({ sp, o: sp.material.opacity });
  }

  // ---------- 卡車 ----------
  const truck = new THREE.Group();
  const headLight = new THREE.PointLight(0xfff0c8, 14, 16, 1.5);
  {
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; truck.add(m); return m; };
    const white = std(0xe6e4ec, { roughness: 0.45 }), blue = std(0x2b5bc2, { roughness: 0.35, metalness: 0.2 }), dark = std(0x18171e, { roughness: 0.7 });
    add(new RoundedBoxGeometry(3.3, 2.75, 2.4, 2, 0.08), white, -0.85, 1.78, 0);
    add(new THREE.BoxGeometry(3.32, 0.3, 2.42), blue, -0.85, 1.2, 0);
    add(new RoundedBoxGeometry(1.7, 2.15, 2.3, 2, 0.14), blue, 1.65, 1.45, 0);
    add(new THREE.BoxGeometry(0.04, 0.85, 2.0), new THREE.MeshStandardMaterial({ color: 0x0b1222, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.45 }), 2.51, 1.98, 0);
    for (const z of [-1.16, 1.16]) add(new THREE.BoxGeometry(0.8, 0.6, 0.02), new THREE.MeshStandardMaterial({ color: 0x0b1222, roughness: 0.05, metalness: 0.5 }), 1.9, 1.98, z);
    for (const z of [-0.82, 0.82]) add(new THREE.BoxGeometry(0.06, 0.22, 0.42), glow(0xfff3d0, 6), 2.52, 0.78, z);
    add(new THREE.BoxGeometry(0.2, 0.25, 2.3), dark, 2.5, 0.48, 0);
    for (const x of [-1.8, 0.2, 1.7]) for (const z of [-1.15, 1.15]) add(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16), dark, x, 0.42, z).rotation.x = Math.PI / 2;
    for (const z of [-0.82, 0.82]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 7, 18, 1, true), additive(0xfff0c8, 0.07));
      beam.rotation.z = Math.PI / 2;
      beam.position.set(2.5 + 3.5, 0.75, z);
      beam.renderOrder = 3;
      truck.add(beam);
    }
    headLight.position.set(3.4, 0.9, 0);
    truck.add(headLight);
  }
  truck.position.z = LANE;
  scene.add(truck);
  const truckCol = box(0, 0, 0, 0, 0, 0);
  cols.push(truckCol);

  // ---------- 角色 ----------
  const heroP = makeChar({ hairStyle: 'short', eyeStyle: 'boy', mouth: 'flat', ahoge: false, collar: null, tie: null, hood: true, hair: 0x3a2a24, eye: 0x3a3050, top: 0x343a58, cloak: 0x2f7f86, scarf: 0xff8f6b, pants: 0x2c2c3a, shoe: 0x2a2020 });
  const hero = new Actor(heroP);
  scene.add(hero.root);
  const xzP = makeChar({ hair: 0x2a2240, hairStyle: 'long', eye: 0x8a52c8, top: 0xf2f4fb, collar: 0xb8322f, tie: 0xf1b43c, skirt: 0xb8322f, ribbon: 0xf1b43c, mouth: 'open' });
  xzP.group.scale.setScalar(0.95);
  const xz = new Actor(xzP);
  scene.add(xz.root);
  const heroineP = makeChar({ hair: 0x6b4030, hairStyle: 'bob', eye: 0xc07a2a, top: 0x2a3560, collar: 0x1d2548, tie: 0xf2c14e, skirt: 0x2a3558, sock: 0x1e2236, clip: 0xf2c14e, earphones: true, ahoge: false });
  const umbrella = new THREE.Group();
  const canopyMat = toon(0xf6c33b, { side: THREE.DoubleSide, emissive: 0xffb020, emissiveIntensity: 0 });
  {
    umbrella.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 6), toon(0x3a2a22)));
    const can = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.36, 16, 1, true), canopyMat);
    can.position.y = 0.4; can.castShadow = true;
    umbrella.add(can);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), toon(0x3a2a22));
      tip.position.set(Math.cos(a) * 0.82, 0.22, Math.sin(a) * 0.82);
      umbrella.add(tip);
    }
    umbrella.position.set(0.24, 1.98, 0.18);
    umbrella.rotation.set(0.12, 0, -0.15);
    heroineP.armR.rotation.set(-2.45, 0, 0.25);
  }
  const heroine = new Actor(heroineP);
  heroine.root.add(umbrella);
  const girlLight = new THREE.PointLight(0xffd27a, 0, 9, 1.4);
  girlLight.position.set(0, 2.5, 0);
  heroine.root.add(girlLight);
  heroine.root.rotation.y = Math.PI;
  scene.add(heroine.root);
  // 凝住的路人
  const npc = (o, x, z, rot, pose) => {
    const c = makeChar({ simple: true, outline: false, ring: false, ahoge: false, collar: null, tie: null, mouth: 'open', ...o });
    c.group.position.set(x, groundY(z), z);
    c.group.rotation.y = rot;
    pose(c);
    scene.add(c.group);
    return c;
  };
  npc({ hairStyle: 'short', eyeStyle: 'simple', hair: 0xc8c8cc, top: 0x7a6a50, pants: 0x45454f }, -5.0, 6.4, Math.PI - 0.3, c => { c.armL.rotation.set(0.35, 0, -0.15); c.armR.rotation.set(0.35, 0, 0.15); c.head.rotation.x = -0.15; });
  cols.push(box(-5.3, 0.15, 6.1, -4.7, 1.9, 6.7));
  const kid = npc({ hairStyle: 'short', eyeStyle: 'simple', hair: 0x2a2020, top: 0xf2c94c, pants: 0x3a5a8a }, 16.9, -5.4, Math.PI / 2 + 0.3, c => { c.armL.rotation.set(-2.7, 0, -0.3); c.armR.rotation.set(-2.7, 0, 0.3); c.head.rotation.x = -0.45; });
  kid.group.scale.setScalar(0.62);
  // 對著手機吵架的女生（她說的「你根本就不懂」凝成往陽台的階梯）
  const phoneP = npc({ hairStyle: 'bob', eyeStyle: 'girl', hair: 0x4a2430, top: 0xc84a5a, skirt: 0x2a2a3a }, 0, 0, 0, c => { c.armR.rotation.set(-2.2, 0, 0.5); c.head.rotation.x = 0.1; });
  scene.remove(phoneP.group);
  const phoneGirl = new Actor(phoneP);
  phoneGirl.root.position.set(-8.6, groundY(-4.4), -4.4);
  phoneGirl.root.rotation.y = Math.PI / 2 + 0.15;
  scene.add(phoneGirl.root);
  const phoneMesh = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.15, 0.012), new THREE.MeshStandardMaterial({ color: 0x1b2230, emissive: 0x8ad0ff, emissiveIntensity: 1.6, roughness: 0.3 }));
  phoneMesh.visible = false;
  scene.add(phoneMesh);
  cols.push(box(-8.9, 0.15, -4.7, -8.3, 1.9, -4.1));
  const driver = npc({ hairStyle: 'short', eyeStyle: 'boy', hair: 0x2a2a2a, top: 0x5a7a4a, pants: 0x333338, mouth: 'open' }, 0, 0, Math.PI / 2, c => { c.armR.rotation.set(-2.6, 0, -0.5); c.head.rotation.y = 0.5; });
  scene.remove(driver.group);
  driver.group.position.set(1.6, 0.35, -0.45);
  truck.add(driver.group);
  {
    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.07), glow(0x9ad7ff, 2));
    phone.position.set(-0.18, -0.02, 0.06);
    driver.head.add(phone);
  }

  // 花盆
  const potG = new THREE.Group();
  potG.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 10), toon(0xb8643c)));
  {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), toon(0x4f8a52, { flatShading: true }));
    leaf.position.y = 0.3;
    potG.add(leaf);
  }
  potG.rotation.z = 0.5;
  potG.traverse(m => { m.castShadow = true; });
  scene.add(potG);
  const shards = new THREE.Group();
  scene.add(shards);

  // ---------- 可以讀取的東西 ----------
  const BADGE = new Map();
  const badgeTex = (ch, color) => {
    const key = ch + color;
    if (!BADGE.has(key)) BADGE.set(key, canvasTex(128, 128, g => {
      const gr = g.createRadialGradient(64, 64, 10, 64, 64, 62);
      gr.addColorStop(0, color); gr.addColorStop(0.62, color); gr.addColorStop(0.66, 'rgba(255,255,255,.95)'); gr.addColorStop(0.72, 'rgba(255,255,255,.0)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#2b1d14'; g.font = `700 54px ${GLYPH_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 68);
    }));
    return BADGE.get(key);
  };
  const badge = (ch, color = '#ffd27a') => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex(ch, color), sizeAttenuation: false, depthTest: false, transparent: true }));
    s.scale.setScalar(0.055);
    s.renderOrder = 10;
    scene.add(s);
    return s;
  };
  const addThing = (o, ch, color) => { o.cd = 0; if (ch) { o.badge = badge(ch, color); o.lift = o.lift ?? 1; } things.push(o); return o; };
  for (const [ch, give, rest] of [['晚', '日', '免'], ['晴', '日', '青'], ['你', '人', '尔'], ['根', '木', '艮'], ['本', '木', '一']]) {
    const gl = glyphOf(ch);
    addThing({ kind: 'read', gl, pos: gl.base, r: 1.9, give, rest, once: ch, text: `讀取「${ch}」裡的「${give}」`, lift: 0.75 }, give);
  }
  addThing({ kind: 'sign', pos: V(-9, 0.15, 3.7), r: 2.4, give: '亭', once: '亭', text: '讀取站牌上的「亭」', lift: 3.2 }, '亭');
  addThing({ kind: 'teach', pos: V(-5.4, 0, LANE), r: 2.2, teach: '停', once: '學停', text: '讀地上的「停」', lift: 0.6 }, '停', '#ff9a8a');
  // 閃電頂端旁邊，旅社的直立招牌「滿月」
  const moonSign = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.6, 0.9), [
    new THREE.MeshBasicMaterial({ map: signTex('滿月', '#fff1b8', false), color: new THREE.Color(2, 2, 2) }),
    new THREE.MeshBasicMaterial({ map: signTex('滿月', '#fff1b8', false), color: new THREE.Color(2, 2, 2) }),
    std(0x1a1622), std(0x1a1622), std(0x1a1622), std(0x1a1622),
  ]);
  moonSign.rotation.y = Math.PI / 2;
  moonSign.position.set(23.6, 13.3, -6.2);
  scene.add(moonSign);
  neonTargets.push({ x: 23.6, y: 13.3, z: -6.2, color: '#fff1b8' });
  addThing({ kind: 'moonsign', pos: V(23.2, 12.6, -6.0), r: 1.9, give: '月', once: '月', text: '讀取招牌「滿月」的「月」', lift: 1.6 }, '月', '#fff3c0');
  const diaries = [V(-9.3, 3.05, 5.6), V(0.7, 4.95, -5.8), boltNodes[8].clone().add(V(0, 0.5, 0))].map((p, i) => {
    const m = mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshBasicMaterial({ map: PAPER, side: THREE.DoubleSide, color: new THREE.Color(1.3, 1.3, 1.3) }), p.x, p.y, p.z, false);
    return addThing({ kind: 'diary', pos: p, r: 1.7, i, m, once: '日記' + i, text: '撿起晚晴的日記', lift: 0.7 }, '記', '#ffe2ef');
  });

  // ---------- 狀態 ----------
  const P = { p: V(4.4, 0.15, 5.7), v: V(), r: 0.3, h: 1.65, onGround: false, face: -Math.PI / 2, phase: 0 };
  const G = { p: V(5.4, 0.15, 6.4), v: V(), r: 0.26, h: 1.55, onGround: false, face: -Math.PI / 2, phase: 0, stuck: 0, last: V() };
  const safe = P.p.clone();
  input.yaw = Math.PI / 2 + 0.28; input.pitch = 0.2; input.dist = 6;
  const S = { inv: [], sel: [], known: new Set(['休', '林', '明']), learned: [], read: new Set(), spent: [], words: [], diary: 0, hint: 0 };
  const W = { objs: [] };
  const found = new Set((store(SOL_KEY) || []).filter(id => SOLS.some(s => s.id === id)));
  let mode = 'intro', charges = CHARGES, finalT = 0, endT = 0, simAcc = 0, maxDt = 0.033;
  const zone = { on: false, t: 0, c: V(), act: null, drops: [] };
  const zoneMesh = mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), 0, 0, 0, false);
  const zoneRing = mesh(new THREE.RingGeometry(0.97, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.6), transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0, false);
  zoneRing.rotation.x = -Math.PI / 2;
  zoneMesh.visible = zoneRing.visible = false;

  const tagG = new Bubble(hud, 'tag'), tagT = new Bubble(hud, 'tag'), tagP = new Bubble(hud, 'tag');

  // ---------- 小篆的預知：晚晴會走的路、卡車會開到哪裡、在哪裡出事 ----------
  const FS_N = 80, fm = new THREE.Matrix4();
  const foot = new THREE.InstancedMesh(new THREE.CircleGeometry(0.08, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.7, 0.5), transparent: true, opacity: 0.95, depthWrite: false }), FS_N);
  foot.frustumCulled = false; foot.renderOrder = 2;
  scene.add(foot);
  const reach = mesh(new THREE.PlaneGeometry(1, 2.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.17, depthWrite: false, blending: THREE.AdditiveBlending }), 0, 0.03, LANE, false);
  const reachEdge = mesh(new THREE.PlaneGeometry(0.14, 2.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 0.4), transparent: true, opacity: 0.85, depthWrite: false }), 0, 0.035, LANE, false);
  const hitRing = mesh(new THREE.RingGeometry(0.42, 0.56, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.45, 0.35), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }), 0, 0.04, 0, false);
  const okRing = mesh(new THREE.RingGeometry(0.42, 0.52, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 1.2), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }), 0, 0.04, 0, false);
  const tagHit = new Bubble(hud, 'tag warn'), tagOk = new Bubble(hud, 'tag ok');
  let FS = null;
  function drawForesight(show, time) {
    foot.visible = reach.visible = reachEdge.visible = show;
    hitRing.visible = okRing.visible = false;
    if (!show) { tagHit.el.classList.remove('on'); tagOk.el.classList.remove('on'); tagHit.update(0, V(), cam, size); tagOk.update(0, V(), cam, size); return; }
    FS = foresee();
    let n = 0, carry = 0.32;
    for (let i = 1; i < FS.path.length; i++) {
      const [ax, az] = FS.path[i - 1], [bx, bz] = FS.path[i], L = Math.hypot(bx - ax, bz - az);
      let d = carry;
      while (d <= L && n < FS_N) {
        const k = L > 0 ? d / L : 0, x = ax + (bx - ax) * k, z = az + (bz - az) * k;
        fm.makeTranslation(x + (n % 2 ? 0.1 : -0.1), groundY(z) + 0.025, z);
        foot.setMatrixAt(n++, fm);
        d += 0.32;
      }
      carry = d - L;
    }
    foot.count = n;
    foot.instanceMatrix.needsUpdate = true;
    const a = W.truck.front, b = Math.max(a + 0.01, FS.truckEnd);
    reach.position.x = (a + b) / 2; reach.scale.x = b - a;
    reachEdge.position.x = b;
    const pulse = 1 + Math.sin(time * 5) * 0.08;
    if (FS.hit) {
      const { x, z, t, kind } = FS.hit;
      hitRing.visible = true;
      hitRing.position.set(x, groundY(z) + 0.04, z);
      hitRing.scale.setScalar(pulse);
      tagHit.el.textContent = `預知 17:03:0${Math.min(5, Math.floor(t))}　${kind === 'truck' ? '卡車撞上她' : '花盆砸到她'}`;
      tagHit.el.classList.add('on');
      tagHit.update(0, V(x, groundY(z) + 0.6, z), cam, size);
      tagOk.el.classList.remove('on'); tagOk.update(0, V(), cam, size);
    } else {
      const [x, z] = FS.path[FS.path.length - 1];
      okRing.visible = true;
      okRing.position.set(x, groundY(z) + 0.04, z);
      okRing.scale.setScalar(pulse);
      tagOk.el.textContent = FS.stopped ? '預知：她會停在這裡' : '預知：她會平安走過';
      tagOk.el.classList.add('on');
      tagOk.update(0, V(x, groundY(z) + 0.6, z), cam, size);
      tagHit.el.classList.remove('on'); tagHit.update(0, V(), cam, size);
    }
  }
  const HINTS = {
    pass: '卡車要是早幾秒開過路口，她就安全了。走到卡車旁邊，按 F 局部解凍試試。',
    ahead: '如果她早一步過完馬路呢？在她身邊局部解凍一次就好——兩次的話，會撞上掉下來的花盆。',
    rest: '她走了一整天了。人＋木＝「休」，在她身邊念。「你」裡有人，「根」「本」裡有木。',
    stop: '擋住她要走的路，她就會停下來。站在她前面，念「林」（木＋木）。',
    brake: '卡車前面要是有東西，司機就會煞車。先讀地上的「停」，再拿 人＋亭（站牌上有亭），站在車道上念。',
    seen: '司機在雨裡看不見她。日＋月＝「明」，在她身邊念。「月」在閃電頂端的招牌「滿月」裡，踩小孩的「哇」彈上去。',
  };
  function hint() {
    const left = ['pass', 'ahead', 'rest', 'stop', 'brake', 'seen'].filter(id => !found.has(id));
    if (!left.length) { say(S.diary < 3 ? '六種方法都找到了！還有晚晴的日記沒撿到喔。' : '全部都找到了。謝謝你……陪我停在這三秒裡。', 4); return; }
    say(HINTS[left[S.hint++ % left.length]], 6);
  }
  const bubble = new Bubble(hud);
  const say = (t, d) => bubble.say(t, d);
  const toastEl = $('toast');
  let toastT = 0;
  const toast = t => { toastEl.textContent = t; toastEl.classList.add('on'); toastT = 2.6; };

  // ---------- 介面 ----------
  function syncHud() {
    $('charges').textContent = '◆'.repeat(charges) + '◇'.repeat(CHARGES - charges);
    $('word').textContent = S.words.length ? S.words.map(w => `「${w}」`).join('') : '還沒念';
    $('diary').textContent = `${S.diary} / 3`;
    $('sols').textContent = `${found.size} / ${SOLS.length}`;
    let g;
    if (mode === 'final') g = '時間恢復了……';
    else if (!S.inv.length && !S.read.size) g = '紅圈是小篆預知的意外。去讀發光的字，卡住就問小篆。';
    else if (!found.size) g = '讓晚晴平安走過路口。組好字、用完解凍，就按全城解凍。';
    else if (found.size < SOLS.length) g = `還有別的方法救她嗎？（解法 ${found.size} / ${SOLS.length}）`;
    else g = S.diary < 3 ? '六種解法都找到了。還有沒撿到的日記。' : '六種解法、三頁日記都找到了。';
    $('goal').textContent = g;
  }
  function renderDict() {
    $('dict').innerHTML = [...S.known].map(ch => {
      const r = recipeOf(ch);
      return `<li class="${S.learned.at(-1) === ch ? 'new' : ''}"><b>${ch}</b><span>${r.a}＋${r.b}</span><small>${r.note}</small></li>`;
    }).join('');
  }
  function renderInv() {
    $('inv').innerHTML = Array.from({ length: 8 }, (_, i) => {
      const ch = S.inv[i];
      return ch ? `<button class="tile ${S.sel.includes(i) ? 'sel' : ''}" data-i="${i}"><span>${ch}</span><small>${i + 1}</small></button>` : '<span class="tile empty"></span>';
    }).join('');
    const f = $('formula'), c = $('cast');
    c.disabled = true;
    if (S.sel.length === 2) {
      const [x, y] = S.sel.map(i => S.inv[i]);
      const r = recipeFor(x, y);
      if (!r) f.innerHTML = `${x}＋${y}＝<em>？</em>　合不起來`;
      else if (!S.known.has(r.r)) f.innerHTML = `${x}＋${y}＝<em>${r.r}</em>　小篆還不會念這個字`;
      else { f.innerHTML = `${x}＋${y}＝<em>${r.r}</em>　${r.note}`; c.disabled = false; }
    } else f.textContent = S.inv.length ? (S.sel.length ? '再選一個部首' : '點兩個部首來組字') : '讀到的部首會放在這裡';
  }
  root.querySelector('.inv').addEventListener('click', e => {
    const b = e.target.closest('[data-i]');
    if (b) { b.blur(); toggleSel(+b.dataset.i); }
  });
  const toggleSel = i => {
    if (i >= S.inv.length) return;
    const k = S.sel.indexOf(i);
    if (k >= 0) S.sel.splice(k, 1);
    else { if (S.sel.length === 2) S.sel.shift(); S.sel.push(i); }
    renderInv();
  };
  $('cast').addEventListener('click', e => { e.currentTarget.blur(); cast(); });

  // ---------- 動畫小工具 ----------
  const tweens = [];
  const tween = (dur, fn, done, delay = 0) => tweens.push({ t: -delay, dur, fn, done });
  const fly = (ch, color, from, to, dur, size, done) => {
    const m = speechBlock(ch, color, size, 3);
    m.position.copy(from);
    scene.add(m);
    tween(dur, k => {
      const e = k * k * (3 - 2 * k);
      m.position.lerpVectors(from, to, e);
      m.position.y += Math.sin(k * Math.PI) * 1.2;
      m.rotation.set(k * 4, k * 7, 0);
    }, () => { scene.remove(m); if (done) done(); });
  };
  const ahead = d => V(P.p.x + Math.sin(P.face) * d, 0, P.p.z + Math.cos(P.face) * d);
  const xzHand = () => V(G.p.x, G.p.y + 1.5, G.p.z);
  const girlPos = () => V(W.girl.x, W.girl.y, W.girl.z);

  function gain(ch, from) {
    if (S.inv.length >= 8) { toast('拿不下了：先用掉一些部首吧'); return false; }
    S.inv.push(ch);
    fly(ch, 0xffc35a, from, V(P.p.x, P.p.y + 2.1, P.p.z), 0.55, 0.36);
    toast(`＋「${ch}」`);
    renderInv(); syncHud();
    return true;
  }

  // ---------- 小篆念出來的字 ----------
  const addObstacle = (kind, x, z, hs, h, m) => {
    const y = groundY(z);
    const o = { kind, x, z, y, hs, h, m, col: box(x - hs, y, z - hs, x + hs, y + h, z + hs) };
    cols.push(o.col);
    W.objs.push(o);
    return o;
  };
  const placeOk = (x, z, hs) => {
    const g = W.girl, t = W.truck;
    if (Math.hypot(x - g.x, z - g.z) < hs + 0.4) return '會壓到晚晴';
    if (Math.abs(z - LANE) < 1.2 + hs && x + hs > t.front - 5 && x - hs < t.front) return '會壓到卡車';
    if (Math.abs(x - P.p.x) < hs + 0.3 && Math.abs(z - P.p.z) < hs + 0.3) return '會壓到你';
    return null;
  };
  const EFFECT = {
    停() {
      const t = ahead(2.3), x = clamp(t.x, -40, 40), z = clamp(t.z, -6.2, 6.7);
      const bad = placeOk(x, z, 0.8);
      if (bad) { say(`這裡放不下……${bad}。`); return false; }
      const m = speechBlock('停', 0xff3b2f, 1.6, 2.8);
      const y = groundY(z);
      scene.add(m);
      const o = addObstacle('停', x, z, 0.8, 1.6, m);
      o.col.off = true;
      tween(0.5, k => { m.position.set(x, y + 0.8 + (1 - k * k) * 7, z); m.rotation.y = (1 - k) * 3; }, () => { o.col.off = false; shake = 0.35; }, 0.35);
      m.position.set(x, y + 7.8, z);
      say('「停」！', 2.2);
      return true;
    },
    林() {
      const t = ahead(2.4), made = [], rx = Math.cos(P.face), rz = -Math.sin(P.face);
      for (let i = -1; i <= 1; i++) {
        const x = clamp(t.x + rx * i * 1.1, -40, 40), z = clamp(t.z + rz * i * 1.1, -6.2, 6.7);
        if (placeOk(x, z, 0.35)) continue;
        const tr = makeTree(x, z, 1.05);
        cols.splice(cols.indexOf(tr.col), 1);
        tr.g.scale.setScalar(0.01);
        tween(0.6, k => tr.g.scale.setScalar(Math.max(0.01, k * (2 - k))), null, 0.3 + (i + 1) * 0.12);
        made.push(addObstacle('林', x, z, 0.35, 2.6, tr.g));
      }
      if (!made.length) { say('這裡長不出樹……'); return false; }
      say('「林」！樹長出來了。', 2.4);
      return true;
    },
    明() {
      if (P.p.distanceTo(girlPos()) > 7) { say('「明」要念給需要被看見的人……靠近晚晴一點。'); return false; }
      W.girl.lit = true;
      fly('明', 0xfff0b0, xzHand(), V(W.girl.x, 2.6, W.girl.z), 0.8, 0.5, () => { tween(0.8, k => { canopyMat.emissiveIntensity = k * 1.6; girlLight.intensity = k * 9; }); });
      say('「明」！讓大家都看得見妳。', 3);
      return true;
    },
    休() {
      if (P.p.distanceTo(girlPos()) > 6) { say('「休」……要在晚晴身邊念，她才聽得到。'); return false; }
      W.girl.rest = true;
      fly('休', 0x9fe6b0, xzHand(), V(W.girl.x, 2.4, W.girl.z), 0.8, 0.5);
      say('「休」。走累了，就在路邊歇一下吧。', 3);
      return true;
    },
  };
  let shake = 0, castT = 0;
  function cast() {
    if (mode !== 'play' || S.sel.length !== 2) return;
    const [x, y] = S.sel.map(i => S.inv[i]);
    const r = recipeFor(x, y);
    if (!r) { say('嗯……這兩個字合不起來。'); return; }
    if (!S.known.has(r.r)) { say(`「${r.r}」……這個字我還不會念。`); return; }
    if (EFFECT[r.r]() === false) return;
    S.words.push(r.r);
    S.spent.push(x, y);
    S.inv = S.inv.filter((_, i) => !S.sel.includes(i));
    S.sel = [];
    castT = 1.3;
    renderInv(); syncHud();
  }

  // ---------- 讀取 ----------
  function interact(t) {
    if (t.cd > 0) return;
    t.cd = 0.8;
    if (t.kind === 'diary') {
      S.read.add(t.once); S.diary++;
      t.m.visible = false; t.badge.visible = false;
      $('nk').textContent = `晚晴的日記　${t.i + 1} / 3`;
      $('nt').textContent = DIARY[t.i];
      $('note').classList.add('on');
      mode = 'note';
      syncHud();
      return;
    }
    if (t.kind === 'teach') {
      if (S.known.has(t.teach)) return;
      S.known.add(t.teach); S.learned.push(t.teach); S.read.add(t.once);
      renderDict(); renderInv();
      $('dict').closest('details').open = true;
      say('「停」……人走到亭子下面，就停下來了。我記住了！', 3.6);
      toast('小篆學會了「停」＝人＋亭');
      return;
    }
    if (!gain(t.give, V(t.pos.x, t.pos.y + (t.lift ?? 1), t.pos.z))) return;
    if (t.once) S.read.add(t.once);
    if (t.kind === 'read') { t.gl.m.material = speechMaterial(t.rest, t.gl.color); }
    if (t.kind === 'sign') shelterSign.material.map = signTex('候車　', '#ffffff', true, '#20406a');
    if (t.kind === 'moonsign') {
      moonSign.material[0].map = moonSign.material[1].map = signTex('滿　', '#fff1b8', false);
      say('「滿月」……拿走了「月」，只剩下「滿」。', 2.8);
    }
  }

  // ---------- 模擬（局部解凍與全城解凍共用） ----------
  function stepGirl(dt, w = W) {
    const g = w.girl;
    g.t += dt;
    if (g.stopped || g.arrived) return;
    if (g.rest && g.z <= 3.4) { g.stopped = true; g.restStop = true; return; }
    for (const o of w.objs) {
      if (Math.abs(o.x - g.x) < o.hs + 0.35 && o.z < g.z && (g.z - 0.35) - (o.z + o.hs) < 0.08) { g.stopped = true; g.stopBy = true; return; }
    }
    g.z -= 1.2 * dt;
    g.phase += dt * 7.5;
    if (g.z <= -5.4) { g.z = -5.4; g.arrived = true; }
    g.y = groundY(g.z);
  }
  function stepTruck(dt, w = W) {
    const t = w.truck, g = w.girl;
    t.t += dt;
    if (t.v <= 0) return;
    t.front += t.v * dt;
    if (t.braking) t.v = Math.max(0, t.v - 12 * dt);
    if (g.lit && !t.braking && g.z < 3.1 && t.front < g.x - 1.5) { t.braking = true; t.seen = true; }
    for (const o of w.objs) {
      if (Math.abs(o.z - LANE) < 1.2 + o.hs && o.x + o.hs > t.front - 5 && o.x - o.hs < t.front) {
        if (!t.braking) { t.braking = true; t.braked = true; }
        o.x = t.front + o.hs;
      }
    }
  }
  function stepPot(dt, w = W, fx = true) {
    const p = w.pot;
    p.t += dt;
    if (p.broken) return;
    p.vy -= 9.8 * dt;
    p.y += p.vy * dt;
    if (p.y <= groundY(p.z) + 0.15) {
      p.broken = true;
      if (!fx) return;
      for (let i = 0; i < 8; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(rand(0.06, 0.14), 0.05, rand(0.06, 0.14)), toon(i < 5 ? 0xb8643c : 0x4f8a52));
        s.position.set(p.x + rand(-0.4, 0.4), groundY(p.z) + 0.03, p.z + rand(-0.4, 0.4));
        s.rotation.y = rand(0, 3);
        shards.add(s);
      }
    }
  }
  function stepBird(b, dt) {
    if (b.gone) return;
    b.x += b.dir.x * 5 * dt; b.z += b.dir.z * 5 * dt; b.y += 2.2 * dt;
    if (b.y > 30) { b.gone = true; b.g.visible = false; }
    placeBird(b);
  }
  function danger(w, act) {
    const g = w.girl, t = w.truck, p = w.pot;
    if (act.truck && t.v > 0.3 && Math.abs(g.z - LANE) < 1.55 && t.front > g.x - 0.35 && t.front - 5 < g.x + 0.35) return 'truck';
    if (act.pot && !p.broken && Math.hypot(p.x - g.x, p.z - g.z) < 0.5 && p.y < g.y + 1.85 && p.y > g.y) return 'pot';
    return null;
  }
  function simStep(dt, act) {
    if (act.girl) stepGirl(dt);
    if (act.truck) stepTruck(dt);
    if (act.pot) stepPot(dt);
    for (const b of act.birds) stepBird(b, dt);
    const d = danger(W, act);
    return d ? fail(d) : true;
  }
  // 小篆的預知：從現在的狀態往後模擬全城解凍的 6 秒（不動到真的世界）
  function foresee() {
    const w = { girl: { ...W.girl }, truck: { ...W.truck }, pot: { ...W.pot }, objs: W.objs.map(o => ({ kind: o.kind, x: o.x, z: o.z, hs: o.hs })) };
    const path = [[w.girl.x, w.girl.z]];
    let hit = null, t = 0;
    const steps = Math.round(FINAL_T / SIM_DT);
    for (let i = 0; i < steps; i++) {
      stepGirl(SIM_DT, w); stepTruck(SIM_DT, w); stepPot(SIM_DT, w, false);
      t += SIM_DT;
      if (i % 6 === 5) path.push([w.girl.x, w.girl.z]);
      const d = danger(w, FINAL_ACT);
      if (d) { hit = { kind: d, t, x: d === 'truck' ? w.girl.x : w.pot.x, z: d === 'truck' ? w.girl.z : w.pot.z }; break; }
    }
    path.push([w.girl.x, w.girl.z]);
    return { path, hit, truckEnd: w.truck.front, stopped: w.girl.stopped };
  }
  function runSim(dt, act) {
    simAcc += dt;
    while (simAcc >= SIM_DT) {
      simAcc -= SIM_DT;
      if (simStep(SIM_DT, act) !== true) return false;
    }
    return true;
  }
  const dissolve = (gl, delay = 0) => {
    if (!gl.alive) return;
    gl.alive = false;
    gl.col.off = true;
    const s = gl.s;
    if (s.ribbon && !s.faded) { s.faded = true; tween(0.6, k => { for (const m of s.ribbon) m.opacity = m.userData.o * (1 - k); }, null, delay); }
    tween(0.7, k => { gl.m.scale.setScalar(Math.max(0.001, 1 - k)); gl.m.position.y = gl.base.y + k * 0.8; gl.m.rotation.y = gl.rot.y + k * 3; }, () => { gl.m.visible = false; }, delay);
  };
  const distToTruck = c => {
    const t = W.truck;
    const qx = clamp(c.x, t.front - 5, t.front), qy = clamp(c.y, 0, 3), qz = clamp(c.z, LANE - 1.2, LANE + 1.2);
    return Math.hypot(c.x - qx, c.y - qy, c.z - qz);
  };
  function unfreeze() {
    if (mode !== 'play' || zone.on) return;
    if (charges <= 0) { toast('局部解凍用完了。按 R 回到 17:03:00，或按 Enter 全城解凍'); return; }
    charges--;
    const c = V(P.p.x, P.p.y + 0.9, P.p.z);
    const g = W.girl, p = W.pot;
    const act = {
      girl: c.distanceTo(V(g.x, g.y + 0.9, g.z)) < R_ZONE,
      truck: distToTruck(c) < R_ZONE,
      pot: c.distanceTo(V(p.x, p.y, p.z)) < R_ZONE,
      birds: birds.filter(b => !b.gone && c.distanceTo(V(b.x, b.y, b.z)) < R_ZONE),
      bolt: bolt.visible && boltNodes.some(n => c.distanceTo(n) < R_ZONE),
    };
    if (act.girl) g.advanced = true;
    if (act.truck) W.truck.advanced = true;
    const gone = glyphs.filter(gl => gl.alive && c.distanceTo(gl.base) < R_ZONE + gl.size * 0.5);
    gone.forEach((gl, i) => dissolve(gl, 0.1 + i * 0.08));
    if (act.bolt) { bolt.visible = false; boltLight.intensity = 0; for (const k of boltCols) k.off = true; toast('閃電消失了——它本來就只存在一瞬間'); }
    else if (gone.length) toast(`「${gone.map(x => x.ch).join('')}」……這些字說完，就消失了`);
    else if (act.birds.length) toast('鳥飛走了……');
    zone.drops = [];
    for (let i = 0; i < N; i++) if (rAlive[i] && Math.hypot(rx[i] - c.x, ry[i] - c.y, rz[i] - c.z) < R_ZONE) zone.drops.push(i);
    zone.on = true; zone.t = 0; zone.c.copy(c); zone.act = act; simAcc = 0;
    zoneMesh.position.copy(c); zoneRing.position.set(c.x, P.p.y + 0.03, c.z);
    zoneMesh.visible = zoneRing.visible = true;
    syncHud();
  }
  function fallRain(dt, list) {
    const fall = i => {
      if (!rAlive[i]) return;
      ry[i] -= 11 * dt;
      if (ry[i] < groundY(rz[i]) + 0.05) rAlive[i] = 0;
      setDrop(i);
    };
    if (list) for (const i of list) fall(i);
    else for (let i = 0; i < N; i++) fall(i);
    rain.instanceMatrix.needsUpdate = true;
  }
  function cityResume() {
    if (mode !== 'play' || zone.on) return;
    mode = 'final'; finalT = 0; simAcc = 0;
    bolt.visible = false; boltLight.intensity = 0;
    for (const k of boltCols) k.off = true;
    glyphs.forEach((gl, i) => dissolve(gl, 0.2 + i * 0.05));
    hud.classList.add('final');
    $('caption').classList.remove('on');
    syncHud();
  }
  const FINAL_ACT = { girl: true, truck: true, pot: true, birds };
  function fail(kind) {
    mode = 'end'; endT = 0;
    zone.on = false; zoneMesh.visible = zoneRing.visible = false;
    $('rk').textContent = '失敗';
    $('rt').textContent = kind === 'truck' ? `17:03:0${Math.min(9, Math.floor(finalT))}　卡車沒有停下來。` : '她抬頭的那一刻，花盆已經落下。';
    $('rp').textContent = kind === 'truck' ? '時間又停住了。司機在講電話，她戴著耳機……誰也沒看見誰。' : '她走得太快了。還有什麼東西，也在等時間恢復？';
    renderSols([]);
    return false;
  }
  function succeed() {
    mode = 'end'; endT = 0;
    const t = W.truck, g = W.girl, got = [];
    if (t.seen) got.push('seen'); else if (t.braked) got.push('brake'); else if (t.advanced) got.push('pass');
    if (g.restStop) got.push('rest'); else if (g.stopBy) got.push('stop'); else if (g.advanced) got.push('ahead');
    const fresh = got.filter(id => !found.has(id));
    for (const id of got) found.add(id);
    store(SOL_KEY, [...found]);
    $('rk').textContent = fresh.length ? '找到新解法' : '成功';
    $('rt').textContent = t.seen ? '司機看見了那把發光的黃傘。' : g.stopBy || g.restStop ? '晚晴停下了腳步。' : '雨還在下。晚晴走過了路口。';
    $('rp').textContent = found.size >= SOLS.length ? '六種解法都找到了。她摘下耳機，回頭看了一眼——好像聽見有人叫她。' : '她平安了。不過，這不是唯一的方法。';
    renderSols(got);
    syncHud();
  }
  function renderSols(now) {
    $('rs').innerHTML = SOLS.map(s => {
      const has = found.has(s.id);
      return `<li class="${now.includes(s.id) ? 'now' : has ? 'has' : ''}"><b>${has ? s.name : '？？？'}</b><span>${s.hint}</span></li>`;
    }).join('');
  }

  function reset() {
    for (const tw of tweens.splice(0)) { tw.fn(1); if (tw.done) tw.done(); }
    tweens.length = 0;
    W.girl = { x: 0, y: 0.15, z: 4.2, t: 0, phase: 1.1, stopped: false, stopBy: false, restStop: false, arrived: false, advanced: false, lit: false, rest: false };
    W.truck = { front: -11.5, v: 6, t: 0, braking: false, braked: false, seen: false, advanced: false };
    W.pot = { x: 0, y: 4.0, z: -4.0, vy: -1, t: 0, broken: false };
    for (const o of W.objs) { scene.remove(o.m); cols.splice(cols.indexOf(o.col), 1); }
    W.objs = [];
    for (const s of sentences) { s.faded = false; if (s.ribbon) for (const m of s.ribbon) m.opacity = m.userData.o; }
    for (const gl of glyphs) { gl.alive = true; gl.col.off = false; gl.m.visible = true; gl.m.scale.setScalar(1); gl.m.position.copy(gl.base); gl.m.rotation.copy(gl.rot); }
    for (const b of birds) { b.x = b.bx; b.y = b.by; b.z = b.bz; b.gone = false; b.g.visible = true; placeBird(b); }
    for (const c of crowd) c.sp.material.opacity = c.o;
    bolt.visible = true; boltLight.intensity = 30;
    for (const c of boltCols) c.off = false;
    shards.clear();
    resetRain();
    canopyMat.emissiveIntensity = 0; girlLight.intensity = 0;
    S.inv.push(...S.spent.splice(0)); S.inv.length = Math.min(8, S.inv.length);
    S.words = []; S.sel = [];
    charges = CHARGES; finalT = 0; simAcc = 0;
    zone.on = false; zoneMesh.visible = zoneRing.visible = false;
    $('result').classList.remove('on');
    hud.classList.remove('final');
    castT = 0;
    mode = 'play';
    renderInv(); syncHud();
  }

  // ---------- 鏡面倒影（霓虹在濕路面上的光帶） ----------
  const streakTex = canvasTex(64, 256, g => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.15, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    const gx = g.createLinearGradient(0, 0, 64, 0);
    gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, 64, 256);
  });
  const streaks = neonTargets.map(n => {
    const piv = new THREE.Group();
    const len = 3 + n.y * 0.9;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, len), new THREE.MeshBasicMaterial({ map: streakTex, color: n.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.z = len / 2 - 0.3;
    piv.add(m);
    const bz = clamp(n.z, -6.5, 7);
    piv.position.set(n.x, groundY(bz) + 0.012, bz);
    scene.add(piv);
    return piv;
  });

  // ---------- 主迴圈 ----------
  if (location.search.includes('debug')) {
    window.__ng = {
      W, P, G, S, things, glyphs, found, input, interact, cast, toggleSel, unfreeze, cityResume, reset, actors: { hero, xz, heroine, phoneGirl }, foresee, get FS() { return FS; }, hint,
      get mode() { return mode; }, get zone() { return zone.on; }, set maxDt(v) { maxDt = v; }, quality,
    };
  }
  // ---------- 載入二次元角色 ----------
  const startBtn = root.querySelector('[data-act=start]');
  startBtn.disabled = true;
  startBtn.textContent = '載入角色 0%';
  loadVRMs(MODELS, k => { if (!disposed) startBtn.textContent = `載入角色 ${Math.round(k * 100)}%`; }).then(vrms => {
    if (disposed) return;
    const by = Object.fromEntries(MODELS.map((m, i) => [m.key, { vrm: vrms[i], h: m.height }]));
    const put = (actor, key) => actor.setVRM(by[key].vrm, by[key].h);
    put(hero, 'hero'); put(xz, 'xz'); put(heroine, 'girl'); put(phoneGirl, 'phone');
    if (heroine.ready) addEarphones(heroine);
    if (xz.ready) xz.look(cam);
    if (phoneGirl.ready) {
      phoneGirl.walk(0, 0, 0);
      phoneGirl.holdPhone();
      phoneGirl.express('angry', 0.75);
      phoneGirl.express('aa', 0.55);
      phoneGirl.update(0, { flow: false, blink: false });
      phoneGirl.root.updateMatrixWorld(true);
      phoneGirl.raw('rightHand').getWorldPosition(phoneMesh.position);
      phoneMesh.position.y += 0.05;
      phoneMesh.lookAt(phoneGirl.raw('head').getWorldPosition(tmp));
      phoneMesh.visible = true;
    }
    startBtn.disabled = false;
    startBtn.textContent = '走進 17:03';
  });
  const promptEl = $('prompt'), capEl = $('caption');
  const CINE_POS = V(6.4, 2.3, 6.4), CINE_LOOK = V(-4.5, 1.2, 1.2);
  let last = performance.now(), raf = 0, capKey = '', fall = 0;
  reset();
  mode = 'intro';
  const tmp = V();
  const loop = now => {
    raf = requestAnimationFrame(loop);
    const raw = (now - last) / 1000;
    const dt = Math.min(maxDt, raw);
    last = now;
    Rr.frame(raw);
    const time = now / 1000;

    // 玩家
    if (mode === 'play') {
      const w = input.wish(5.5);
      P.v.x = w.x; P.v.z = w.z;
      if (input.pressed('Space') && P.onGround) P.v.y = 7.5;
      if (w.amt > 0.05) {
        let d = Math.atan2(w.x, w.z) - P.face;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        P.face += d * Math.min(1, dt * 12);
        P.phase += dt * 10 * w.amt;
      }
      if (input.pressed('KeyF')) unfreeze();
      if (input.pressed('Enter', 'NumpadEnter')) cityResume();
      if (input.pressed('KeyQ')) cast();
      if (input.pressed('KeyH')) hint();
      if (input.pressed('KeyR')) reset();
      for (let i = 0; i < 8; i++) if (input.pressed('Digit' + (i + 1))) toggleSel(i);
      hero.walk(P.phase, P.onGround ? Math.min(1, w.amt) : 0.3, time, P.onGround ? 0 : 1);
    } else {
      hero.walk(P.phase, 0, time);
      P.v.x = P.v.z = 0;
      if (mode === 'end' && endT > 0.6 && input.pressed('KeyR')) reset();
      else if (mode === 'note' && input.pressed('KeyE', 'Escape', 'Enter')) { $('note').classList.remove('on'); mode = 'play'; }
    }
    if (mode !== 'intro') moveBody(P, dt, cols, floorAt);
    if (P.bounced) { const gl = glyphs.find(x => x.col === P.bounced); if (gl) gl.sq = 1; }
    if (P.onGround && Math.abs(P.p.z) < 7.6 && Math.abs(P.p.x) < 43) safe.copy(P.p);
    if ((Math.abs(P.p.z) > 8 && P.p.y < 1) || P.p.y < -4) { P.p.copy(safe); P.v.set(0, 0, 0); }

    // 小篆跟隨
    if (mode !== 'intro') {
      const back = 1.6, side = 0.9;
      const bx = P.p.x - Math.sin(P.face) * back + Math.cos(P.face) * side;
      const bz = P.p.z - Math.cos(P.face) * back - Math.sin(P.face) * side;
      const dx = bx - G.p.x, dz = bz - G.p.z, dist = Math.hypot(dx, dz);
      const sp = mode === 'play' && dist > 0.6 ? Math.min(7, dist * 2.4) : 0;
      G.v.x = dist > 0.01 ? dx / dist * sp : 0;
      G.v.z = dist > 0.01 ? dz / dist * sp : 0;
      moveBody(G, dt, cols, floorAt);
      if (sp > 1 && G.onGround) {
        G.stuck = G.last.distanceTo(G.p) < sp * dt * 0.3 ? G.stuck + dt : 0;
        if (G.stuck > 0.25) { G.v.y = 7.5; G.stuck = 0; }
      }
      G.last.copy(G.p);
      if (Math.hypot(P.p.x - G.p.x, P.p.z - G.p.z) > 12 || Math.abs(P.p.y - G.p.y) > 3.5 || G.p.y < -1) {
        const y = dropHeight(bx, bz, 0.3, cols, floorAt, P.p.y + 0.5);
        if (Math.abs(y - P.p.y) < 1.5) { G.p.set(bx, y, bz); G.v.set(0, 0, 0); }
      }
      if (sp > 0.5) { G.face = Math.atan2(G.v.x, G.v.z); G.phase += dt * 11; }
      else { const t = Math.atan2(P.p.x - G.p.x, P.p.z - G.p.z); let d = t - G.face; d = Math.atan2(Math.sin(d), Math.cos(d)); G.face += d * Math.min(1, dt * 5); }
      xz.walk(G.phase, G.onGround ? Math.min(1, sp / 5) : 0.4, time, G.onGround ? 0 : 1);
      if (castT > 0) castT -= dt;
      if (xz.ready) {
        if (castT > 0) xz.raiseArm(Math.min(1, (1.3 - castT) / 0.2, castT / 0.3));
        xz.express('aa', castT > 0 ? 0.5 : 0);
        xz.express('happy', castT > 0 ? 0.7 : 0.25);
      } else if (castT > 0) { xzP.armR.rotation.x = -2.7; xzP.armR.rotation.z = 0.35; } else xzP.armR.rotation.z = 0.1;
    } else xz.walk(0, 0, time);
    xz.root.position.copy(G.p);
    xz.root.rotation.y = G.face;
    if (!xz.ready) xzP.head.rotation.y = Math.sin(time * 0.7) * 0.15;

    // 局部解凍、全城解凍
    if (zone.on) {
      zone.t += dt;
      const s = Math.min(1, zone.t / 0.3) * (zone.t > ZONE_T - 0.3 ? Math.max(0, (ZONE_T - zone.t) / 0.3) : 1);
      zoneMesh.scale.setScalar(Math.max(0.01, s * R_ZONE));
      zoneRing.scale.setScalar(Math.max(0.01, s * R_ZONE));
      zoneMesh.material.opacity = 0.1 + Math.sin(time * 6) * 0.04;
      fallRain(dt, zone.drops);
      const ok = runSim(dt, zone.act);
      if (ok && zone.t >= ZONE_T) { zone.on = false; zoneMesh.visible = zoneRing.visible = false; }
    }
    if (mode === 'final') {
      finalT += dt;
      fallRain(dt, null);
      for (const c of crowd) c.sp.material.opacity = c.o * Math.max(0, 1 - finalT / 1.5);
      const ok = runSim(dt, FINAL_ACT);
      if (ok && finalT >= FINAL_T) succeed();
    }
    if (mode === 'end') {
      endT += dt;
      if (endT > 0.9) $('result').classList.add('on');
    }

    // 同步模型
    const g = W.girl, t = W.truck, p = W.pot;
    heroine.root.position.set(g.x, g.y, g.z);
    const girlFlow = mode === 'final' || (zone.on && zone.act.girl);
    heroine.walk(g.phase, g.stopped || g.arrived ? 0 : 0.8, g.t);
    if (heroine.ready) {
      heroine.holdUmbrella();
      heroine.express('relaxed', g.restStop ? 0 : 0.35);
      heroine.express('happy', g.restStop ? 0.5 : 0);
      heroine.update(dt, { flow: girlFlow, blink: girlFlow });
      heroine.raw('rightHand').getWorldPosition(tmp);
      heroine.root.worldToLocal(tmp);
      umbrella.position.set(tmp.x, tmp.y + 0.36, tmp.z);
      umbrella.rotation.set(-0.16, 0, -0.2);
    } else heroineP.armR.rotation.x = -2.45;
    truck.position.x = t.front - 2.5;
    truckCol.min.set(t.front - 5, 0, LANE - 1.2); truckCol.max.set(t.front, 3.1, LANE + 1.2);
    for (const o of W.objs) {
      if (o.kind === '停') { if (o.col.off === false) o.m.position.x = o.x; }
      else o.m.position.x = o.x;
      o.col.min.x = o.x - o.hs; o.col.max.x = o.x + o.hs;
    }
    potG.visible = !p.broken;
    potG.position.set(p.x, p.y, p.z);
    hero.root.position.copy(P.p);
    hero.root.rotation.y = P.face;
    hero.update(dt);
    xz.update(dt);
    for (const gl of glyphs) {
      if (gl.sq > 0) { gl.sq = Math.max(0, gl.sq - dt * 3); const k = Math.sin(gl.sq * Math.PI * 2) * gl.sq * 0.25; gl.m.scale.set(1 + k, 1 - k, 1 + k); }
    }
    for (const d of diaries) if (!S.read.has(d.once)) d.m.rotation.y = time * 1.2 + d.i;
    drawForesight(mode === 'play' || mode === 'note', time);
    lampHeads.forEach((c, i) => { c.material.opacity = 0.022 + Math.sin(time * 1.3 + i) * 0.003; });

    // 讀取提示
    let best = null, bd = 1e9;
    for (const th of things) {
      th.cd = Math.max(0, th.cd - dt);
      const done = th.once && S.read.has(th.once) || (th.kind === 'teach' && S.known.has('停'));
      if (th.badge) {
        const dd = tmp.copy(th.pos).distanceTo(cam.position);
        th.badge.visible = !done && dd < 18 && mode !== 'final' && mode !== 'end';
        th.badge.position.set(th.pos.x, th.pos.y + th.lift + Math.sin(time * 2.4 + th.pos.x) * 0.06, th.pos.z);
      }
      if (done || mode !== 'play') continue;
      const d = Math.hypot(th.pos.x - P.p.x, th.pos.z - P.p.z) + Math.abs(th.pos.y - P.p.y) * 0.6;
      if (d < th.r && d < bd) { best = th; bd = d; }
    }
    if (best) {
      promptEl.innerHTML = `<kbd>E</kbd>${best.text}`;
      promptEl.classList.add('on');
      if (input.pressed('KeyE')) interact(best);
    } else promptEl.classList.remove('on');

    // 字幕：靠近一句話就看到是誰說的
    let cap = null;
    if (mode === 'play') {
      let cd = 1e9;
      for (const s of sentences) {
        if (!s.glyphs.some(x => x.alive)) continue;
        const d = Math.min(...s.glyphs.map(x => x.base.distanceTo(P.p)));
        if (d < s.r && d < cd) { cd = d; cap = s; }
      }
    }
    const key = cap ? cap.key : '';
    if (key !== capKey) {
      capKey = key;
      if (cap) { capEl.innerHTML = `<span>${cap.who}</span>「${cap.text}」${cap.note ? `<small>${cap.note}</small>` : ''}`; capEl.classList.add('on'); }
      else capEl.classList.remove('on');
    }

    // 時鐘與標籤
    const clockT = mode === 'final' || mode === 'end' ? finalT : 0;
    $('clock').textContent = `17:03:${String(Math.floor(clockT)).padStart(2, '0')}.${String(Math.floor((clockT % 1) * 100)).padStart(2, '0')}`;
    $('zone').textContent = zone.on ? `局部時間流動中　${Math.max(0, ZONE_T - zone.t).toFixed(1)} 秒` : '';
    const lab = (b, on, text, pos) => { if (on) { b.el.textContent = text; b.el.classList.add('on'); } else b.el.classList.remove('on'); b.update(0, pos, cam, size); };
    const near = tmp.set(g.x, g.y, g.z).distanceTo(P.p) < 16;
    lab(tagG, mode === 'play' && near, g.t > 0 ? `晚晴　+${g.t.toFixed(1)} 秒` : '晚晴', V(g.x, g.y + 2.75, g.z));
    lab(tagT, t.t > 0 && mode === 'play', `卡車　+${t.t.toFixed(1)} 秒`, V(t.front - 2.5, 3.6, LANE));
    lab(tagP, p.t > 0 && !p.broken && mode === 'play', `花盆　+${p.t.toFixed(1)} 秒`, V(p.x, p.y + 0.5, p.z));
    bubble.update(dt, V(G.p.x, G.p.y + 2.0, G.p.z), cam, size);
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }

    // 動畫
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }

    // 鏡頭
    if (mode === 'final' || (mode === 'end' && finalT > 0)) {
      cam.position.lerp(CINE_POS, 1 - Math.exp(-3 * dt));
      cam.lookAt(CINE_LOOK);
    } else if (mode === 'intro') {
      const a = time * 0.05;
      cam.position.set(7.5 + Math.sin(a) * 1.2, 2.6, 5.2);
      cam.lookAt(-6, 2.2, 0.5);
    } else followCamera(cam, input, P.p, dt, 1.4, cols);
    if (shake > 0) { shake = Math.max(0, shake - dt); cam.position.y += Math.sin(time * 70) * shake * 0.25; }
    sky.position.copy(cam.position);
    moon.position.copy(cam.position).addScaledVector(MOON_DIR, 380);
    sun.target.position.set(P.p.x, 0, P.p.z);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 80);
    for (const s of streaks) s.rotation.y = Math.atan2(cam.position.x - s.position.x, cam.position.z - s.position.z);
    Rr.render(scene);
    input.endFrame();
  };
  raf = requestAnimationFrame(loop);

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    input.dispose();
    Rr.dispose();
    root.innerHTML = '';
  };
  hud.addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    a.blur();
    const act = a.dataset.act;
    if (act === 'start') {
      $('intro').classList.remove('on'); mode = 'play';
      setTimeout(() => say('……你也能動？太好了。我是小篆。這些飄著的字，都是大家剛剛說到一半的話。', 5), 500);
    } else if (act === 'retry') reset();
    else if (act === 'close') { $('note').classList.remove('on'); mode = 'play'; }
    else if (act === 'exit') { dispose(); exit(); }
  });
  renderDict(); renderInv(); syncHud();
  return dispose;
}

// ---------- 貼圖 ----------
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  if (!o.data) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  return t;
}
// 公寓立面：512×1024 代表 16 公尺寬、10 層樓
function makeFacade(wall) {
  const W = 512, H = 1024, fh = H / 10, bw = W / 8;
  const c1 = document.createElement('canvas'), c2 = document.createElement('canvas');
  c1.width = c2.width = W; c1.height = c2.height = H;
  const g = c1.getContext('2d'), e = c2.getContext('2d');
  g.fillStyle = wall; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(Math.random() * W, Math.random() * H, 3, 3); }
  for (let i = 0; i < 18; i++) { const x = Math.random() * W; const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, 0, 6 + Math.random() * 10, H); }
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  const lit = ['#ffd08a', '#ffbf6e', '#ffe3b0', '#cfe3ff', '#ffc4a0', '#9fd0ff'];
  for (let f = 0; f < 10; f++) {
    const y0 = H - (f + 1) * fh;
    g.fillStyle = 'rgba(30,24,34,.55)'; g.fillRect(0, y0 + fh - 5, W, 5);
    for (let b = 0; b < 8; b++) {
      const x = b * bw + 13, y = y0 + 22, ww = bw - 26, wh = 52;
      const on = Math.random() < 0.38;
      g.fillStyle = '#2a2630'; g.fillRect(x - 4, y - 4, ww + 8, wh + 8);
      if (on) {
        const col = lit[(Math.random() * lit.length) | 0];
        const gr = g.createLinearGradient(0, y, 0, y + wh);
        gr.addColorStop(0, col); gr.addColorStop(1, '#ffb36b');
        g.fillStyle = gr; e.fillStyle = gr;
        g.fillRect(x, y, ww, wh); e.fillRect(x, y, ww, wh);
        if (Math.random() < 0.6) { const cw = ww * (0.3 + Math.random() * 0.4); g.fillStyle = 'rgba(120,60,50,.55)'; e.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y, cw, wh); e.fillRect(x, y, cw, wh); }
      } else {
        const gr = g.createLinearGradient(0, y, 0, y + wh);
        gr.addColorStop(0, '#2c3150'); gr.addColorStop(1, '#151829');
        g.fillStyle = gr; g.fillRect(x, y, ww, wh);
      }
      if (Math.random() < 0.45) {
        g.strokeStyle = 'rgba(205,205,215,.85)'; e.strokeStyle = '#000'; g.lineWidth = e.lineWidth = 2;
        for (const c of [g, e]) {
          c.strokeRect(x - 6, y - 8, ww + 12, wh + 12);
          for (let k = x; k <= x + ww; k += 7) { c.beginPath(); c.moveTo(k, y - 8); c.lineTo(k, y + wh + 4); c.stroke(); }
        }
      }
      if (Math.random() < 0.3) {
        g.fillStyle = '#c9c7cf'; g.fillRect(x + ww - 4, y + wh + 6, 22, 15);
        g.fillStyle = '#8b8992'; for (let k = 0; k < 4; k++) g.fillRect(x + ww - 1, y + wh + 9 + k * 3, 16, 1);
      }
    }
  }
  const map = new THREE.CanvasTexture(c1), emi = new THREE.CanvasTexture(c2);
  for (const t of [map, emi]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  return { map, emi, wall };
}
// 招牌：直立（一字一格往下排）或橫的
const SIGN_CACHE = new Map();
function signTex(text, color, horiz, bg = '#140f1c') {
  const key = text + color + horiz + bg;
  if (SIGN_CACHE.has(key)) return SIGN_CACHE.get(key);
  const chars = [...text];
  const c = document.createElement('canvas');
  if (horiz) { c.width = 512; c.height = 128; } else { c.width = 128; c.height = 512; }
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = color; g.lineWidth = 6; g.shadowColor = color; g.shadowBlur = 14;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (horiz) {
    const s = Math.min(92, 440 / chars.length);
    g.font = `700 ${s}px ${GLYPH_FONT}`;
    chars.forEach((ch, i) => { g.shadowColor = color; g.shadowBlur = 18; g.fillText(ch, 256 + (i - (chars.length - 1) / 2) * s * 1.05, 68); });
  } else {
    const s = chars.length === 1 ? 104 : Math.min(104, 440 / chars.length);
    g.font = `700 ${s}px ${GLYPH_FONT}`;
    chars.forEach((ch, i) => { g.shadowColor = color; g.shadowBlur = 18; g.fillText(ch, 64, 256 + (i - (chars.length - 1) / 2) * s * 1.1); });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  SIGN_CACHE.set(key, t);
  return t;
}
// 一樓店面
const SHOPS = (() => {
  const out = [];
  const mk = draw => { const c = document.createElement('canvas'); c.width = 256; c.height = 192; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  out.push(mk(g => {
    const gr = g.createLinearGradient(0, 0, 0, 192); gr.addColorStop(0, '#ffe2b0'); gr.addColorStop(1, '#d98a4a');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 192);
    g.fillStyle = 'rgba(90,40,30,.75)';
    for (let y = 30; y < 160; y += 34) { g.fillRect(10, y + 22, 236, 6); for (let x = 14; x < 240; x += 9 + (x % 5)) g.fillRect(x, y, 6, 22); }
    g.fillStyle = 'rgba(30,20,20,.6)'; g.fillRect(0, 0, 256, 12); g.fillRect(124, 12, 8, 180);
  }));
  for (const [a, b] of [['#fff3d6', '#f2b36a'], ['#d6f0ff', '#7fb4e0'], ['#ffe0e8', '#e48aa6']]) out.push(mk(g => {
    const gr = g.createLinearGradient(0, 0, 0, 192); gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(0, 0, 256, 192);
    g.fillStyle = 'rgba(40,30,40,.55)';
    g.fillRect(20, 110, 90, 60); g.fillRect(150, 90, 80, 80);
    for (let i = 0; i < 5; i++) g.fillRect(30 + i * 40, 40, 24, 30);
    g.fillStyle = 'rgba(20,16,24,.7)'; g.fillRect(0, 0, 256, 10); g.fillRect(0, 0, 8, 192); g.fillRect(248, 0, 8, 192); g.fillRect(126, 0, 5, 192);
  }));
  for (let k = 0; k < 2; k++) out.push(mk(g => {
    g.fillStyle = k ? '#6f6a74' : '#85808a'; g.fillRect(0, 0, 256, 192);
    for (let y = 0; y < 192; y += 8) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, 256, 2); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, y + 2, 256, 2); }
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 180, 256, 12);
  }));
  return out;
})();
const POOL = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const PAPER = (() => {
  const c = document.createElement('canvas'); c.width = 96; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf4e2'; g.fillRect(0, 0, 96, 128);
  g.strokeStyle = '#c9b48f'; g.lineWidth = 2;
  for (let y = 26; y < 120; y += 14) { g.beginPath(); g.moveTo(12, y); g.lineTo(84, y); g.stroke(); }
  g.fillStyle = '#e0a020'; g.fillRect(12, 8, 30, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
