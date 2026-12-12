// Bộ giải 2 pha Kociemba (thư viện cubejs, giấy phép MIT) + kiểm tra hợp lệ
import Cube from 'cubejs';

const CF = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const CC = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EF = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const EC = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function parity(p) {
  let s = 0; const seen = new Array(p.length).fill(false);
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue; let j = i, len = 0;
    while (!seen[j]) { seen[j] = true; j = p[j]; len++; }
    s += len - 1;
  }
  return s % 2;
}

// trả về null nếu hợp lệ, hoặc chuỗi lỗi tiếng Việt
export function validate(f) {
  if (f.length !== 54) return 'Thiếu ô màu.';
  const cnt = {};
  for (const ch of f) cnt[ch] = (cnt[ch] || 0) + 1;
  for (const k of 'URFDLB') if (cnt[k] !== 9) return { code: 'count', face: k, n: cnt[k] || 0 };
  const cp = [], eo = [], ep = [];
  let tw = 0;
  for (let i = 0; i < 8; i++) {
    const cols = CF[i].map((x) => f[x]);
    let o = cols.findIndex((c) => c === 'U' || c === 'D');
    if (o < 0) return { code: 'corner', pos: i };
    const c1 = cols[(o + 1) % 3], c2 = cols[(o + 2) % 3];
    const j = CC.findIndex((n) => n[1] === c1 && n[2] === c2 && n[0] === cols[o]);
    if (j < 0) return { code: 'corner', pos: i };
    if (cp.includes(j)) return { code: 'corner', pos: i };
    cp.push(j); tw += o;
  }
  if (tw % 3) return { code: 'twist' };
  let fl = 0;
  for (let i = 0; i < 12; i++) {
    const a = f[EF[i][0]], b = f[EF[i][1]];
    let j = EC.indexOf(a + b), o = 0;
    if (j < 0) { j = EC.indexOf(b + a); o = 1; }
    if (j < 0 || ep.includes(j)) return { code: 'edge', pos: i };
    ep.push(j); fl += o;
  }
  if (fl % 2) return { code: 'flip' };
  if (parity(cp) !== parity(ep)) return { code: 'parity' };
  return null;
}

let ready = false;
export function init() { if (!ready) { Cube.initSolver(); ready = true; } }
export function solve(facelets) {
  init();
  const c = Cube.fromString(facelets);
  if (c.isSolved()) return '';
  return c.solve();
}
export function scramble() { init(); return Cube.scramble(); }
