// Tạo logo SVG: chú ếch ngồi trên khối lập phương xoay
const fs = require('fs');
const out = process.argv[2];
function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
function faceGrid(o, u, v, cols, gap) {
  // o: góc gốc, u/v: vectơ cạnh, cols: 9 màu (hàng từ trên)
  let s = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const p = (i, j) => [o[0] + u[0] * i + v[0] * j, o[1] + u[1] * i + v[1] * j];
    const a = (c + gap) / 3, b = (c + 1 - gap) / 3, d = (r + gap) / 3, e = (r + 1 - gap) / 3;
    const pts = [p(a, d), p(b, d), p(b, e), p(a, e)].map((q) => q.map((x) => x.toFixed(1)).join(',')).join(' ');
    s += `<polygon points="${pts}" fill="${cols[r * 3 + c]}" stroke="#0b0d12" stroke-width="2" stroke-linejoin="round"/>`;
  }
  return s;
}
const W = '#ffffff', Y = '#ffd500', G = '#00a651', B = '#1565e0', R = '#e0242e', O = '#ff7a00';
function cube(cx, top, e) {
  const dx = e * Math.cos(Math.PI / 6), dy = e * 0.5;
  const T = [cx, top], Rr = [cx + dx, top + dy], Bm = [cx, top + 2 * dy], L = [cx - dx, top + dy];
  const down = [0, e];
  const poly = (ps, f) => `<polygon points="${ps.map((q) => q.join(',')).join(' ')}" fill="${f}" stroke="#0b0d12" stroke-width="6" stroke-linejoin="round"/>`;
  let s = '';
  s += poly([T, Rr, Bm, L], '#15171c');
  s += poly([L, Bm, [Bm[0], Bm[1] + e], [L[0], L[1] + e]], '#15171c');
  s += poly([Bm, Rr, [Rr[0], Rr[1] + e], [Bm[0], Bm[1] + e]], '#15171c');
  s += faceGrid(T, [Rr[0] - T[0], Rr[1] - T[1]], [L[0] - T[0], L[1] - T[1]], [Y, W, Y, R, Y, G, Y, B, Y], 0.07);
  s += faceGrid(L, [Bm[0] - L[0], Bm[1] - L[1]], down, [G, G, R, O, G, G, G, B, G], 0.07);
  s += faceGrid(Bm, [Rr[0] - Bm[0], Rr[1] - Bm[1]], down, [R, Y, R, R, R, W, O, R, R], 0.07);
  // ánh sáng
  s += `<polygon points="${[L, Bm, [Bm[0], Bm[1] + e], [L[0], L[1] + e]].map((q) => q.join(',')).join(' ')}" fill="#000" opacity="0.08"/>`;
  s += `<polygon points="${[Bm, Rr, [Rr[0], Rr[1] + e], [Bm[0], Bm[1] + e]].map((q) => q.join(',')).join(' ')}" fill="#000" opacity="0.2"/>`;
  return s;
}
function frog(cx, cy) {
  const k = '#17602a';
  return `
  <g stroke="${k}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    <ellipse cx="${cx - 86}" cy="${cy + 92}" rx="40" ry="22" fill="#3cc157"/>
    <ellipse cx="${cx + 86}" cy="${cy + 92}" rx="40" ry="22" fill="#3cc157"/>
    <ellipse cx="${cx}" cy="${cy + 62}" rx="92" ry="56" fill="#3cc157"/>
    <ellipse cx="${cx}" cy="${cy}" rx="118" ry="72" fill="#4fd36a"/>
    <circle cx="${cx - 62}" cy="${cy - 58}" r="44" fill="#4fd36a"/>
    <circle cx="${cx + 62}" cy="${cy - 58}" r="44" fill="#4fd36a"/>
  </g>
  <ellipse cx="${cx}" cy="${cy + 74}" rx="58" ry="34" fill="#c9f59b"/>
  <ellipse cx="${cx}" cy="${cy + 10}" rx="104" ry="58" fill="#4fd36a"/>
  <circle cx="${cx - 62}" cy="${cy - 60}" r="30" fill="#fff"/>
  <circle cx="${cx + 62}" cy="${cy - 60}" r="30" fill="#fff"/>
  <circle cx="${cx - 54}" cy="${cy - 56}" r="15" fill="#0b0d12"/>
  <circle cx="${cx + 70}" cy="${cy - 56}" r="15" fill="#0b0d12"/>
  <circle cx="${cx - 49}" cy="${cy - 62}" r="5" fill="#fff"/>
  <circle cx="${cx + 75}" cy="${cy - 62}" r="5" fill="#fff"/>
  <ellipse cx="${cx - 76}" cy="${cy + 14}" rx="17" ry="10" fill="#ff8fb0" opacity="0.85"/>
  <ellipse cx="${cx + 76}" cy="${cy + 14}" rx="17" ry="10" fill="#ff8fb0" opacity="0.85"/>
  <path d="M ${cx - 46} ${cy + 4} Q ${cx} ${cy + 46} ${cx + 46} ${cy + 4}" fill="none" stroke="${k}" stroke-width="8" stroke-linecap="round"/>
  <circle cx="${cx - 12}" cy="${cy - 22}" r="3.5" fill="${k}"/><circle cx="${cx + 12}" cy="${cy - 22}" r="3.5" fill="${k}"/>
  <g fill="#3cc157" stroke="${k}" stroke-width="6" stroke-linejoin="round">
    <path d="M ${cx - 70} ${cy + 96} q -14 26 -36 30 q 10 6 22 2 q 0 10 12 12 q 4 -10 2 -18 q 8 6 16 2 z"/>
    <path d="M ${cx + 70} ${cy + 96} q 14 26 36 30 q -10 6 -22 2 q 0 10 -12 12 q -4 -10 -2 -18 q -8 6 -16 2 z"/>
  </g>`;
}
function svg(withBg, scale) {
  const inner = `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${cube(256, 236, 150)}${frog(256, 190)}</g>`;
  const bg = withBg ? `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fe3ff"/><stop offset="1" stop-color="#e8fbff"/></linearGradient></defs><rect width="512" height="512" rx="110" fill="url(#g)"/><ellipse cx="256" cy="470" rx="190" ry="26" fill="#5cbf6a" opacity="0.45"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}${inner}</svg>`;
}
fs.writeFileSync(out + '/logo.svg', svg(true, 0.86));
fs.writeFileSync(out + '/logo-fg.svg', svg(false, 0.6));
fs.writeFileSync(out + '/frog.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="120 90 272 250">${frog(256, 190)}</svg>`);
