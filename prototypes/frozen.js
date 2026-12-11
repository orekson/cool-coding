// 原型 C《凍結之城》：17:03:00 整座城停住了，用「局部解凍」和「一次改動」救下晚晴
import {
  THREE, toon, glyphTexture, glyphSprite, makeGirl, makeTraveler, animateWalk,
  setupRenderer, Input, box, moveBody, dropHeight, followCamera, Bubble, clamp, rand, store,
} from './common.js';

export const CHARS = '凍結之城書晚晴';

const R_ZONE = 3.5, ZONE_T = 3, FINAL_T = 6, SIM_DT = 1 / 120, LANE = 1.5;
const SOLS = [
  { id: 'pass', name: '搶先一步', hint: '讓卡車在她過馬路前開過去' },
  { id: 'brake', name: '緊急煞車', hint: '讓卡車撞上別的東西停下' },
  { id: 'ahead', name: '快步走過', hint: '讓她比卡車早一步過馬路' },
  { id: 'stop', name: '停下腳步', hint: '讓她在人行道上停住' },
];
const DIARY = [
  '這把黃傘是外婆送的。她說：「下雨天，要讓別人看得見妳。」',
  '每天 17:00 下班，17:03 會走到這個路口。三分鐘，剛好聽完一首歌。',
  '如果時間能停下來就好了。——不是現在。是那一天。',
];
const SOL_KEY = 'frozen-city-solutions';

const HUD = `
<div class="stage"></div>
<div class="hud fz">
  <div class="topbar">
    <button class="pill" data-act="exit">← 選單</button>
    <div class="goal"><b>目標</b><span data-id="goal">讓晚晴平安走過這個路口</span></div>
  </div>
  <div class="clock"><b data-id="clock">17:03:00.00</b><small data-id="zone"></small></div>
  <aside class="status">
    <div><span>局部解凍</span><b data-id="charges"></b></div>
    <div><span>改動</span><b data-id="change">還沒動過任何東西</b></div>
    <div><span>日記</span><b data-id="diary">0 / 3</b></div>
    <div><span>解法</span><b data-id="sols">0 / 4</b></div>
  </aside>
  <div class="prompt" data-id="prompt"></div>
  <div class="actions">
    <button data-key="KeyF">局部解凍 <kbd>F</kbd></button>
    <button data-key="Enter" class="hot">全城解凍 <kbd>Enter</kbd></button>
    <button data-key="KeyR">重來 <kbd>R</kbd></button>
  </div>
  <div class="touch"><button data-key="KeyE">互動</button><button data-key="Space">跳</button></div>
  <div class="toast" data-id="toast"></div>
  <div class="overlay on" data-id="intro">
    <div class="card">
      <p class="kicker">原型 C</p>
      <h2>凍結之城</h2>
      <p>17:03:00。雨停在半空，整座城市停住了，只有你還能動。</p>
      <p>路口那個撐黃傘的女孩叫<b>晚晴</b>。時間一恢復，她就會走進卡車的路線。</p>
      <p>你有三次<b>局部解凍</b>：讓身邊 3.5 公尺內的時間流動 3 秒。你也可以<b>改動一樣東西</b>。凝結的雨滴和飛鳥都能踩。準備好了，就讓全城解凍。</p>
      <ul class="keys">
        <li><kbd>WASD</kbd> 移動　<kbd>空白</kbd> 跳　拖曳畫面轉鏡頭</li>
        <li><kbd>F</kbd> 局部解凍　<kbd>E</kbd> 拿起／放下　<kbd>Enter</kbd> 全城解凍　<kbd>R</kbd> 重來</li>
        <li class="touchonly">左半邊拖曳移動，右半邊拖曳轉鏡頭；右下角按鈕互動、跳，下方按鈕解凍或重來。</li>
      </ul>
      <button class="go" data-act="start">開始</button>
    </div>
  </div>
  <div class="overlay" data-id="result">
    <div class="card">
      <p class="kicker" data-id="rk"></p>
      <h2 data-id="rt"></h2>
      <p data-id="rp"></p>
      <ul class="sols" data-id="rs"></ul>
      <div class="row"><button class="go" data-act="retry">再試一次 <kbd>R</kbd></button><button class="ghost" data-act="exit">回選單</button></div>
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

export function start(root, exit) {
  root.innerHTML = HUD;
  const $ = id => root.querySelector(`[data-id="${id}"]`);
  const hud = root.querySelector('.hud');
  const Rr = setupRenderer(root.querySelector('.stage'));
  const { renderer, cam, size } = Rr;
  const input = new Input(renderer.domElement, root);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x4b3c66, 38, 150);
  scene.add(new THREE.HemisphereLight(0xa59ad8, 0x2c2338, 1.4));
  const dusk = new THREE.DirectionalLight(0xffa36b, 1.8);
  dusk.position.set(-40, 18, 14);
  scene.add(dusk);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; void main(){
      float h = vP.y;
      vec3 top = vec3(0.12, 0.10, 0.26), mid = vec3(0.52, 0.32, 0.47), hor = vec3(1.0, 0.62, 0.40);
      vec3 c = h > 0.0 ? mix(hor, mix(mid, top, smoothstep(0.12, 0.55, h)), smoothstep(0.0, 0.12, h)) : mix(hor, vec3(0.12, 0.09, 0.17), smoothstep(0.0, -0.15, h));
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(sky);

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const cols = [];
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
  const solid = (x0, y0, z0, x1, y1, z1, mat) => {
    const c = box(x0, y0, z0, x1, y1, z1);
    cols.push(c);
    if (mat) c.mesh = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return c;
  };
  const floorAt = () => 0;
  const groundY = z => (z > 3 || z < -3) ? 0.15 : 0;

  // ---------- 街道 ----------
  mesh(new THREE.BoxGeometry(92, 0.2, 6), toon(0x34323f), 0, -0.1, 0);
  const walk = toon(0x8a8296);
  solid(-46, -0.2, 3, 46, 0.15, 7.2, walk);
  solid(-46, -0.2, -6.7, 46, 0.15, -3, walk);
  const white = toon(0xe8e6f0), yellow = toon(0xf2c14e);
  for (let z = -2.6; z <= 2.7; z += 0.9) mesh(new THREE.BoxGeometry(3.2, 0.02, 0.45), white, 0, 0.012, z);
  for (let x = -44; x <= 44; x += 4) if (Math.abs(x) > 3) mesh(new THREE.BoxGeometry(2, 0.02, 0.12), yellow, x, 0.012, 0);
  solid(-47, -1, -30, -40, 40, 30); solid(40, -1, -30, 47, 40, 30);

  // 窗戶貼圖
  const wc = document.createElement('canvas');
  wc.width = 64; wc.height = 128;
  {
    const g = wc.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = Math.random() < 0.42 ? ['#ffcf7a', '#ffb35c', '#ffe2a8'][Math.floor(Math.random() * 3)] : '#151a33';
      g.fillRect(x * 16 + 3, y * 16 + 4, 10, 9);
    }
  }
  const winTex = new THREE.CanvasTexture(wc);
  winTex.colorSpace = THREE.SRGBColorSpace;
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  const palette = [0x5b4b7a, 0x6e5a86, 0x4a4f78, 0x7a5a6e, 0x3f4a6a, 0x84667e];
  const roofMat = toon(0x2e2940);
  const building = (x0, x1, z0, z1, h) => {
    solid(x0, 0, z0, x1, h, z1);
    const t = winTex.clone();
    t.repeat.set(Math.max(1, Math.round((x1 - x0) / 3)), Math.max(1, Math.round(h / 3.4)));
    t.offset.set(Math.random(), Math.random());
    t.needsUpdate = true;
    const side = toon(palette[Math.floor(Math.random() * palette.length)], { emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), [side, side, roofMat, roofMat, side, side]);
    m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    scene.add(m);
  };
  for (const [a, b, z0, z1] of [[-42, -3.4, -22, -6.7], [3.4, 42, -22, -6.7], [-42, 42, 7.2, 22]]) {
    let x = a;
    while (x < b - 1) { const w = Math.min(rand(5, 9), b - x); building(x, x + w, z0, z1, rand(7, 19)); x += w + 0.4; }
  }
  building(-3, 3, -22, -6.7, 12);
  // 陽台、書店
  solid(-1.4, 4.3, -6.7, 1.4, 4.45, -4.3, toon(0x6a6070));
  mesh(new THREE.BoxGeometry(2.8, 0.6, 0.06), toon(0x3a3348), 0, 4.75, -4.32);
  for (const x of [-0.9, 0.9]) {
    mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 10), toon(0xb8643c), x, 4.6, -4.7);
    mesh(new THREE.ConeGeometry(0.2, 0.4, 7), toon(0x4f8a52), x, 4.95, -4.7);
  }
  mesh(new THREE.PlaneGeometry(1.6, 2.3), new THREE.MeshBasicMaterial({ color: 0xffc77a }), 0, 1.3, -6.68);
  mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: glyphTexture('書', { bg: '#2a2140', ink: '#ffd89a', border: '#ffd89a' }) }), 0, 3.2, -6.68);
  // 17:03 看板
  {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#120c18'; g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#ff5a4e'; g.font = '700 70px ui-monospace,Menlo,Consolas,monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff5a4e'; g.shadowBlur = 16;
    g.fillText('17:03', 128, 52);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    mesh(new THREE.PlaneGeometry(3.2, 1.2), new THREE.MeshBasicMaterial({ map: t }), 9, 7.5, -6.66);
  }
  // 紅綠燈與路燈
  const pole = toon(0x2b2836);
  mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 8), pole, 2.2, 1.95, 3.4);
  mesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), pole, 2.2, 3.6, 3.4);
  mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b3b }), 2.05, 3.85, 3.4);
  mesh(new THREE.BoxGeometry(0.22, 0.4, 0.1), pole, 1.6, 2.6, 3.4);
  mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0x46e08a }), 1.6, 2.5, 3.46);
  for (const [x, z] of [[-16, 6.6], [16, 6.6], [-22, -6.2], [20, -6.2]]) {
    mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), pole, x, 2.25, z);
    mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }), x, 4.4, z);
    const l = new THREE.PointLight(0xffc27a, 14, 12, 1.6);
    l.position.set(x, 4.2, z);
    scene.add(l);
    solid(x - 0.12, 0, z - 0.12, x + 0.12, 4.3, z + 0.12);
  }
  // 公車亭
  const shelter = toon(0x4a5a6a);
  for (const [x, z] of [[-10.9, 4.3], [-7.1, 4.3], [-10.9, 6.5], [-7.1, 6.5]]) solid(x - 0.06, 0, z - 0.06, x + 0.06, 2.48, z + 0.06, shelter);
  solid(-11.1, 2.48, 4.1, -6.9, 2.6, 6.7, shelter);
  solid(-11, 0.15, 6.45, -7, 2.48, 6.55, new THREE.MeshStandardMaterial({ color: 0x9fc4e0, transparent: true, opacity: 0.25 }));
  solid(-10.4, 0.15, 5.8, -7.6, 0.55, 6.3, toon(0x6b4f3a));

  // ---------- 凝結的雨 ----------
  const N = 3600;
  const rain = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 3), new THREE.MeshBasicMaterial({ color: 0xc4d8ff, transparent: true, opacity: 0.55 }), N);
  const rx = new Float32Array(N), ry = new Float32Array(N), rz = new Float32Array(N), r0 = new Float32Array(N * 3), rAlive = new Uint8Array(N);
  for (let i = 0; i < N; i++) { r0[i * 3] = rand(-30, 30); r0[i * 3 + 1] = rand(0.3, 18); r0[i * 3 + 2] = rand(-9, 9.5); }
  const dm = new THREE.Matrix4(), dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.12)), dsOn = V(1, 1, 1), dsOff = V(0, 0, 0), dp = V();
  const setDrop = i => { dp.set(rx[i], ry[i], rz[i]); dm.compose(dp, dq, rAlive[i] ? dsOn : dsOff); rain.setMatrixAt(i, dm); };
  const resetRain = () => { for (let i = 0; i < N; i++) { rx[i] = r0[i * 3]; ry[i] = r0[i * 3 + 1]; rz[i] = r0[i * 3 + 2]; rAlive[i] = 1; setDrop(i); } rain.instanceMatrix.needsUpdate = true; };
  resetRain();
  scene.add(rain);

  // 凝得特別緊、可以踩的雨滴
  const clusterPts = [];
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const cluster = (x, y, z) => {
    solid(x - 0.45, y - 0.12, z - 0.45, x + 0.45, y, z + 0.45);
    for (let i = 0; i < 26; i++) clusterPts.push(x + rand(-0.42, 0.42), y + rand(-0.1, 0.25), z + rand(-0.42, 0.42));
    mesh(new THREE.RingGeometry(0.32, 0.44, 20), ringMat, x, y + 0.01, z).rotation.x = -Math.PI / 2;
  };
  cluster(-4.6, 0.95, 5.0); cluster(-5.6, 1.7, 6.0); cluster(-6.5, 2.35, 4.9);
  cluster(18.6, 1.0, -4.3); cluster(19.6, 2.05, -5.4);
  // 凝結的閃電
  const boltNodes = [];
  for (let i = 0; i < 10; i++) boltNodes.push(V(20.4 + (i % 2 ? 0.9 : -0.6) + i * 0.15, 3.1 + i * 1.1, -5 + (i % 2 ? -0.7 : 0.6)));
  const boltCols = boltNodes.map(n => solid(n.x - 0.42, n.y - 0.14, n.z - 0.42, n.x + 0.42, n.y, n.z + 0.42));
  for (const n of boltNodes) for (let i = 0; i < 10; i++) clusterPts.push(n.x + rand(-0.4, 0.4), n.y + rand(-0.05, 0.15), n.z + rand(-0.4, 0.4));
  const cdrops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.MeshBasicMaterial({ color: 0xbff0ff }), clusterPts.length / 3);
  for (let i = 0; i < clusterPts.length / 3; i++) { dm.makeTranslation(clusterPts[i * 3], clusterPts[i * 3 + 1], clusterPts[i * 3 + 2]); cdrops.setMatrixAt(i, dm); }
  scene.add(cdrops);
  const bolt = new THREE.Group();
  {
    const pts = [V(20, 4.3, -5), ...boltNodes, V(23, 18, -3), V(21.5, 22, -6), V(24, 27, -4)];
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(path, 160, 0.07, 6, false), new THREE.MeshBasicMaterial({ color: 0xf4f0ff })));
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(path, 160, 0.28, 8, false), new THREE.MeshBasicMaterial({ color: 0xb59cff, transparent: true, opacity: 0.25, depthWrite: false })));
    const l = new THREE.PointLight(0xc8b8ff, 40, 22, 1.4);
    l.position.set(21, 9, -5);
    bolt.add(l);
  }
  scene.add(bolt);
  mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), pole, 20, 2.25, -5);
  const cloudMat = toon(0x3b3150);
  for (let i = 0; i < 14; i++) {
    const s = mesh(new THREE.SphereGeometry(rand(3, 6), 10, 8), cloudMat, rand(-40, 40), rand(26, 32), rand(-30, 10));
    s.scale.y = 0.4;
  }

  // ---------- 凝結的鳥 ----------
  const birdMat = toon(0x4b4766), beakMat = toon(0xe8a23a);
  const birds = [];
  const bird = (x, y, z, rot, platform) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), birdMat);
    body.scale.set(1.6, 0.8, 0.9);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), birdMat);
    head.position.set(0.32, 0.1, 0);
    g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 5), beakMat);
    beak.position.set(0.46, 0.08, 0);
    beak.rotation.z = -Math.PI / 2;
    g.add(beak);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.03, 0.75), birdMat);
      w.position.set(-0.05, 0.16, s * 0.4);
      w.rotation.x = s * 0.7;
      g.add(w);
    }
    g.rotation.y = rot;
    scene.add(g);
    const b = { g, bx: x, by: y, bz: z, x, y, z, dir: V(Math.cos(rot), 0, -Math.sin(rot)), col: platform ? box(0, 0, 0, 0, 0, 0) : null };
    if (b.col) cols.push(b.col);
    birds.push(b);
    return b;
  };
  const placeBird = b => {
    b.g.position.set(b.x, b.y, b.z);
    if (b.col) { b.col.min.set(b.x - 0.45, b.y - 0.05, b.z - 0.38); b.col.max.set(b.x + 0.45, b.y + 0.14, b.z + 0.38); }
  };
  for (const [x, y, z, r] of [[13.6, 1.05, 5.8, 2.6], [12.6, 1.85, 4.6, 2.9], [11.5, 2.6, 5.7, 2.4], [10.6, 3.25, 4.5, 3.0], [9.3, 3.9, 6.2, 2.7]]) bird(x, y, z, r, true);
  for (let i = 0; i < 12; i++) bird(rand(-14, 14), rand(7, 13), rand(-4, 5), rand(0, 6), false);

  // ---------- 可以互動的東西 ----------
  const truck = new THREE.Group();
  {
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); truck.add(m); return m; };
    add(new THREE.BoxGeometry(3.3, 2.8, 2.4), toon(0xe9e6ee), -0.85, 1.75, 0);
    add(new THREE.BoxGeometry(3.32, 0.35, 2.42), toon(0x3d6fd1), -0.85, 1.5, 0);
    add(new THREE.BoxGeometry(1.7, 2.2, 2.3), toon(0x3d6fd1), 1.65, 1.45, 0);
    add(new THREE.BoxGeometry(0.05, 0.9, 2.0), new THREE.MeshBasicMaterial({ color: 0x1a2030 }), 2.51, 1.95, 0);
    for (const z of [-0.8, 0.8]) add(new THREE.BoxGeometry(0.06, 0.22, 0.4), new THREE.MeshBasicMaterial({ color: 0xfff3c0 }), 2.52, 0.75, z);
    for (const x of [-1.8, 0.2, 1.7]) for (const z of [-1.15, 1.15]) add(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), toon(0x1e1c24), x, 0.42, z).rotation.x = Math.PI / 2;
    add(new THREE.SphereGeometry(0.17, 10, 8), toon(0xf0d0b8), 1.85, 2.1, -0.45);
    add(new THREE.BoxGeometry(0.02, 0.16, 0.09), new THREE.MeshBasicMaterial({ color: 0x9ad7ff }), 2.08, 1.92, -0.4);
    const hl = new THREE.PointLight(0xfff0c0, 10, 10, 1.6);
    hl.position.set(3.2, 0.9, 0);
    truck.add(hl);
  }
  truck.position.z = LANE;
  scene.add(truck);
  const truckCol = box(0, 0, 0, 0, 0, 0);
  cols.push(truckCol);

  const heroine = makeGirl({ hair: 0x3b2a2e, top: 0xf6f2ea, skirt: 0x2f3e5c, accent: 0xf2c14e, leg: 0x23212e, eye: 0x5b3f33 });
  {
    const u = new THREE.Group();
    u.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 6), toon(0x3a2a22)));
    const can = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.36, 12, 1, true), toon(0xf6c33b, { side: THREE.DoubleSide }));
    can.position.y = 0.38;
    u.add(can);
    u.position.set(0.24, 1.98, 0.18);
    u.rotation.set(0.12, 0, -0.15);
    heroine.group.add(u);
    heroine.armR.rotation.set(-2.45, 0, 0.25);
  }
  heroine.group.rotation.y = Math.PI;
  scene.add(heroine.group);

  const potG = new THREE.Group();
  potG.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 10), toon(0xb8643c)));
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 7), toon(0x4f8a52));
  leaf.position.y = 0.3;
  potG.add(leaf);
  potG.rotation.z = 0.5;
  scene.add(potG);
  const shards = new THREE.Group();
  scene.add(shards);

  const ballM = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), toon(0xe2483d));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.04, 6, 20), toon(0xffffff));
  ballM.add(band);
  scene.add(ballM);
  const boxM = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), toon(0xc89b63));
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.72), toon(0xe8dcc2));
  tape.position.y = 0.12;
  boxM.add(tape);
  scene.add(boxM);
  const boxCol = box(0, 0, 0, 0, 0, 0);
  cols.push(boxCol);

  const paperTex = (() => {
    const c = document.createElement('canvas');
    c.width = 96; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#fbf4e2'; g.fillRect(0, 0, 96, 128);
    g.strokeStyle = '#c9b48f'; g.lineWidth = 2;
    for (let y = 26; y < 120; y += 14) { g.beginPath(); g.moveTo(12, y); g.lineTo(84, y); g.stroke(); }
    g.fillStyle = '#d0505a'; g.fillRect(12, 8, 30, 8);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const diaries = [V(-8.4, 3.2, 5.0), V(9.3, 4.6, 6.2), V(boltNodes[9].x, boltNodes[9].y + 0.8, boltNodes[9].z)].map((p, i) => {
    const m = mesh(new THREE.PlaneGeometry(0.45, 0.6), new THREE.MeshBasicMaterial({ map: paperTex, side: THREE.DoubleSide }), p.x, p.y, p.z);
    const glow = glyphSprite('晴', '#fff6d8', '#ffcf5a', 0.5);
    glow.position.set(p.x, p.y + 0.55, p.z);
    scene.add(glow);
    return { p, m, glow, i, got: false };
  });

  // ---------- 狀態 ----------
  const hero = makeTraveler({ cloak: 0x2a4f6b, scarf: 0xff8f6b });
  scene.add(hero.group);
  const P = { p: V(3.5, 0.15, 5.4), v: V(), r: 0.3, h: 1.65, onGround: false, face: Math.PI, phase: 0 };
  input.yaw = Math.PI / 2 + 0.2; input.pitch = 0.3;
  const W = {};
  let mode = 'intro', charges = 3, changed = null, holding = null, finalT = 0, endT = 0, simAcc = 0;
  const zone = { on: false, t: 0, c: V(), act: null, drops: [] };
  const found = new Set(store(SOL_KEY) || []);
  let diaryCount = 0;
  const zoneMesh = mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 0);
  zoneMesh.visible = false;
  const zoneRing = mesh(new THREE.RingGeometry(0.96, 1, 48), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0);
  zoneRing.rotation.x = -Math.PI / 2;
  zoneRing.visible = false;

  const tagG = new Bubble(hud, 'tag'), tagT = new Bubble(hud, 'tag'), tagP = new Bubble(hud, 'tag');
  const toastEl = $('toast');
  let toastT = 0;
  const toast = t => { toastEl.textContent = t; toastEl.classList.add('on'); toastT = 2.4; };

  function reset() {
    W.girl = { x: 0, y: 0.15, z: 4.2, t: 0, stopBy: false, stopped: false, arrived: false, advanced: false, phase: 1.1 };
    W.truck = { front: -11.5, v: 6, t: 0, braking: false, braked: false, advanced: false };
    W.pot = { x: 0, y: 4.0, z: -4.0, vy: -1, t: 0, broken: false };
    W.ball = { x: 10.0, y: 3.6, z: 5.4, vx: -1.2, vy: 1.5, vz: -0.6, hs: 0.22, rest: false, held: false, name: '皮球' };
    W.box = { x: -9, y: 2.6, z: 5.5, hs: 0.35, held: false, name: '紙箱' };
    for (const b of birds) { b.x = b.bx; b.y = b.by; b.z = b.bz; b.gone = false; b.g.visible = true; placeBird(b); }
    bolt.visible = true;
    for (const c of boltCols) c.off = false;
    shards.clear();
    resetRain();
    charges = 3; changed = null; holding = null; finalT = 0; simAcc = 0;
    zone.on = false; zoneMesh.visible = zoneRing.visible = false;
    P.p.set(3.5, 0.15, 5.4); P.v.set(0, 0, 0); P.face = Math.PI;
    $('result').classList.remove('on');
    hud.classList.remove('final');
    mode = 'play';
    syncHud();
  }

  function syncHud() {
    $('charges').textContent = '◆'.repeat(charges) + '◇'.repeat(3 - charges);
    $('change').textContent = changed ? `改動了「${W[changed].name}」` : '還沒動過任何東西';
    $('diary').textContent = `${diaryCount} / 3`;
    $('sols').textContent = `${found.size} / 4`;
  }

  // ---------- 模擬 ----------
  const obstacles = () => [W.box, W.ball].filter(o => !o.held && (o !== W.ball || o.rest || o.y < 0.8));
  function stepGirl(dt) {
    const g = W.girl;
    g.t += dt;
    if (g.stopped || g.arrived) return;
    for (const o of obstacles()) {
      if (Math.abs(o.x - g.x) < o.hs + 0.35 && o.z < g.z && (g.z - 0.35) - (o.z + o.hs) < 0.08 && o.y < g.y + 1) { g.stopped = true; g.stopBy = true; return; }
    }
    g.z -= 1.2 * dt;
    g.phase += dt * 7.5;
    if (g.z <= -5.4) { g.z = -5.4; g.arrived = true; }
    g.y = groundY(g.z);
  }
  function stepTruck(dt) {
    const t = W.truck;
    t.t += dt;
    if (t.v <= 0) return;
    t.front += t.v * dt;
    if (t.braking) t.v = Math.max(0, t.v - 12 * dt);
    for (const o of obstacles()) {
      if (Math.abs(o.z - LANE) < 1.2 + o.hs && o.y < 1.6 && o.x + o.hs > t.front - 5 && o.x - o.hs < t.front) {
        if (!t.braking) { t.braking = true; t.braked = true; }
        o.x = t.front + o.hs;
      }
    }
  }
  function stepPot(dt) {
    const p = W.pot;
    p.t += dt;
    if (p.broken) return;
    p.vy -= 9.8 * dt;
    p.y += p.vy * dt;
    if (p.y <= groundY(p.z) + 0.15) {
      p.broken = true;
      for (let i = 0; i < 7; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(rand(0.06, 0.14), 0.05, rand(0.06, 0.14)), toon(i < 5 ? 0xb8643c : 0x4f8a52));
        s.position.set(p.x + rand(-0.4, 0.4), groundY(p.z) + 0.03, p.z + rand(-0.4, 0.4));
        s.rotation.y = rand(0, 3);
        shards.add(s);
      }
    }
  }
  function stepBall(dt) {
    const b = W.ball;
    if (b.held || b.rest) return;
    b.vy -= 9.8 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const f = groundY(b.z) + b.hs;
    if (b.y < f) {
      b.y = f; b.vy = -b.vy * 0.45; b.vx *= 0.7; b.vz *= 0.7;
      if (Math.abs(b.vy) < 0.6) { b.vy = 0; if (Math.hypot(b.vx, b.vz) < 0.15) b.rest = true; }
    }
  }
  function stepBird(b, dt) {
    if (b.gone) return;
    b.x += b.dir.x * 5 * dt; b.z += b.dir.z * 5 * dt; b.y += 2.2 * dt;
    if (b.y > 30) { b.gone = true; b.g.visible = false; if (b.col) b.col.off = true; }
    placeBird(b);
  }
  function simStep(dt, act) {
    if (act.girl) stepGirl(dt);
    if (act.truck) stepTruck(dt);
    if (act.pot) stepPot(dt);
    if (act.ball) stepBall(dt);
    for (const b of act.birds) stepBird(b, dt);
    const g = W.girl, t = W.truck, p = W.pot;
    if (act.truck && t.v > 0.3 && Math.abs(g.z - LANE) < 1.55 && t.front > g.x - 0.35 && t.front - 5 < g.x + 0.35) return fail('truck');
    if (act.pot && !p.broken && Math.hypot(p.x - g.x, p.z - g.z) < 0.5 && p.y < g.y + 1.85 && p.y > g.y) return fail('pot');
    return true;
  }
  function runSim(dt, act) {
    simAcc += dt;
    while (simAcc >= SIM_DT) {
      simAcc -= SIM_DT;
      if (simStep(SIM_DT, act) !== true) return false;
    }
    return true;
  }

  const distToTruck = c => {
    const t = W.truck;
    const qx = clamp(c.x, t.front - 5, t.front), qy = clamp(c.y, 0, 3), qz = clamp(c.z, LANE - 1.2, LANE + 1.2);
    return Math.hypot(c.x - qx, c.y - qy, c.z - qz);
  };
  function unfreeze() {
    if (mode !== 'play' || zone.on) return;
    if (charges <= 0) { toast('局部解凍用完了。按 R 重來，或按 Enter 讓全城解凍'); return; }
    charges--;
    const c = V(P.p.x, P.p.y + 0.9, P.p.z);
    const g = W.girl, p = W.pot, b = W.ball;
    const act = {
      girl: c.distanceTo(V(g.x, g.y + 0.9, g.z)) < R_ZONE,
      truck: distToTruck(c) < R_ZONE,
      pot: c.distanceTo(V(p.x, p.y, p.z)) < R_ZONE,
      ball: !b.held && c.distanceTo(V(b.x, b.y, b.z)) < R_ZONE,
      birds: birds.filter(x => !x.gone && c.distanceTo(V(x.x, x.y, x.z)) < R_ZONE),
      bolt: bolt.visible && boltNodes.some(n => c.distanceTo(n) < R_ZONE),
    };
    if (act.girl) g.advanced = true;
    if (act.truck) W.truck.advanced = true;
    if (act.bolt) { bolt.visible = false; for (const k of boltCols) k.off = true; toast('閃電消失了——它本來就只存在一瞬間'); }
    if (act.birds.length) toast('鳥飛走了……');
    zone.drops = [];
    for (let i = 0; i < N; i++) if (rAlive[i] && Math.hypot(rx[i] - c.x, ry[i] - c.y, rz[i] - c.z) < R_ZONE) zone.drops.push(i);
    zone.on = true; zone.t = 0; zone.c.copy(c); zone.act = act; simAcc = 0;
    zoneMesh.position.copy(c); zoneRing.position.set(c.x, P.p.y + 0.03, c.z);
    zoneMesh.visible = zoneRing.visible = true;
    syncHud();
  }
  function fallRain(dt, list) {
    const fall = (i) => {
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
    if (holding) { toast('先把手上的東西放下吧'); return; }
    mode = 'final'; finalT = 0; simAcc = 0;
    bolt.visible = false;
    for (const k of boltCols) k.off = true;
    hud.classList.add('final');
  }
  const FINAL_ACT = () => ({ girl: true, truck: true, pot: true, ball: true, birds: birds, bolt: true });
  function fail(kind) {
    mode = 'end'; endT = 0;
    zone.on = false; zoneMesh.visible = zoneRing.visible = false;
    $('rk').textContent = '失敗';
    $('rt').textContent = kind === 'truck' ? `17:03:0${Math.min(9, Math.floor(finalT))}　卡車沒有停下來。` : '她抬頭的那一刻，花盆已經落下。';
    $('rp').textContent = kind === 'truck' ? '時間又停住了。換個方法：也許該讓別的東西先動起來。' : '她走得太快了。還有什麼東西，也在等時間恢復？';
    renderSols([]);
    return false;
  }
  function succeed() {
    mode = 'end'; endT = 0;
    const got = [];
    if (W.truck.braked) got.push('brake'); else if (W.truck.advanced) got.push('pass');
    if (W.girl.stopBy) got.push('stop'); else if (W.girl.advanced) got.push('ahead');
    const fresh = got.filter(id => !found.has(id));
    for (const id of got) found.add(id);
    store(SOL_KEY, [...found]);
    $('rk').textContent = fresh.length ? '找到新解法' : '成功';
    $('rt').textContent = W.girl.stopBy ? '晚晴停下了腳步。卡車從她面前開了過去。' : '雨還在下。晚晴走過了路口。';
    $('rp').textContent = found.size >= 4 ? '四種解法都找到了。她回頭看了一眼——好像看見了你。' : '她平安了。不過，這不是唯一的方法。';
    renderSols(got);
    syncHud();
  }
  function renderSols(now) {
    $('rs').innerHTML = SOLS.map(s => {
      const has = found.has(s.id);
      return `<li class="${now.includes(s.id) ? 'now' : has ? 'has' : ''}"><b>${has ? s.name : '？？？'}</b><span>${s.hint}</span></li>`;
    }).join('');
  }

  // ---------- 拿起／放下 ----------
  const MOV = { box: () => W.box, ball: () => W.ball };
  function interact() {
    if (mode !== 'play') return;
    const c = V(P.p.x, P.p.y + 0.9, P.p.z);
    if (holding) {
      const o = W[holding];
      const x = P.p.x + Math.sin(P.face) * 1.2, z = P.p.z + Math.cos(P.face) * 1.2;
      boxCol.off = true;
      const h = dropHeight(x, z, o.hs, cols, floorAt, P.p.y + 1.2);
      boxCol.off = false;
      o.x = x; o.z = z; o.y = holding === 'ball' ? h + o.hs : h;
      o.held = false;
      if (holding === 'ball') { o.rest = true; o.vx = o.vy = o.vz = 0; }
      holding = null;
      return;
    }
    const near = nearest(c);
    if (!near) return;
    if (near.diary) {
      near.diary.got = true; near.diary.m.visible = false; near.diary.glow.visible = false;
      diaryCount++;
      $('nk').textContent = `晚晴的日記　${near.diary.i + 1} / 3`;
      $('nt').textContent = DIARY[near.diary.i];
      $('note').classList.add('on');
      mode = 'note';
      syncHud();
      return;
    }
    if (changed && changed !== near.key) { toast(`只能改動一樣東西：你已經動過「${W[changed].name}」了`); return; }
    changed = near.key; holding = near.key;
    W[near.key].held = true;
    syncHud();
  }
  function nearest(c) {
    let best = null, bd = 2.1;
    for (const key of Object.keys(MOV)) {
      const o = MOV[key]();
      const d = c.distanceTo(V(o.x, o.y + (key === 'box' ? o.hs : 0), o.z));
      if (d < bd) { bd = d; best = { key, text: `${changed && changed !== key ? '（已鎖定）' : '拿起'}「${o.name}」` }; }
    }
    for (const d of diaries) {
      if (d.got) continue;
      const dd = c.distanceTo(d.p);
      if (dd < bd) { bd = dd; best = { diary: d, text: '撿起日記' }; }
    }
    return best;
  }

  // ---------- 主迴圈 ----------
  if (location.search.includes('debug')) window.__fz = { W, P, unfreeze, cityResume, interact, reset, found, get mode() { return mode; }, get zone() { return zone.on; } };
  const promptEl = $('prompt');
  const CINE_POS = V(6.2, 2.4, 6.3), CINE_LOOK = V(-4, 1.0, 1.4);
  let last = performance.now(), raf = 0;
  reset();
  mode = 'intro';
  const loop = now => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    const time = now / 1000;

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
      if (input.pressed('KeyE')) interact();
      if (input.pressed('KeyR')) reset();
      animateWalk(hero, P.phase, P.onGround ? Math.min(1, w.amt) : 0.3);
    } else {
      P.v.x = P.v.z = 0;
      if (mode === 'end' && endT > 0.6 && input.pressed('KeyR')) reset();
      else if (mode === 'note' && input.pressed('KeyE', 'Escape', 'Enter')) { $('note').classList.remove('on'); mode = 'play'; }
    }
    if (mode !== 'intro') moveBody(P, dt, cols, floorAt);
    if (P.p.y < -5) P.p.set(3.5, 0.15, 5.4);

    // 局部解凍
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
    // 全城解凍
    if (mode === 'final') {
      finalT += dt;
      fallRain(dt, null);
      const ok = runSim(dt, FINAL_ACT());
      if (ok && finalT >= FINAL_T) succeed();
    }
    if (mode === 'end') {
      endT += dt;
      if (endT > 0.9) $('result').classList.add('on');
    }

    // 同步模型
    const g = W.girl, t = W.truck, p = W.pot;
    heroine.group.position.set(g.x, g.y, g.z);
    animateWalk(heroine, g.phase, g.stopped || g.arrived ? 0.1 : 0.8);
    heroine.armR.rotation.x = -2.45;
    truck.position.x = t.front - 2.5;
    truckCol.min.set(t.front - 5, 0, LANE - 1.2); truckCol.max.set(t.front, 3.05, LANE + 1.2);
    potG.visible = !p.broken;
    potG.position.set(p.x, p.y, p.z);
    for (const key of ['box', 'ball']) {
      const o = W[key], m = key === 'box' ? boxM : ballM;
      if (o.held) m.position.set(P.p.x, P.p.y + 2.1 + (key === 'box' ? 0 : o.hs), P.p.z);
      else m.position.set(o.x, o.y, o.z);
      if (key === 'box') { m.position.y += o.held ? 0 : o.hs; boxCol.off = o.held; boxCol.min.set(o.x - o.hs, o.y, o.z - o.hs); boxCol.max.set(o.x + o.hs, o.y + o.hs * 2, o.z + o.hs); }
    }
    hero.group.position.copy(P.p);
    hero.group.rotation.y = P.face;
    for (const d of diaries) if (!d.got) { d.m.rotation.y = time * 1.2 + d.i; d.glow.position.y = d.p.y + 0.55 + Math.sin(time * 2 + d.i) * 0.08; }

    // 提示
    const near = mode === 'play' ? (holding ? { text: `放下「${W[holding].name}」` } : nearest(V(P.p.x, P.p.y + 0.9, P.p.z))) : null;
    if (near) { promptEl.innerHTML = `<kbd>E</kbd>${near.text}`; promptEl.classList.add('on'); }
    else promptEl.classList.remove('on');

    // 時鐘與標籤
    const clockT = mode === 'final' || mode === 'end' ? finalT : 0;
    $('clock').textContent = `17:03:${String(Math.floor(clockT)).padStart(2, '0')}.${String(Math.floor((clockT % 1) * 100)).padStart(2, '0')}`;
    $('zone').textContent = zone.on ? `局部時間流動中　${Math.max(0, ZONE_T - zone.t).toFixed(1)} 秒` : '';
    const lab = (b, on, text, pos) => { if (on) { b.el.textContent = text; b.el.classList.add('on'); } else b.el.classList.remove('on'); b.update(0, pos, cam, size); };
    lab(tagG, mode !== 'intro', g.t > 0 && mode === 'play' ? `晚晴　+${g.t.toFixed(1)} 秒` : '晚晴', V(g.x, g.y + 2.5, g.z));
    lab(tagT, t.t > 0 && mode === 'play', `卡車　+${t.t.toFixed(1)} 秒`, V(t.front - 2.5, 3.5, LANE));
    lab(tagP, p.t > 0 && !p.broken && mode === 'play', `花盆　+${p.t.toFixed(1)} 秒`, V(p.x, p.y + 0.5, p.z));

    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }

    // 鏡頭
    if (mode === 'final' || (mode === 'end' && finalT > 0)) {
      cam.position.lerp(CINE_POS, 1 - Math.exp(-3 * dt));
      cam.lookAt(CINE_LOOK);
    } else followCamera(cam, input, P.p, dt, 1.3, cols);
    sky.position.copy(cam.position);
    renderer.render(scene, cam);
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
    if (act === 'start') { $('intro').classList.remove('on'); mode = 'play'; toast('先四處看看。凝結的雨滴可以踩。'); }
    else if (act === 'retry') reset();
    else if (act === 'close') { $('note').classList.remove('on'); mode = 'play'; }
    else if (act === 'exit') { dispose(); exit(); }
  });
  syncHud();
  return dispose;
}
