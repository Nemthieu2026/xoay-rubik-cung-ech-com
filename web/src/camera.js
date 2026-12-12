// Quét màu khối 3x3 bằng camera + phân loại màu
export function rgb2hsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}
export function rgb2lab([r, g, b]) {
  const f = (c) => { c /= 255; return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const g3 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = g3(x); y = g3(y); z = g3(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// màu chuẩn để hiển thị
export const CANON = {
  W: { hex: 0xffffff, css: '#ffffff', name: 'TRẮNG', rgb: [235, 235, 235] },
  Y: { hex: 0xffd500, css: '#ffd500', name: 'VÀNG', rgb: [225, 215, 40] },
  R: { hex: 0xe0242e, css: '#e0242e', name: 'ĐỎ', rgb: [190, 25, 40] },
  O: { hex: 0xff7a00, css: '#ff7a00', name: 'CAM', rgb: [245, 115, 20] },
  G: { hex: 0x00a651, css: '#00a651', name: 'XANH LÁ', rgb: [20, 165, 80] },
  B: { hex: 0x1565e0, css: '#1565e0', name: 'XANH DƯƠNG', rgb: [25, 85, 200] },
};
export const CANON_KEYS = ['W', 'Y', 'R', 'O', 'G', 'B'];

// đoán nhanh màu (để xem trực tiếp)
export function quickClass(rgb) {
  const [h, s, v] = rgb2hsv(rgb);
  if (s < 0.28 && v > 0.4) return 'W';
  if (h < 14 || h >= 330) return 'R';
  if (h < 42) return 'O';
  if (h < 75) return 'Y';
  if (h < 170) return 'G';
  if (h < 265) return 'B';
  return 'R';
}

function dist(a, b) {
  const dl = (a[0] - b[0]) * 0.55, da = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}
function* perms(arr) {
  if (arr.length <= 1) { yield arr.slice(); return; }
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const p of perms(rest)) yield [arr[i]].concat(p);
  }
}

// samples: 54 rgb theo thứ tự quét (6 mặt x 9). Trả về: lớp (0..5) của từng ô và màu chuẩn của từng mặt
export function classify(samples) {
  const labs = samples.map(rgb2lab);
  const centers = [0, 1, 2, 3, 4, 5].map((f) => labs[f * 9 + 4]);
  const pairs = [];
  for (let i = 0; i < 54; i++) for (let c = 0; c < 6; c++) pairs.push([dist(labs[i], centers[c]), i, c]);
  pairs.sort((a, b) => a[0] - b[0]);
  const cls = new Array(54).fill(-1), cap = [9, 9, 9, 9, 9, 9];
  for (let f = 0; f < 6; f++) { cls[f * 9 + 4] = f; cap[f]--; }
  for (const [, i, c] of pairs) {
    if (cls[i] >= 0 || cap[c] <= 0) continue;
    cls[i] = c; cap[c]--;
  }
  // gán màu chuẩn cho 6 tâm (hoán vị tốt nhất)
  const canonLab = CANON_KEYS.map((k) => rgb2lab(CANON[k].rgb));
  let best = null;
  for (const p of perms([0, 1, 2, 3, 4, 5])) {
    let s = 0;
    for (let f = 0; f < 6; f++) s += dist(centers[f], canonLab[p[f]]);
    if (!best || s < best.s) best = { s, p };
  }
  const faceColor = best.p.map((i) => CANON_KEYS[i]);
  return { cls, faceColor };
}

export class Scanner {
  constructor(video, grid, msg) {
    this.video = video; this.grid = grid; this.msg = msg;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 150;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    grid.innerHTML = '';
    this.cells = [];
    for (let i = 0; i < 9; i++) { const d = document.createElement('div'); const dot = document.createElement('i'); d.appendChild(dot); grid.appendChild(d); this.cells.push(dot); }
    this.timer = null;
  }
  async start() {
    this.msg.textContent = 'Đang mở camera…';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
    this.msg.textContent = 'Đặt mặt khối vừa khít khung 9 ô';
    this.timer = setInterval(() => this.live(), 220);
  }
  stop() {
    clearInterval(this.timer); this.timer = null;
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null; this.video.srcObject = null;
  }
  sample() {
    const v = this.video;
    if (!v.videoWidth) return null;
    const vr = v.getBoundingClientRect(), gr = this.grid.getBoundingClientRect();
    const sc = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight);
    const ox = (vr.width - v.videoWidth * sc) / 2, oy = (vr.height - v.videoHeight * sc) / 2;
    const sx = (gr.left - vr.left - ox) / sc, sy = (gr.top - vr.top - oy) / sc, sw = gr.width / sc;
    this.ctx.drawImage(v, sx, sy, sw, sw, 0, 0, 150, 150);
    const data = this.ctx.getImageData(0, 0, 150, 150).data;
    const out = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const R = [], G = [], B = [];
      for (let y = r * 50 + 16; y < r * 50 + 34; y += 2) for (let x = c * 50 + 16; x < c * 50 + 34; x += 2) {
        const k = (y * 150 + x) * 4; R.push(data[k]); G.push(data[k + 1]); B.push(data[k + 2]);
      }
      const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
      out.push([med(R), med(G), med(B)]);
    }
    return out;
  }
  live() {
    const s = this.sample();
    if (!s) return;
    s.forEach((rgb, i) => { this.cells[i].style.background = CANON[quickClass(rgb)].css; });
  }
}
