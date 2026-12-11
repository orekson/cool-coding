// 原型 B《漢字煉成》：讀取萬物得到部首，組字，讓小篆念出來
import {
  THREE, toon, glyphCube, glyphSprite, glyphTexture, makeGirl, makeTraveler, animateWalk,
  setupRenderer, Input, box, moveBody, dropHeight, followCamera, Bubble, clamp, rand,
} from './common.js';

export const CHARS = '日月木喬山石火人休林明岩橋炎言漢字煉成';

const RECIPES = [
  { a: '人', b: '木', r: '休', note: '存檔點：人靠著樹休息' },
  { a: '木', b: '木', r: '林', note: '長出小樹林，又能讀出更多「木」' },
  { a: '日', b: '月', r: '明', note: '日月同輝：會跟著你的光' },
  { a: '山', b: '石', r: '岩', note: '造出一塊可以踩的巨岩（最多兩塊）' },
  { a: '木', b: '喬', r: '橋', note: '在河上架一座橋' },
  { a: '火', b: '火', r: '炎', note: '燒掉擋路的東西' },
];
const recipeFor = (x, y) => RECIPES.find(r => (r.a === x && r.b === y) || (r.a === y && r.b === x));
const recipeOf = ch => RECIPES.find(r => r.r === ch);

const PAPER = { bg: '#f6eedc', ink: '#2b1d14', border: '#2b1d14' };
const STONE = { bg: '#a39b8f', ink: '#3a322a', border: '#5d554b' };
const GOLD = { bg: '#fff3c9', ink: '#8a4b12', border: '#c98a2b' };

const HUD = `
<div class="stage"></div>
<div class="hud hz">
  <div class="topbar">
    <button class="pill" data-act="exit">← 選單</button>
    <div class="goal"><b>目標</b><span data-id="goal"></span></div>
  </div>
  <details class="dict" open><summary>小篆認得的字</summary><ul data-id="dict"></ul></details>
  <div class="prompt" data-id="prompt"></div>
  <div class="craft">
    <div class="formula" data-id="formula">點兩個部首來組字</div>
    <div class="inv" data-id="inv"></div>
    <button class="cast" data-id="cast" disabled>念出來 <kbd>R</kbd></button>
  </div>
  <div class="touch"><button data-key="KeyE">讀取</button><button data-key="Space">跳</button></div>
  <div class="toast" data-id="toast"></div>
  <div class="overlay on" data-id="intro">
    <div class="card">
      <p class="kicker">原型 B</p>
      <h2>漢字煉成</h2>
      <p>這個世界的萬物都是字。走近一棵樹、一塊石頭、一盞燈，就能把它「讀」成部首。</p>
      <p>把兩個部首合成新字，再讓言靈少女<b>小篆</b>念出來，字的意思就會變成真的。</p>
      <ul class="keys">
        <li><kbd>WASD</kbd> 移動　<kbd>空白</kbd> 跳　拖曳畫面轉鏡頭</li>
        <li><kbd>E</kbd> 讀取　<kbd>1</kbd>–<kbd>8</kbd> 或點擊選部首　<kbd>R</kbd> 念出來</li>
        <li class="touchonly">左半邊拖曳移動，右半邊拖曳轉鏡頭；右下角按鈕讀取、跳，點下方部首組字。</li>
      </ul>
      <button class="go" data-act="start">開始</button>
    </div>
  </div>
  <div class="overlay" data-id="end">
    <div class="card">
      <p class="kicker">原型結束</p>
      <h2>小篆學會了「言」</h2>
      <p>言，就是說出口的話。</p>
      <p data-id="endStats"></p>
      <div class="row"><button class="go" data-act="again">再玩一次</button><button class="ghost" data-act="exit">回選單</button></div>
    </div>
  </div>
</div>`;

export function start(root, exit) {
  root.innerHTML = HUD;
  const $ = id => root.querySelector(`[data-id="${id}"]`);
  if (innerWidth < 700) root.querySelector('.dict').open = false;
  const R = setupRenderer(root.querySelector('.stage'));
  const { renderer, cam, size } = R;
  const input = new Input(renderer.domElement, root);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9d7ea);
  const dayFog = new THREE.Fog(0xcfe6ea, 55, 170);
  const darkFog = new THREE.FogExp2(0x000000, 0.2);
  const litFog = new THREE.FogExp2(0x120c08, 0.06);
  scene.fog = dayFog;
  scene.add(new THREE.HemisphereLight(0xfff3dd, 0x587a4c, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.position.set(30, 50, 25);
  scene.add(sun);

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const cols = [];
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
  const solid = (x0, y0, z0, x1, y1, z1, mat) => {
    const c = box(x0, y0, z0, x1, y1, z1);
    cols.push(c);
    if (mat) c.mesh = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return c;
  };

  const M = {
    grass: toon(0x8cc47a), grass2: toon(0x9bcf86), dirt: toon(0xa47f57), stone: toon(0x9c968c),
    cliff: toon(0x8d8177), wood: toon(0x9a6b43), leaf: toon(0x4f9a5a), leaf2: toon(0x6db26a), trunk: toon(0x7a5536),
    thorn: toon(0x5a3a5f), snow: toon(0xffffff), mtn: toon(0x7d8fa8),
  };

  // ---------- 地形 ----------
  mesh(new THREE.BoxGeometry(84, 3, 38), M.grass, 0, -1.5, 26);        // 南岸 z 7..45
  mesh(new THREE.BoxGeometry(84, 3, 31), M.grass2, 0, -1.5, -15.5);    // 北岸 z -31..0
  mesh(new THREE.BoxGeometry(84, 2.4 + 3, 42), M.grass, 0, -0.3, -52); // 高台 z -73..-31，頂 2.4
  mesh(new THREE.BoxGeometry(84, 2.4, 0.06), M.dirt, 0, 1.2, -30.97);
  mesh(new THREE.BoxGeometry(84, 2.2, 0.06), M.dirt, 0, -1.1, 0.03);
  mesh(new THREE.BoxGeometry(84, 2.2, 0.06), M.dirt, 0, -1.1, 6.97);
  mesh(new THREE.BoxGeometry(84, 0.5, 7), M.dirt, 0, -2.25, 3.5);
  const water = mesh(new THREE.PlaneGeometry(84, 7), new THREE.MeshStandardMaterial({ color: 0x4aa3c8, transparent: true, opacity: 0.8, roughness: 0.15 }), 0, -0.45, 3.5);
  water.rotation.x = -Math.PI / 2;
  solid(-42, 0, -32, 42, 2.4, -31); // 高台的崖面

  const floorAt = (x, z) => {
    if (z > 0 && z < 7) return -2;
    if (z < -32) return (z < -50 && z > -54 && x < 1.2 && x > -3.4) ? -8 : 2.4;
    return 0;
  };
  // 邊界
  solid(-44, -5, -80, -33, 40, 50); solid(33, -5, -80, 44, 40, 50);
  solid(-44, -5, 37, 44, 40, 50); solid(-44, -5, -82, 44, 40, -71);

  // 遠山與雲
  for (let i = 0; i < 9; i++) {
    const x = -70 + i * 17 + rand(-4, 4), h = rand(28, 48), z = -120 - rand(0, 30);
    mesh(new THREE.ConeGeometry(h * 0.7, h, 7), M.mtn, x, h / 2 - 4, z);
    mesh(new THREE.ConeGeometry(h * 0.7 * 0.28, h * 0.28, 7), M.snow, x, h - 4 - h * 0.14 + 0.1, z);
  }
  const cloudMat = toon(0xffffff);
  for (let i = 0; i < 10; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rand(2, 3.5), 10, 8), cloudMat); s.position.set(k * 2.5, rand(-0.5, 0.5), rand(-1, 1)); c.add(s); }
    c.position.set(rand(-80, 80), rand(28, 40), rand(-100, 40));
    c.scale.y = 0.55;
    scene.add(c);
  }

  // 崖壁與荊棘
  for (const [a, b] of [[-33, -2.5], [2.5, 33]]) {
    solid(a, 0, -15.2, b, 14, -12.8);
    for (let x = a; x < b; x += 3.2) {
      const w = Math.min(3.4, b - x), h = rand(6.5, 9.5);
      mesh(new THREE.BoxGeometry(w, h, rand(2.4, 3.2)), M.cliff, x + w / 2, h / 2, -14 + rand(-0.3, 0.3));
    }
  }
  const thornCol = solid(-2.5, 0, -14.9, 2.5, 3.2, -12.7);
  const thorns = new THREE.Group();
  for (let i = 0; i < 46; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(rand(0.08, 0.16), rand(0.9, 1.8), 5), M.thorn);
    c.position.set(rand(-2.4, 2.4), rand(0.2, 2.8), rand(-14.6, -12.9));
    c.rotation.set(rand(-1.5, 1.5), rand(0, 6), rand(-1.5, 1.5));
    thorns.add(c);
  }
  for (let i = 0; i < 8; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(rand(0.5, 0.9), 0.07, 6, 16), M.thorn);
    t.position.set(rand(-2, 2), rand(0.5, 2.5), rand(-14.3, -13.2));
    t.rotation.set(rand(0, 3), rand(0, 3), 0);
    thorns.add(t);
  }
  scene.add(thorns);

  // 洞窟
  solid(-11, 2.4, -66, -3, 9.5, -44, M.cliff);
  solid(3, 2.4, -66, 11, 9.5, -44, M.cliff);
  solid(-3, 6, -66, 3, 9.5, -44, M.cliff);
  solid(-3, 2.4, -68, 3, 6, -66, M.cliff);
  mesh(new THREE.PlaneGeometry(4.6, 4), new THREE.MeshBasicMaterial({ color: 0x030202 }), -1.1, 2.415, -52).rotation.x = -Math.PI / 2;
  const caveFloor = mesh(new THREE.PlaneGeometry(6, 22), toon(0x6d6259), 0, 2.405, -55);
  caveFloor.rotation.x = -Math.PI / 2;

  // ---------- 可讀取的東西 ----------
  const things = [];
  const label = (ch, x, y, z, color, glow) => { const s = glyphSprite(ch, color, glow, 0.8); s.position.set(x, y, z); scene.add(s); return s; };
  const addThing = o => { o.cd = 0; o.sprite = o.ch ? label(o.ch, o.pos.x, o.pos.y + (o.lift ?? 2.6), o.pos.z) : null; things.push(o); return o; };

  const tree = (x, z, s = 1, decor = false) => {
    const y = floorAt(x, z);
    mesh(new THREE.CylinderGeometry(0.18 * s, 0.24 * s, 1.6 * s, 7), M.trunk, x, y + 0.8 * s, z);
    mesh(new THREE.ConeGeometry(1.2 * s, 1.9 * s, 8), M.leaf, x, y + 2.2 * s, z);
    mesh(new THREE.ConeGeometry(0.9 * s, 1.5 * s, 8), M.leaf2, x, y + 3.0 * s, z);
    solid(x - 0.25 * s, y, z - 0.25 * s, x + 0.25 * s, y + 3 * s, z + 0.25 * s);
    if (!decor) addThing({ pos: V(x, y, z), r: 2, ch: '木', give: '木', text: '讀取「木」', lift: 3.9 * s });
  };
  const rock = (x, z) => {
    const y = floorAt(x, z);
    const m = mesh(new THREE.DodecahedronGeometry(0.75, 0), M.stone, x, y + 0.45, z);
    m.scale.set(1.2, 0.8, 1);
    solid(x - 0.7, y, z - 0.6, x + 0.7, y + 0.9, z + 0.6);
    addThing({ pos: V(x, y, z), r: 2, ch: '石', give: '石', text: '讀取「石」', lift: 1.7 });
  };
  const lantern = (x, z) => {
    mesh(new THREE.BoxGeometry(0.5, 1.1, 0.5), M.stone, x, 0.55, z);
    mesh(new THREE.BoxGeometry(0.75, 0.5, 0.75), M.stone, x, 1.35, z);
    mesh(new THREE.ConeGeometry(0.6, 0.45, 4), M.stone, x, 1.82, z).rotation.y = Math.PI / 4;
    mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb347 }), x, 1.36, z);
    const l = new THREE.PointLight(0xffa040, 6, 6, 1.5); l.position.set(x, 1.4, z); scene.add(l);
    solid(x - 0.4, 0, z - 0.4, x + 0.4, 2, z + 0.4);
    addThing({ pos: V(x, 0, z), r: 2, ch: '火', give: '火', text: '讀取「火」', lift: 2.7 });
  };
  const tablet = (x, z, ch, line) => {
    const y = floorAt(x, z);
    mesh(new THREE.BoxGeometry(1.3, 1.8, 0.3), M.stone, x, y + 0.9, z);
    const face = mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshBasicMaterial({ map: glyphTexture(ch, STONE) }), x, y + 1.05, z + 0.16);
    face.rotation.y = 0;
    solid(x - 0.7, y, z - 0.2, x + 0.7, y + 1.8, z + 0.2);
    addThing({ pos: V(x, y, z + 0.4), r: 2.2, text: `讀石碑「${ch}」`, teach: ch, line });
  };

  // 南岸
  for (const [x, z] of [[-7, 18], [-9, 23], [8, 19], [11, 13], [-4, 30], [6, 31]]) tree(x, z);
  for (let x = -30; x <= 30; x += 4.5) { tree(x, 34 + rand(-1, 1), rand(1, 1.4), true); }
  for (let z = -26; z <= 30; z += 5) { if (z > -1 && z < 8) continue; tree(-30 + rand(-1, 1), z, rand(1, 1.5), true); tree(30 + rand(-1, 1), z, rand(1, 1.5), true); }
  // 喬木
  {
    const x = -19, z = 15;
    mesh(new THREE.CylinderGeometry(0.9, 1.3, 13, 9), M.trunk, x, 6.5, z);
    for (const [dx, dy, dz, r] of [[0, 13, 0, 4.5], [2.5, 11, 1.5, 3.2], [-2.6, 11.5, -1, 3.4], [0.5, 15.5, -0.5, 3]]) {
      mesh(new THREE.SphereGeometry(r, 12, 10), M.leaf2, x + dx, dy, z + dz);
    }
    solid(x - 1.1, 0, z - 1.1, x + 1.1, 12, z + 1.1);
    addThing({ pos: V(x, 0, z + 1.6), r: 2.6, ch: '喬', give: '喬', text: '讀取「喬」（高大的樹叫「喬木」）', lift: 3 });
  }
  rock(7, 11); rock(-11, 10);
  // 日晷
  {
    const x = 15, z = 25;
    mesh(new THREE.CylinderGeometry(0.5, 0.6, 1, 10), M.stone, x, 0.5, z);
    mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 20), toon(0xd9cfb8), x, 1.06, z);
    mesh(new THREE.BoxGeometry(0.06, 0.55, 0.5), toon(0x5d4a2a), x, 1.35, z).rotation.x = 0.6;
    solid(x - 0.6, 0, z - 0.6, x + 0.6, 1.1, z + 0.6);
    addThing({ pos: V(x, 0, z), r: 2.2, ch: '日', give: '日', text: '讀取日晷上的「日」', lift: 2.4 });
  }
  // 月池
  {
    const x = -13, z = 28;
    mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0x3a6fa0, roughness: 0.1 }), x, 0.03, z);
    mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0xf3f0dc }), x + 0.5, 0.08, z - 0.3).rotation.x = -Math.PI / 2;
    mesh(new THREE.TorusGeometry(2.4, 0.18, 6, 28), M.stone, x, 0.06, z).rotation.x = Math.PI / 2;
    addThing({ pos: V(x, 0, z), r: 3, ch: '月', give: '月', text: '讀取水中的「月」', lift: 2.2 });
  }
  tablet(3.5, 10.5, '橋', '「橋」……木頭加上高高的「喬」。我記住了！');

  // 北岸
  lantern(-5, -9); lantern(5, -9);
  tablet(-5.2, -11, '炎', '兩個「火」疊在一起，就是「炎」。好燙的字！');
  {
    const x = -16, z = -5;
    mesh(new THREE.BoxGeometry(3, 0.4, 2.4), M.wood, x, 0.2, z);
    mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), M.wood, x - 0.6, 0.9, z - 1);
    mesh(new THREE.BoxGeometry(1.2, 0.5, 0.08), toon(0xe6d4b0), x - 0.6, 1.5, z - 1);
    solid(x - 1.5, 0, z - 1.2, x + 1.5, 0.4, z + 1.2);
    addThing({ pos: V(x, 0.4, z), r: 2.4, ch: '山', give: '山', text: '望山台：讀取遠方的「山」', lift: 2.4 });
  }
  rock(12, -6);
  tree(14, -3); tree(-22, -8);
  // 荊棘後的空地
  tree(9, -22); tree(-9, -24); rock(13, -25); rock(-15, -20);
  // 高台上
  tree(-14, -38); tree(15, -40); rock(9, -36);

  // 神龕
  solid(-0.7, 2.4, -61.7, 0.7, 3.3, -60.3, M.stone);
  const shrineGlyph = glyphCube('言', 0.9, GOLD, 0xffc46b);
  shrineGlyph.position.set(0, 4.1, -61);
  scene.add(shrineGlyph);
  const shrineLight = new THREE.PointLight(0xffc46b, 5, 7, 1.5);
  shrineLight.position.set(0, 4.2, -60.5);
  scene.add(shrineLight);
  addThing({ pos: V(0, 2.4, -59.8), r: 2.4, text: '讀取「言」', shrine: true });

  // ---------- 角色 ----------
  const hero = makeTraveler();
  scene.add(hero.group);
  const girl = makeGirl({ hair: 0x2d2342, skirt: 0xc2413f, accent: 0xf1b43c, top: 0xfaf6ee, eye: 0x7a3e9a });
  girl.group.scale.setScalar(0.95);
  scene.add(girl.group);
  const P = { p: V(0, 0, 24), v: V(), r: 0.3, h: 1.65, onGround: false, face: Math.PI, phase: 0 };
  const G = { p: V(1.6, 0, 25.5), v: V(), r: 0.26, h: 1.55, onGround: false, face: Math.PI, phase: 0, stuck: 0, last: V() };
  input.yaw = 0;
  const bubble = new Bubble(root.querySelector('.hud'));
  const say = (t, d) => bubble.say(t, d);

  // ---------- 狀態 ----------
  const S = {
    inv: [], sel: [], known: new Set(['休', '林', '明', '岩']), learned: [],
    bridge: false, burnt: false, plateau: false, lit: false, done: false,
    checkpoint: V(0, 0, 14), rocks: [], casts: 0, started: false,
  };

  const toastEl = $('toast');
  let toastT = 0;
  const toast = t => { toastEl.textContent = t; toastEl.classList.add('on'); toastT = 2.2; };

  function renderDict() {
    $('dict').innerHTML = [...S.known].map(ch => {
      const r = recipeOf(ch);
      return `<li class="${S.learned.at(-1) === ch ? 'new' : ''}"><b>${ch}</b><span>${r.a}＋${r.b}</span><small>${r.note}</small></li>`;
    }).join('');
  }
  function renderInv() {
    const inv = $('inv');
    inv.innerHTML = Array.from({ length: 8 }, (_, i) => {
      const ch = S.inv[i];
      return ch ? `<button class="tile ${S.sel.includes(i) ? 'sel' : ''}" data-i="${i}"><span>${ch}</span><small>${i + 1}</small></button>` : '<span class="tile empty"></span>';
    }).join('');
    const f = $('formula'), c = $('cast');
    if (S.sel.length === 2) {
      const [x, y] = S.sel.map(i => S.inv[i]);
      const r = recipeFor(x, y);
      if (!r) { f.innerHTML = `${x}＋${y}＝<em>？</em>　合不起來`; c.disabled = true; }
      else if (!S.known.has(r.r)) { f.innerHTML = `${x}＋${y}＝<em>${r.r}</em>　小篆還不會念這個字`; c.disabled = true; }
      else { f.innerHTML = `${x}＋${y}＝<em>${r.r}</em>　${r.note}`; c.disabled = false; }
    } else {
      f.textContent = S.inv.length ? (S.sel.length ? '再選一個部首' : '點兩個部首來組字') : '靠近發光的字，按 E 讀取';
      c.disabled = true;
    }
  }
  function goal() {
    let g = '';
    if (!S.bridge) g = '過河：河太寬了，跳不過去。河邊的石碑也許有提示。';
    else if (!S.burnt) g = '往北走：路被荊棘擋住了。';
    else if (!S.plateau) g = '登上高台：崖壁太高，需要墊腳的東西。';
    else if (!S.lit) g = '洞窟裡一片漆黑，需要光。';
    else if (!S.done) g = '走進洞窟深處。';
    else g = '完成！';
    $('goal').textContent = g;
  }
  renderDict(); renderInv(); goal();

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
  const fly = (ch, style, glow, from, to, dur = 0.7, size = 0.55, done) => {
    const m = glyphCube(ch, size, style, glow);
    m.position.copy(from);
    scene.add(m);
    tween(dur, k => {
      const e = k * k * (3 - 2 * k);
      m.position.lerpVectors(from, to, e);
      m.position.y += Math.sin(k * Math.PI) * 1.4;
      m.rotation.set(k * 4, k * 7, 0);
    }, () => { scene.remove(m); if (done) done(); });
  };
  const ahead = d => V(P.p.x + Math.sin(P.face) * d, 0, P.p.z + Math.cos(P.face) * d);
  const girlHand = () => V(G.p.x, G.p.y + 1.4, G.p.z);

  function gain(ch, from) {
    if (S.inv.length >= 8) { toast('拿不下了：先用掉一些部首吧'); return false; }
    S.inv.push(ch);
    fly(ch, PAPER, 0xffd27a, from, V(P.p.x, P.p.y + 2.2, P.p.z), 0.55, 0.45);
    toast(`＋「${ch}」`);
    renderInv();
    return true;
  }

  // ---------- 字的效果 ----------
  const bridges = [];
  const EFFECT = {
    橋() {
      if (P.p.z < -6 || P.p.z > 14) { say('這裡沒有河可以架橋喔。'); return false; }
      const bx = clamp(Math.round(P.p.x), -28, 28);
      if (bridges.some(x => Math.abs(x - bx) < 4)) { say('這裡已經有橋了。'); return false; }
      bridges.push(bx);
      for (let i = 0; i < 9; i++) {
        const z = -0.4 + i * 0.97;
        const plank = glyphCube('橋', 1, { bg: '#c89663', ink: '#4a2c14', border: '#7a5030' });
        plank.scale.set(2.6, 0.22, 0.92);
        scene.add(plank);
        const from = girlHand(), to = V(bx, -0.1, z);
        plank.position.copy(from);
        tween(0.6, k => { plank.position.lerpVectors(from, to, k * k * (3 - 2 * k)); plank.position.y += Math.sin(k * Math.PI) * 2; }, null, i * 0.09);
      }
      for (const s of [-1, 1]) {
        const rail = mesh(new THREE.BoxGeometry(0.12, 0.12, 8.4), M.wood, bx + s * 1.25, 0.75, 3.5);
        rail.scale.y = 0.001;
        tween(0.4, k => { rail.scale.y = Math.max(0.001, k); }, null, 1);
        cols.push(box(bx + s * 1.25 - 0.08, 0, -0.8, bx + s * 1.25 + 0.08, 0.85, 7.8));
      }
      tween(1, () => {}, () => { cols.push(box(bx - 1.3, -0.4, -0.9, bx + 1.3, 0.01, 7.9)); });
      S.bridge = true;
      say('「橋」！');
      return true;
    },
    炎() {
      const near = !S.burnt && Math.hypot(P.p.x, P.p.z + 13.8) < 8;
      const target = near ? V(0, 0, -13.8) : ahead(2);
      const from = girlHand();
      fly('炎', { bg: '#ffcf8a', ink: '#a3220f', border: '#d4561a' }, 0xff6a2a, from, V(target.x, 1.5, target.z), 0.6, 0.7, () => {
        for (let i = 0; i < 40; i++) {
          const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshBasicMaterial({ color: [0xff5a1f, 0xffb02e, 0xffe07a][i % 3], transparent: true }));
          f.position.set(target.x + rand(-2.2, 2.2), rand(0, 1.5), target.z + rand(-1, 1));
          scene.add(f);
          const vy = rand(1.5, 3.5);
          tween(rand(0.8, 1.5), k => { f.position.y += vy * 0.016; f.material.opacity = 1 - k; f.rotation.x += 0.1; }, () => scene.remove(f));
        }
        if (near) {
          tween(1.4, k => { thorns.scale.set(1 - k * 0.6, 1 - k, 1 - k * 0.6); thorns.position.y = -k * 0.5; }, () => { scene.remove(thorns); thornCol.off = true; });
          S.burnt = true;
          toast('荊棘燒掉了');
        } else {
          const y = dropHeight(target.x, target.z, 0.4, cols, floorAt, P.p.y + 1);
          mesh(new THREE.ConeGeometry(0.35, 0.8, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a }), target.x, y + 0.4, target.z);
          const l = new THREE.PointLight(0xff8a3a, 6, 6, 1.5); l.position.set(target.x, y + 0.8, target.z); scene.add(l);
          addThing({ pos: V(target.x, y, target.z), r: 2, ch: '火', give: '火', text: '讀取營火的「火」', lift: 1.8 });
          toast('生了一堆營火（也能讀出「火」）');
        }
      });
      say('「炎」！');
      return true;
    },
    岩() {
      const t = ahead(1.9);
      const y = dropHeight(t.x, t.z, 0.8, cols, floorAt, P.p.y + 1.6);
      if (y < -0.5) { say('這裡放不住……會沉下去的。'); return false; }
      if (S.rocks.length >= 2) { const old = S.rocks.shift(); scene.remove(old.m); old.c.off = true; }
      const m = glyphCube('岩', 1, STONE);
      m.scale.set(1.6, 1.25, 1.6);
      scene.add(m);
      const c = box(t.x - 0.8, y, t.z - 0.8, t.x + 0.8, y + 1.25, t.z + 0.8);
      tween(0.45, k => { m.position.set(t.x, y + 0.625 + (1 - k * k) * 5, t.z); }, () => cols.push(c));
      S.rocks.push({ m, c });
      say('「岩」！');
      return true;
    },
    林() {
      const t = ahead(3.5);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + rand(0, 0.6), x = t.x + Math.cos(a) * 1.6, z = t.z + Math.sin(a) * 1.6;
        if (floorAt(x, z) < -0.5) continue;
        tree(x, z, rand(0.8, 1.1));
      }
      say('「林」！樹長出來了。');
      return true;
    },
    休() {
      S.checkpoint.copy(P.p);
      if (S.restMark) scene.remove(S.restMark);
      S.restMark = glyphSprite('休', '#fffbe6', '#7fd1a0', 0.7);
      S.restMark.position.set(P.p.x, P.p.y + 0.6, P.p.z);
      scene.add(S.restMark);
      say('休息一下吧。人靠著樹，就是「休」。', 3.6);
      toast('已記下存檔點');
      return true;
    },
    明() {
      if (S.lit) { say('已經很亮了喔。'); return false; }
      S.lit = true;
      const orb = new THREE.Group();
      orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff1c4 })));
      const halo = glyphSprite('明', '#fff6d0', '#ffcf5a', 0.75);
      halo.position.y = 0.45;
      orb.add(halo);
      const pl = new THREE.PointLight(0xffd99a, 7, 16, 1.2);
      orb.add(pl);
      scene.add(orb);
      S.orb = orb;
      orb.position.copy(girlHand());
      say('「明」！日和月，一起亮起來。', 3);
      toast('得到會跟著你們的光');
      return true;
    },
  };

  function cast() {
    if (S.sel.length !== 2) return;
    const [x, y] = S.sel.map(i => S.inv[i]);
    const r = recipeFor(x, y);
    if (!r) { say('嗯……這兩個字合不起來。'); return; }
    if (!S.known.has(r.r)) { say(`「${r.r}」……這個字我還不會念。`); return; }
    if (EFFECT[r.r]() === false) return;
    S.inv = S.inv.filter((_, i) => !S.sel.includes(i));
    S.sel = [];
    S.casts++;
    renderInv(); goal();
  }

  function interact(t) {
    if (t.cd > 0) return;
    t.cd = 0.8;
    if (t.give) gain(t.give, V(t.pos.x, t.pos.y + 1.5, t.pos.z));
    else if (t.teach) {
      if (S.known.has(t.teach)) { say('這個字我已經會了。'); return; }
      S.known.add(t.teach); S.learned.push(t.teach);
      renderDict(); renderInv();
      const r = recipeOf(t.teach);
      say(t.line, 3.8);
      toast(`小篆學會了「${t.teach}」＝${r.a}＋${r.b}`);
    } else if (t.girl) {
      if (gain('人', girlHand())) say(['借你一個「人」。要還我喔。', '還要「人」嗎？我這裡有很多。', '「人」是我最喜歡的字。'][Math.floor(Math.random() * 3)]);
    } else if (t.shrine) {
      if (S.done) return;
      S.done = true;
      goal();
      say('「言」……原來是這個字。', 3);
      setTimeout(() => {
        $('endStats').textContent = `你組了 ${S.casts} 個字，小篆現在認得 ${S.known.size + 1} 個字。`;
        $('end').classList.add('on');
      }, 1600);
    }
  }
  const girlThing = { pos: G.p, r: 2.2, text: '向小篆借一個「人」', girl: true, cd: 0 };
  things.push(girlThing);
  if (location.search.includes('debug')) window.__hz = { S, P, G, things, interact, cast, toggleSel };

  // ---------- 主迴圈 ----------
  const promptEl = $('prompt');
  let last = performance.now(), raf = 0, fall = 0;
  const loop = now => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    const time = now / 1000;

    // 玩家
    const w = S.started && !S.done ? input.wish(6) : { x: 0, z: 0, amt: 0 };
    P.v.x = w.x; P.v.z = w.z;
    if (S.started && input.pressed('Space') && P.onGround) P.v.y = 7.5;
    moveBody(P, dt, cols, floorAt);
    if (w.amt > 0.05) {
      const target = Math.atan2(w.x, w.z);
      let d = target - P.face;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      P.face += d * Math.min(1, dt * 12);
      P.phase += dt * 10 * w.amt;
    }
    animateWalk(hero, P.phase, P.onGround ? Math.min(1, w.amt) : 0.3);
    hero.group.position.copy(P.p);
    hero.group.rotation.y = P.face;
    if (P.p.y > 2.3 && P.p.z < -30.9) S.plateau = true;

    // 掉落
    if (P.p.y < -0.7 && fall === 0) {
      fall = 0.01;
      const pit = P.p.z < -40;
      say(pit ? '差點掉下去……抓住你了！' : '撲通！快上來！');
      const back = pit ? V(0, 2.4, -42) : S.checkpoint.clone();
      setTimeout(() => {
        P.p.copy(back); P.v.set(0, 0, 0);
        G.p.set(back.x + 1, back.y, back.z + 1); G.v.set(0, 0, 0);
        fall = 0;
      }, 450);
    }

    // 小篆跟隨
    const caveNow = P.p.z < -44 && Math.abs(P.p.x) < 3.4;
    const back = caveNow ? 0.6 : 1.7, side = caveNow ? 1.3 : 0.9;
    const bx = P.p.x - Math.sin(P.face) * back + Math.cos(P.face) * side;
    const bz = P.p.z - Math.cos(P.face) * back - Math.sin(P.face) * side;
    const dx = bx - G.p.x, dz = bz - G.p.z, dist = Math.hypot(dx, dz);
    const sp = dist > 0.6 ? Math.min(7, dist * 2.4) : 0;
    G.v.x = dist > 0.01 ? dx / dist * sp : 0;
    G.v.z = dist > 0.01 ? dz / dist * sp : 0;
    moveBody(G, dt, cols, floorAt);
    if (sp > 1 && G.onGround) {
      G.stuck = G.last.distanceTo(G.p) < sp * dt * 0.3 ? G.stuck + dt : 0;
      if (G.stuck > 0.25) { G.v.y = 7.5; G.stuck = 0; }
    }
    G.last.copy(G.p);
    if (Math.hypot(P.p.x - G.p.x, P.p.z - G.p.z) > 13 || G.p.y < -0.6 || Math.abs(P.p.y - G.p.y) > 4) {
      const y = dropHeight(bx, bz, 0.3, cols, floorAt, P.p.y + 0.5);
      if (y > -0.5) { G.p.set(bx, y, bz); G.v.set(0, 0, 0); }
    }
    if (sp > 0.5) { G.face = Math.atan2(G.v.x, G.v.z); G.phase += dt * 11; }
    else { const t = Math.atan2(P.p.x - G.p.x, P.p.z - G.p.z); let d = t - G.face; d = Math.atan2(Math.sin(d), Math.cos(d)); G.face += d * Math.min(1, dt * 5); }
    animateWalk(girl, G.phase, G.onGround ? Math.min(1, sp / 5) : 0.4);
    girl.group.position.copy(G.p);
    girl.group.rotation.y = G.face;
    girl.head.rotation.y = Math.sin(time * 0.7) * 0.15;

    // 互動
    let best = null, bd = 1e9;
    for (const t of things) {
      t.cd = Math.max(0, t.cd - dt);
      const d = Math.hypot(t.pos.x - P.p.x, t.pos.z - P.p.z) + Math.abs(t.pos.y - P.p.y) * 0.6;
      if (d < t.r && (t.girl ? !best : d < bd || best.girl)) { best = t; bd = d; }
      if (t.sprite) {
        t.sprite.position.y = t.pos.y + (t.lift ?? 2.6) + Math.sin(time * 2 + t.pos.x) * 0.12;
        t.sprite.material.opacity = t.cd > 0 ? 0.35 : 0.95;
      }
    }
    if (best && S.started && !S.done) {
      promptEl.innerHTML = `<kbd>E</kbd>${best.text}`;
      promptEl.classList.add('on');
      if (input.pressed('KeyE')) interact(best);
    } else promptEl.classList.remove('on');

    if (S.started) {
      for (let i = 0; i < 8; i++) if (input.pressed('Digit' + (i + 1))) toggleSel(i);
      if (input.pressed('KeyR')) cast();
    }

    // 洞窟與光
    const inCave = P.p.z < -44.3 && Math.abs(P.p.x) < 3.4 && P.p.y > 1;
    scene.fog = inCave ? (S.lit ? litFog : darkFog) : dayFog;
    scene.background.set(inCave ? (S.lit ? 0x120c08 : 0x000000) : 0xa9d7ea);
    if (S.orb) {
      const t = V(G.p.x + Math.sin(time * 1.3) * 0.5, G.p.y + 2.1 + Math.sin(time * 2) * 0.15, G.p.z + Math.cos(time * 1.3) * 0.5);
      S.orb.position.lerp(t, 1 - Math.exp(-6 * dt));
    }
    shrineGlyph.rotation.y += dt * 0.8;
    shrineGlyph.position.y = 4.1 + Math.sin(time * 1.5) * 0.12;
    if (S.restMark) S.restMark.material.rotation = Math.sin(time) * 0.1;

    // 動畫
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }

    // 鏡頭
    if (inCave) {
      input.dist = Math.min(input.dist, 3.8);
      input.pitch = Math.min(input.pitch, 0.3);
    }
    followCamera(cam, input, P.p, dt, 1.3, cols);
    if (inCave) { cam.position.x = clamp(cam.position.x, -2.6, 2.6); cam.position.y = Math.min(cam.position.y, 5.5); }
    bubble.update(dt, V(G.p.x, G.p.y + 2.05, G.p.z), cam, size);
    renderer.render(scene, cam);
    input.endFrame();
  };
  raf = requestAnimationFrame(loop);

  // ---------- 按鈕 ----------
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    input.dispose();
    R.dispose();
    root.innerHTML = '';
  };
  root.querySelector('.hud').addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    a.blur();
    const act = a.dataset.act;
    if (act === 'start') {
      $('intro').classList.remove('on');
      S.started = true;
      setTimeout(() => say('我是小篆。這個世界的萬物都是字，走近它們，按 E 讀讀看。', 4.5), 400);
    } else if (act === 'exit') { dispose(); exit(); }
    else if (act === 'again') { dispose(); start(root, exit); }
  });
  return dispose;
}
