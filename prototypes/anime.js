// 二次元角色：載入 VRM（VRoid 範例模型，CC0），用程式擺姿勢、走路、眨眼。
// 模型沒載好之前（或載入失敗），先用 common.js 的幾何體角色頂著。
import { THREE, animateWalk } from './common.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// 一次載入多個模型，回報總進度（0–1）
export function loadVRMs(list, onProgress) {
  const loader = new GLTFLoader();
  loader.register(p => new VRMLoaderPlugin(p));
  const got = list.map(() => 0), total = list.map(x => x.bytes || 4e6);
  const report = () => onProgress && onProgress(Math.min(1, got.reduce((a, b) => a + b, 0) / total.reduce((a, b) => a + b, 0)));
  // 每個模型可以給好幾個網址（item.urls），依序嘗試：本機是 models/*.vrm，發布版是素材網址
  return Promise.all(list.map((item, i) => new Promise(resolve => {
    const urls = item.urls || [item.url];
    const tryAt = k => loader.load(urls[k], gltf => {
      const vrm = gltf.userData.vrm;
      got[i] = total[i]; report();
      if (!vrm) return resolve(null);
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.removeUnnecessaryJoints(gltf.scene);
      VRMUtils.rotateVRM0(vrm);
      vrm.scene.traverse(o => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
      });
      resolve(vrm);
    }, e => {
      if (e.total) total[i] = e.total;
      got[i] = e.loaded; report();
    }, err => {
      got[i] = 0;
      if (k + 1 < urls.length) return tryAt(k + 1);
      console.warn('VRM 載入失敗', urls.join(' / '), err); got[i] = total[i]; report(); resolve(null);
    });
    tryAt(0);
  })));
}

// 角色：外層 root 由遊戲擺位置、轉方向（面向 +Z 為 0）
export class Actor {
  constructor(proc) {
    this.proc = proc;
    this.vrm = null;
    this.root = new THREE.Group();
    this.root.add(proc.group);
    this.blinkT = 2 + Math.random() * 2;
    this.blink = 0;
    this.expr = {};
  }
  get ready() { return !!this.vrm; }
  setVRM(vrm, height) {
    if (!vrm) return;
    this.root.remove(this.proc.group);
    this.vrm = vrm;
    const box = new THREE.Box3().setFromObject(vrm.scene);
    const h = box.max.y - box.min.y;
    vrm.scene.scale.setScalar(height / h);
    vrm.scene.position.y = -box.min.y * height / h;
    this.root.add(vrm.scene);
    this.flip = vrm.meta?.metaVersion === '0' ? -1 : 1;
    this.bones = {};
    for (const n of ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftUpperLeg', 'leftLowerLeg', 'rightUpperLeg', 'rightLowerLeg',
      'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftShoulder', 'rightShoulder']) {
      this.bones[n] = vrm.humanoid.getNormalizedBoneNode(n);
    }
    this.hips0 = this.bones.hips.position.y;
  }
  raw(name) { return this.vrm ? this.vrm.humanoid.getRawBoneNode(name) : null; }
  // 以 VRM 1.0 的方向寫姿勢（面向 +Z、角色的左手在 +X），VRM 0.x 自動翻轉
  set(name, x = 0, y = 0, z = 0) {
    const b = this.bones[name];
    if (b) b.rotation.set(x * this.flip, y, z * this.flip);
  }
  // 基本姿勢：放鬆站好、走路、跳
  walk(phase, amt, t = 0, air = 0) {
    if (!this.vrm) { animateWalk(this.proc, phase, amt); return; }
    const s = Math.sin(phase), c = Math.cos(phase);
    const breath = Math.sin(t * 1.7) * 0.025 * (1 - amt);
    this.set('hips', 0, s * 0.06 * amt, 0);
    this.bones.hips.position.y = this.hips0 - Math.abs(c) * 0.025 * amt;
    this.set('spine', 0.04 * amt + breath, -s * 0.1 * amt, 0);
    this.set('chest', breath * 0.6, 0, 0);
    this.set('neck', -0.03 * amt, 0, 0);
    this.set('leftUpperLeg', -s * 0.55 * amt - air * 0.5, 0, 0.02);
    this.set('rightUpperLeg', s * 0.55 * amt - air * 0.15, 0, -0.02);
    this.set('leftLowerLeg', (0.06 + 0.75 * Math.max(0, c)) * amt + air * 0.9, 0, 0);
    this.set('rightLowerLeg', (0.06 + 0.75 * Math.max(0, -c)) * amt + air * 0.5, 0, 0);
    this.set('leftUpperArm', s * 0.38 * amt - air * 0.3, 0, -1.3 + 0.06 * amt + air * 0.5);
    this.set('rightUpperArm', -s * 0.38 * amt - air * 0.3, 0, 1.3 - 0.06 * amt - air * 0.5);
    this.set('leftLowerArm', 0, -0.2 - 0.35 * amt, 0);
    this.set('rightLowerArm', 0, 0.2 + 0.35 * amt, 0);
    this.set('leftHand', 0, 0, 0);
    this.set('rightHand', 0, 0, 0);
    this.set('head', 0, 0, 0);
  }
  // 右手握拳（握傘柄、手機）
  grip(k = 1) {
    if (!this.vrm) return;
    const h = this.vrm.humanoid;
    for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
      [['Proximal', 1.25], ['Intermediate', 1.45], ['Distal', 0.9]].forEach(([seg, a]) => {
        const b = h.getNormalizedBoneNode('right' + f + seg);
        if (b) b.rotation.set(0, 0, a * k * this.flip);
      });
    }
    const t = h.getNormalizedBoneNode('rightThumbIntermediate') || h.getNormalizedBoneNode('rightThumbProximal');
    if (t) t.rotation.set(0, -0.6 * k, 0.3 * k * this.flip);
  }
  // 右手撐傘（手在胸前，傘柄往上）
  holdUmbrella() {
    if (!this.vrm) return;
    this.set('rightUpperArm', -0.3, 0.1, 1.28);
    this.set('rightLowerArm', 0, 1.65, 0);
    this.set('rightHand', 0, 0, 0);
    this.grip();
  }
  // 對著手機大聲說話（手機拿在嘴前面，像在錄語音）
  holdPhone() {
    if (!this.vrm) return;
    this.set('rightUpperArm', -0.5, 0.35, 1.05);
    this.set('rightLowerArm', 0, 2.45, 0);
    this.set('rightHand', 0, 0, 0.2);
    this.set('leftUpperArm', 0.1, 0, -1.1);
    this.set('leftLowerArm', 0, -0.9, 0);
    this.set('head', -0.08, 0.08, 0);
    this.grip(0.7);
  }
  // 舉手念字
  raiseArm(k) {
    if (!this.vrm) return;
    this.set('rightUpperArm', -2.3 * k, 0, 1.22 - 0.9 * k);
    this.set('rightLowerArm', 0, 0.2 * (1 - k), 0);
  }
  express(name, v) { this.expr[name] = v; }
  look(target) { if (this.vrm && this.vrm.lookAt) this.vrm.lookAt.target = target || null; }
  // 每一格最後呼叫：表情、眨眼、彈簧骨（頭髮、裙子）
  update(dt, { flow = true, blink = true } = {}) {
    if (!this.vrm) { if (flow && blink) this.proc.tick?.(dt); return; }
    const em = this.vrm.expressionManager;
    if (em) {
      if (blink && flow) {
        this.blinkT -= dt;
        if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2.5 + Math.random() * 3; }
        this.blink = Math.max(0, this.blink - dt * 7);
      }
      for (const [k, v] of Object.entries(this.expr)) em.setValue(k, v);
      em.setValue('blink', Math.sin(this.blink * Math.PI) * (blink ? 1 : 0));
    }
    this.vrm.update(flow ? Math.min(dt, 1 / 30) : 0);
  }
}

// 晚晴的耳機（凝住的劇情關鍵：她沒聽見你）
export function addEarphones(actor) {
  const head = actor.raw('head');
  if (!head) return;
  const mat = new THREE.MeshStandardMaterial({ color: 0xf4f4f8, roughness: 0.35 });
  const s = 1 / actor.vrm.scene.scale.x;
  for (const x of [-0.068, 0.068]) {
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.014 * s, 10, 8), mat);
    bud.position.set(x * s, 0.062 * s, 0.006 * s);
    head.add(bud);
  }
}
