// Khối lập phương xoay 3D (NxN) dùng three.js
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const FACE_COLORS = {
  U: 0xffffff, D: 0xffd500, F: 0x00a651, B: 0x1565e0, R: 0xe0242e, L: 0xff7a00,
};
// mặt: trục (0=x,1=y,2=z) và phía (+1/-1)
export const FACES = {
  U: { axis: 1, side: 1 }, D: { axis: 1, side: -1 },
  R: { axis: 0, side: 1 }, L: { axis: 0, side: -1 },
  F: { axis: 2, side: 1 }, B: { axis: 2, side: -1 },
};
export const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

export function faceOf(axis, side) {
  for (const k in FACES) if (FACES[k].axis === axis && FACES[k].side === side) return k;
  return null;
}

// Vị trí ô dán trên mặt (hàng, cột) theo quy ước Kociemba, i = chỉ số lớp 0..N-1 theo trục
export function faceletRC(face, xi, yi, zi, N) {
  const M = N - 1;
  switch (face) {
    case 'U': return [zi, xi];
    case 'R': return [M - yi, M - zi];
    case 'F': return [M - yi, xi];
    case 'D': return [M - zi, xi];
    case 'L': return [M - yi, zi];
    case 'B': return [M - yi, M - xi];
  }
}

// Ký hiệu chuẩn -> bước xoay {axis, layer, q} (q = số 1/4 vòng dương quanh trục +)
const NOTE = { U: [1, 1, -1], D: [1, -1, 1], R: [0, 1, -1], L: [0, -1, 1], F: [2, 1, -1], B: [2, -1, 1] };
export function parseMove(tok, N) {
  const f = tok[0];
  const [axis, side, sgn] = NOTE[f];
  let q = sgn;
  if (tok.includes('2')) q = 2;
  else if (tok.includes("'")) q = -sgn;
  return { axis, layer: side > 0 ? N - 1 : 0, q };
}
export function parseAlg(str, N) {
  return str.trim().split(/\s+/).filter(Boolean).map((t) => parseMove(t, N));
}
export function moveToNotation(m, N) {
  const side = m.layer === N - 1 ? 1 : m.layer === 0 ? -1 : 0;
  if (!side) return null;
  const f = faceOf(m.axis, side);
  const sgn = NOTE[f][2];
  if (m.q === 2 || m.q === -2) return f + '2';
  return m.q === sgn ? f : f + "'";
}
export function invertMove(m) { return { axis: m.axis, layer: m.layer, q: m.q === 2 ? 2 : -m.q }; }
export function sameMove(a, b) {
  if (!a || !b) return false;
  const na = ((a.q % 4) + 4) % 4, nb = ((b.q % 4) + 4) % 4;
  return a.axis === b.axis && a.layer === b.layer && na === nb;
}

function roundedRectShape(s, r) {
  const sh = new THREE.Shape();
  const h = s / 2;
  sh.moveTo(-h + r, -h);
  sh.lineTo(h - r, -h); sh.quadraticCurveTo(h, -h, h, -h + r);
  sh.lineTo(h, h - r); sh.quadraticCurveTo(h, h, h - r, h);
  sh.lineTo(-h + r, h); sh.quadraticCurveTo(-h, h, -h, h - r);
  sh.lineTo(-h, -h + r); sh.quadraticCurveTo(-h, -h, -h + r, -h);
  return sh;
}

export class Cube3D {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = Object.assign({ interactive: true, speed: 170, colors: FACE_COLORS }, opts);
    this.onMove = opts.onMove || null; // gọi khi người dùng xoay xong 1 lượt
    this.onMoveStart = opts.onMoveStart || null;
    this.queue = [];
    this.anim = null;
    this.hint = null;
    this.locked = false;

    const w = container.clientWidth || 300, h = container.clientHeight || 300;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;
    this.canvas.style.touchAction = 'none';

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, w / h, 0.1, 100);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 1.4); d1.position.set(4, 8, 6); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.6); d2.position.set(-6, -3, -4); this.scene.add(d2);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.theta = 0.62; this.phi = 0.52;
    this.raycaster = new THREE.Raycaster();

    this._bindPointer();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this._loop = this._loop.bind(this);
    this._running = true;
    requestAnimationFrame(this._loop);
  }

  dispose() {
    this._running = false;
    this._ro.disconnect();
    this.renderer.dispose();
    this.canvas.remove();
  }

  build(N, colors) {
    if (colors) this.opts.colors = colors;
    this.clearHint();
    this.queue = []; this.anim = null;
    for (const c of this.cubies || []) this.root.remove(c.obj);
    this.N = N;
    this.cubies = [];
    this.stickers = [];
    const body = new RoundedBoxGeometry(0.98, 0.98, 0.98, 3, 0.12);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.55 });
    const stGeo = new THREE.ShapeGeometry(roundedRectShape(0.84, 0.14));
    const off = (N - 1) / 2;
    for (let xi = 0; xi < N; xi++) for (let yi = 0; yi < N; yi++) for (let zi = 0; zi < N; zi++) {
      if (xi > 0 && xi < N - 1 && yi > 0 && yi < N - 1 && zi > 0 && zi < N - 1) continue;
      const obj = new THREE.Group();
      obj.position.set(xi - off, yi - off, zi - off);
      const b = new THREE.Mesh(body, bodyMat);
      obj.add(b);
      const cubie = { obj, body: b, stickers: [] };
      const idx = [xi, yi, zi];
      for (const f of FACE_ORDER) {
        const { axis, side } = FACES[f];
        if ((side > 0 && idx[axis] !== N - 1) || (side < 0 && idx[axis] !== 0)) continue;
        const mat = new THREE.MeshStandardMaterial({ color: this.opts.colors[f], roughness: 0.35, metalness: 0.0 });
        const m = new THREE.Mesh(stGeo, mat);
        const n = AXES[axis].clone().multiplyScalar(side);
        m.position.copy(n).multiplyScalar(0.501);
        m.lookAt(n.clone().multiplyScalar(2));
        m.userData = { cubie, normal0: n, color: f };
        obj.add(m);
        cubie.stickers.push(m);
        this.stickers.push(m);
      }
      this.root.add(obj);
      this.cubies.push(cubie);
    }
    this.resetView();
    this.resize();
  }

  // Đặt lại màu theo chuỗi 6*N*N ký tự (URFDLB), ví dụ từ camera
  setFacelets(str, palette) {
    const N = this.N, M = N * N;
    for (const s of this.stickers) {
      const { face, r, c } = this.stickerPlace(s);
      const ch = str[FACE_ORDER.indexOf(face) * M + r * N + c];
      s.userData.color = ch;
      s.material.color.setHex((palette || this.opts.colors)[ch]);
    }
  }

  layerIndex(v) { return Math.round(v + (this.N - 1) / 2); }

  stickerPlace(s) {
    const cub = s.userData.cubie.obj;
    const n = s.userData.normal0.clone().applyQuaternion(cub.quaternion);
    const ax = [Math.round(n.x), Math.round(n.y), Math.round(n.z)];
    const axis = ax.findIndex((v) => v !== 0);
    const face = faceOf(axis, ax[axis]);
    const xi = this.layerIndex(cub.position.x), yi = this.layerIndex(cub.position.y), zi = this.layerIndex(cub.position.z);
    const [r, c] = faceletRC(face, xi, yi, zi, this.N);
    return { face, r, c, xi, yi, zi };
  }

  // Trạng thái dạng chuỗi theo màu gốc (U,R,F,D,L,B)
  facelets() {
    const N = this.N, M = N * N;
    const arr = new Array(6 * M).fill('?');
    for (const s of this.stickers) {
      const { face, r, c } = this.stickerPlace(s);
      arr[FACE_ORDER.indexOf(face) * M + r * N + c] = s.userData.color;
    }
    return arr.join('');
  }

  isSolved() {
    const str = this.facelets(), M = this.N * this.N;
    for (let f = 0; f < 6; f++) {
      const seg = str.substr(f * M, M);
      for (let i = 1; i < M; i++) if (seg[i] !== seg[0]) return false;
    }
    return true;
  }

  // màu ô tâm của một mặt (khối lẻ)
  centerColor(face) {
    if (this.N % 2 === 0) return null;
    const str = this.facelets(), M = this.N * this.N;
    return str[FACE_ORDER.indexOf(face) * M + (M - 1) / 2];
  }

  resetView() { this.theta = 0.62; this.phi = 0.52; this._updateCamera(); }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._updateCamera();
  }

  _updateCamera() {
    const N = this.N || 3;
    const R = N * 0.5 * Math.sqrt(3) * 1.02 + 0.35;
    const vf = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const hf = Math.atan(Math.tan(vf) * this.camera.aspect);
    const d = R / Math.sin(Math.min(vf, hf)) * 1.04;
    const p = this.phi, t = this.theta;
    this.camera.position.set(d * Math.cos(p) * Math.sin(t), d * Math.sin(p), d * Math.cos(p) * Math.cos(t));
    this.camera.lookAt(0, 0, 0);
  }

  // ---- xoay ----
  move(m, opts = {}) {
    this.queue.push({ m, user: !!opts.user, dur: opts.dur });
  }
  moves(list, dur) { for (const m of list) this.move(m, { dur }); }
  get busy() { return !!this.anim || this.queue.length > 0; }

  applyInstant(list) {
    for (const m of list) {
      this._attachLayer(m);
      this.pivot.rotation.set(0, 0, 0);
      this.pivot.rotation[['x', 'y', 'z'][m.axis]] = (Math.PI / 2) * m.q;
      this._detach();
    }
  }

  _layerCubies(m) {
    const k = ['x', 'y', 'z'][m.axis];
    return this.cubies.filter((c) => this.layerIndex(c.obj.position[k]) === m.layer);
  }
  _attachLayer(m) {
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.updateMatrixWorld();
    this._attached = this._layerCubies(m);
    for (const c of this._attached) this.pivot.attach(c.obj);
  }
  _detach() {
    this.pivot.updateMatrixWorld();
    for (const c of this._attached || []) {
      this.root.attach(c.obj);
      const p = c.obj.position;
      const off = (this.N - 1) / 2;
      p.set(Math.round(p.x + off) - off, Math.round(p.y + off) - off, Math.round(p.z + off) - off);
      // làm tròn quaternion về góc 90°
      const mtx = new THREE.Matrix4().makeRotationFromQuaternion(c.obj.quaternion);
      const el = mtx.elements;
      for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) el[i] = Math.round(el[i]);
      c.obj.quaternion.setFromRotationMatrix(mtx);
    }
    this._attached = null;
    this.pivot.rotation.set(0, 0, 0);
  }

  _loop(t) {
    if (!this._running) return;
    requestAnimationFrame(this._loop);
    if (!this.anim && this.queue.length) {
      const job = this.queue.shift();
      this.clearHint();
      this._attachLayer(job.m);
      this.anim = { job, start: t, dur: job.dur || (Math.abs(job.m.q) === 2 ? this.opts.speed * 1.5 : this.opts.speed) };
      if (job.user && this.onMoveStart) this.onMoveStart(job.m);
    }
    if (this.anim) {
      const { job, start, dur } = this.anim;
      let k = Math.min(1, (t - start) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.pivot.rotation.set(0, 0, 0);
      this.pivot.rotation[['x', 'y', 'z'][job.m.axis]] = (Math.PI / 2) * job.m.q * e;
      if (k >= 1) {
        this._detach();
        this.anim = null;
        if (job.user && this.onMove) this.onMove(job.m);
        if (!this.busy && this._idleCb) { const cb = this._idleCb; this._idleCb = null; cb(); }
      }
    } else if (this.hint) {
      const h = this.hint;
      const a = Math.sin((t - h.start) / 260) * 0.22;
      this.pivot.rotation.set(0, 0, 0);
      this.pivot.rotation[['x', 'y', 'z'][h.m.axis]] = Math.max(0, a) * Math.sign(h.m.q === 2 ? 1 : h.m.q);
      if (h.arrow) h.arrow.material.opacity = 0.65 + 0.35 * Math.sin((t - h.start) / 200);
    }
    this.renderer.render(this.scene, this.camera);
  }

  whenIdle(cb) { if (!this.busy) cb(); else this._idleCb = cb; }

  // ---- gợi ý: lắc nhẹ lớp + mũi tên cong ----
  showHint(m) {
    this.clearHint();
    if (this.busy) return;
    this._attachLayer(m);
    const arrow = this._makeArrow(m);
    this.root.add(arrow);
    for (const c of this._attached) for (const s of c.stickers) s.material.emissive && s.material.emissive.setHex(0x332200);
    this.hint = { m, start: performance.now(), arrow };
  }
  clearHint() {
    if (!this.hint) return;
    const h = this.hint;
    this.hint = null;
    if (h.arrow) { this.root.remove(h.arrow); h.arrow.geometry.dispose(); }
    for (const c of this._attached || []) for (const s of c.stickers) s.material.emissive && s.material.emissive.setHex(0x000000);
    this._detach();
  }

  _makeArrow(m) {
    const N = this.N;
    const ax = m.axis;
    const coord = m.layer - (N - 1) / 2;
    const rad = N * 0.5 * 1.42 + 0.25;
    // hướng nhìn camera chiếu lên mặt phẳng vuông góc trục
    const cam = this.camera.position.clone().normalize();
    const u = AXES[(ax + 1) % 3], v = AXES[(ax + 2) % 3];
    const a0 = Math.atan2(cam.dot(v), cam.dot(u));
    const dir = m.q === 2 ? 1 : Math.sign(m.q);
    const span = m.q === 2 ? Math.PI * 0.95 : Math.PI * 0.55;
    const pts = [];
    const steps = 30;
    for (let i = 0; i <= steps; i++) {
      const ang = a0 - (dir * span) / 2 + (dir * span * i) / steps;
      const p = u.clone().multiplyScalar(Math.cos(ang) * rad).add(v.clone().multiplyScalar(Math.sin(ang) * rad));
      p.add(AXES[ax].clone().multiplyScalar(coord));
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 40, 0.13, 10, false);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff1f9d, transparent: true, opacity: 0.95, depthTest: false });
    const mesh = new THREE.Mesh(tube, mat);
    mesh.renderOrder = 10;
    const end = pts[pts.length - 1], prev = pts[pts.length - 3];
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 18), mat);
    cone.position.copy(end);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(prev).normalize());
    cone.renderOrder = 10;
    mesh.add(cone);
    return mesh;
  }

  // ---- cảm ứng ----
  _bindPointer() {
    const el = this.canvas;
    let st = null;
    const pt = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
    const toScreen = (v, p) => { const s = v.clone().project(this.camera); return new THREE.Vector2((s.x + 1) / 2 * p.w, (1 - s.y) / 2 * p.h); };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      const p = pt(e);
      st = { x: p.x, y: p.y, id: e.pointerId, mode: 'orbit', done: false };
      if (this.opts.interactive && !this.locked) {
        const ndc = new THREE.Vector2((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1);
        this.raycaster.setFromCamera(ndc, this.camera);
        const hits = this.raycaster.intersectObjects(this.cubies.map((c) => c.obj), true);
        if (hits.length) {
          const hit = hits[0];
          let s = hit.object.userData && hit.object.userData.cubie ? hit.object : null;
          const cub = s ? s.userData.cubie : this.cubies.find((c) => c.body === hit.object);
          let n;
          if (s) n = s.userData.normal0.clone().applyQuaternion(cub.obj.quaternion);
          else n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
          const ax = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
          const i = ax.indexOf(Math.max(...ax));
          const nn = new THREE.Vector3(); nn.setComponent(i, Math.sign(n.getComponent(i)));
          st.mode = 'turn'; st.cubie = cub; st.normal = nn; st.point = cub.obj.position.clone();
        }
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!st || st.id !== e.pointerId || st.done) return;
      const p = pt(e);
      const dx = p.x - st.x, dy = p.y - st.y;
      if (st.mode === 'orbit') {
        this.theta -= dx * 0.009; this.phi += dy * 0.009;
        this.phi = Math.max(-1.35, Math.min(1.35, this.phi));
        st.x = p.x; st.y = p.y;
        this._updateCamera();
        return;
      }
      if (Math.hypot(dx, dy) < 14) return;
      if (this.busy) return;
      st.done = true;
      const drag = new THREE.Vector2(dx, dy).normalize();
      const n = st.normal;
      const ni = [n.x, n.y, n.z].findIndex((v) => v !== 0);
      let best = null;
      for (let j = 0; j < 3; j++) {
        if (j === ni) continue;
        const a = AXES[j];
        const s0 = toScreen(st.point, p), s1 = toScreen(st.point.clone().add(a), p);
        const proj = s1.sub(s0);
        const len = proj.length();
        if (len < 1e-3) continue;
        const dot = drag.dot(proj) / len;
        if (!best || Math.abs(dot) > Math.abs(best.dot)) best = { j, dot };
      }
      if (!best) return;
      const a = AXES[best.j].clone().multiplyScalar(Math.sign(best.dot));
      const r = new THREE.Vector3().crossVectors(n, a);
      const ri = [r.x, r.y, r.z].findIndex((v) => Math.abs(v) > 0.5);
      const q = Math.sign(r.getComponent(ri));
      const layer = this.layerIndex(st.point.getComponent(ri));
      this.move({ axis: ri, layer, q }, { user: true });
    });
    const end = (e) => { if (st && st.id === e.pointerId) st = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}
