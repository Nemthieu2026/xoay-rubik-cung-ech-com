import { Cube3D, parseAlg, parseMove, invertMove, sameMove, faceOf, FACE_COLORS } from './cube3d.js';
import * as audio from './audio.js';
import { initSolver, call as solverCall } from './solver.js';
import { Scanner, classify, CANON, CANON_KEYS } from './camera.js';

const VERSION = '1.0.2';
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

// ---------------- lưu trữ ----------------
const store = {
  get(k, d) { try { const v = localStorage.getItem('exk-' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('exk-' + k, JSON.stringify(v)); } catch (e) {} },
};
const S = Object.assign({ name: '', music: true, sfx: true, autoHint: true, size: 3, level: 'de' }, store.get('settings', {}));
const saveS = () => store.set('settings', S);
audio.settings.music = S.music; audio.settings.sfx = S.sfx;

const FACE_VN = { U: 'TRÊN', D: 'DƯỚI', F: 'TRƯỚC', B: 'SAU', L: 'TRÁI', R: 'PHẢI' };
const DEFAULT_COLOR_NAME = { U: 'TRẮNG', D: 'VÀNG', F: 'XANH LÁ', B: 'XANH DƯƠNG', R: 'ĐỎ', L: 'CAM' };
const LEVEL_VN = { de: 'Dễ', vua: 'Vừa', kho: 'Khó' };
const SCRAMBLE_LEN = { 2: { de: 3, vua: 6, kho: 14 }, 3: { de: 4, vua: 9, kho: 0 }, 4: { de: 4, vua: 12, kho: 40 }, 5: { de: 5, vua: 14, kho: 60 } };
const BASE = { 2: 400, 3: 1000, 4: 1600, 5: 2200 };
const LVF = { de: 0.4, vua: 0.7, kho: 1 };

// ---------------- điều hướng ----------------
let current = 'home';
const leaveHooks = {};
function show(id) {
  if (leaveHooks[current]) leaveHooks[current]();
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  current = id;
  if (enterHooks[id]) enterHooks[id]();
}
const enterHooks = {};
function toast(t, ms = 2200) {
  const el = $('#toast'); el.textContent = t; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), ms);
}
function loading(on, text) { $('#loading').classList.toggle('show', !!on); if (text) $('#loading-text').textContent = text; }
$$('.back').forEach((b) => b.addEventListener('click', () => goBack()));
const parentOf = { review: 'camera', guide: 'review' };
function goBack() {
  if ($('#celebrate').classList.contains('show')) { closeCelebrate(); show('home'); return true; }
  if (current === 'home') return false;
  show(parentOf[current] || 'home');
  return true;
}
window.__back = () => (goBack() ? 'ok' : 'exit');
{ // mở khoá âm thanh ở lần chạm đầu (iPhone cần touchend/click)
  const evs = ['pointerdown', 'touchend', 'click'];
  const u = () => { if (audio.unlock()) evs.forEach((t) => document.removeEventListener(t, u, true)); };
  evs.forEach((t) => document.addEventListener(t, u, true));
}
// bản web: lưu để chạy không cần mạng (không dùng trong app Android)
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname !== 'appassets.androidplatform.net') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------------- trang chủ ----------------
function fmtTime(sec) { sec = Math.round(sec); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
function refreshHome() {
  $$('#size-chips button').forEach((b) => b.classList.toggle('on', +b.dataset.n === S.size));
  $$('#level-chips button').forEach((b) => b.classList.toggle('on', b.dataset.l === S.level));
  const list = scoresFor(S.size);
  $('#home-best').textContent = list.length ? `🏆 Kỷ lục ${S.size}×${S.size}: ${list[0].score} điểm – ${list[0].name}` : 'Chưa có kỷ lục nào. Thử ngay nhé!';
}
$$('#size-chips button').forEach((b) => b.addEventListener('click', () => { S.size = +b.dataset.n; saveS(); audio.click(); refreshHome(); }));
$$('#level-chips button').forEach((b) => b.addEventListener('click', () => { S.level = b.dataset.l; saveS(); audio.click(); refreshHome(); }));
$('#btn-play').addEventListener('click', () => { audio.pop(); startGame(S.size, S.level); });
$$('.tile').forEach((b) => b.addEventListener('click', () => { audio.pop(); show(b.dataset.go); }));
enterHooks.home = refreshHome;

// ---------------- mô tả một lượt xoay ----------------
function describeMove(m, N, colorName) {
  const mid = (N - 1) / 2;
  const side = m.layer >= mid ? 1 : -1;
  const face = faceOf(m.axis, side);
  const depth = side > 0 ? N - 1 - m.layer : m.layer;
  const cw = side > 0 ? m.q < 0 : m.q > 0;
  const cn = colorName ? colorName(face) : null;
  const label = `<b>${FACE_VN[face]}</b>` + (cn ? ` (tâm ${cn})` : '');
  let target;
  if (N % 2 === 1 && m.layer === mid && N > 1) target = `lớp GIỮA song song với mặt ${label}`;
  else if (depth === 0) target = `mặt ${label}`;
  else target = `lớp thứ ${depth + 1} tính từ mặt ${label}`;
  const dir = Math.abs(m.q) === 2 ? '<b>nửa vòng</b> (2 lần)' : cw ? '<b>theo chiều kim đồng hồ ↻</b>' : '<b>ngược chiều kim đồng hồ ↺</b>';
  return `Xoay ${target} ${dir}`;
}

// ---------------- trò chơi 3D ----------------
const G = { cube: null, N: 3, level: 'de', history: [], moves: 0, hints: 0, t0: 0, timer: null, idle: null, plan: null, hintOn: false, solved: false, ready: false, finishedAt: 0 };

function ensureGameCube() {
  if (G.cube) return;
  G.cube = new Cube3D($('#game-view'), {
    onMoveStart: () => { clearTimeout(G.idle); hideHintUI(); },
    onMove: (m) => onUserMove(m),
  });
}
function pushHist(m) {
  const h = G.history, last = h[h.length - 1];
  if (last && last.axis === m.axis && last.layer === m.layer) {
    const q = (((last.q + m.q) % 4) + 4) % 4;
    if (q === 0) h.pop(); else last.q = q === 3 ? -1 : q;
  } else h.push({ axis: m.axis, layer: m.layer, q: m.q });
}
function quarters(list) {
  const out = [];
  for (const m of list) {
    // nửa vòng -> 2 lần 1/4 vòng theo chiều kim đồng hồ của mặt gần nhất
    const cwq = m.layer >= (G.N - 1) / 2 ? -1 : 1;
    if (Math.abs(m.q) === 2) { out.push({ ...m, q: cwq }); out.push({ ...m, q: cwq }); } else out.push({ ...m });
  }
  return out;
}
function randomScramble(N, len) {
  const out = [];
  let lastAxis = -1, lastLayers = [];
  while (out.length < len) {
    const axis = Math.floor(Math.random() * 3);
    const layer = Math.floor(Math.random() * N);
    if (N === 3 && layer === 1) continue; // 3x3: chỉ xoay mặt ngoài
    if (axis === lastAxis && lastLayers.includes(layer)) continue;
    if (axis !== lastAxis) lastLayers = [];
    lastAxis = axis; lastLayers.push(layer);
    out.push({ axis, layer, q: Math.random() < 0.5 ? 1 : -1 });
  }
  return out;
}

async function startGame(N, level) {
  show('game');
  ensureGameCube();
  stopTimer();
  clearTimeout(G.idle);
  Object.assign(G, { N, level, history: [], moves: 0, hints: 0, t0: 0, plan: null, hintOn: false, solved: false, ready: false });
  $('#game-title').textContent = `Khối ${N}×${N} • ${LEVEL_VN[level]}`;
  updateStats();
  G.cube.build(N, FACE_COLORS);
  G.cube.resize();
  G.cube.locked = true;
  setHintText('Đang xáo trộn khối…');
  let scr;
  if (N === 3 && level === 'kho') {
    loading(true, 'Đang chuẩn bị bộ giải…');
    try { await initSolver(); scr = parseAlg(await solverCall('scramble'), 3); } catch (e) { scr = randomScramble(3, 22); }
    loading(false);
  } else scr = randomScramble(N, SCRAMBLE_LEN[N][level]);
  for (const m of scr) pushHist(m);
  if (scr.length > 16) G.cube.applyInstant(scr);
  else G.cube.moves(scr, 140);
  G.cube.whenIdle(() => {
    if (G.cube.isSolved()) { return startGame(N, level); }
    G.cube.locked = false; G.ready = true;
    setHintText('Bắt đầu! Vuốt trên khối để xoay một lớp, vuốt ra ngoài khối để đổi góc nhìn. Đồng hồ chạy khi em xoay lượt đầu.');
    armIdle();
  });
  if (S.music) audio.startMusic();
  refreshMusicBtn();
  if (N === 3) initSolver();
}
enterHooks.game = () => { if (G.cube) setTimeout(() => G.cube.resize(), 30); };
leaveHooks.game = () => { audio.stopMusic(); stopTimer(); clearTimeout(G.idle); };

function updateStats() {
  $('#st-moves').textContent = G.moves;
  $('#st-hints').textContent = G.hints;
  $('#st-time').textContent = fmtTime(G.t0 ? (Date.now() - G.t0) / 1000 : 0);
}
function stopTimer() { clearInterval(G.timer); G.timer = null; }
function setHintText(html, flash) {
  $('#hint-text').innerHTML = html;
  if (flash) { const b = $('#hintbar'); b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 600); }
}
function hideHintUI() { G.hintOn = false; $('#btn-hint').classList.remove('pulse'); }
function armIdle() {
  clearTimeout(G.idle);
  if (G.solved || !G.ready) return;
  G.idle = setTimeout(() => {
    if (G.solved || !G.ready || G.cube.busy || current !== 'game') return;
    if (S.autoHint) giveHint(true); else $('#btn-hint').classList.add('pulse');
  }, 5000);
}
function onUserMove(m) {
  audio.click();
  if (!G.t0) { G.t0 = Date.now(); G.timer = setInterval(updateStats, 500); }
  G.moves++;
  pushHist(m);
  if (G.plan && G.plan.length && sameMove(G.plan[0], m)) G.plan.shift(); else G.plan = null;
  updateStats();
  if (G.cube.isSolved()) return finishGame();
  if (G.plan && G.plan.length) setHintText(`Đúng rồi! Còn khoảng <b>${G.plan.length}</b> lượt nữa thôi.`);
  else setHintText('Cứ thử nhé! Bí thì bấm 💡 Gợi ý.');
  armIdle();
}
async function computePlan() {
  if (G.plan && G.plan.length) return G.plan;
  const hist = quarters(G.history.slice().reverse().map(invertMove));
  let plan = hist;
  const fl = G.N === 3 ? G.cube.facelets() : '';
  const centersOk = G.N === 3 && 'URFDLB'.split('').every((f, i) => fl[i * 9 + 4] === f);
  if (centersOk && hist.length > 10) {
    try {
      await initSolver();
      const sol = await solverCall('solve', fl);
      const kc = quarters(parseAlg(sol, 3));
      if (kc.length < hist.length) plan = kc;
    } catch (e) { /* dùng lịch sử */ }
  }
  G.plan = plan;
  return plan;
}
async function giveHint(auto) {
  if (!G.ready || G.solved || G.cube.busy) return;
  const before = G.moves;
  const plan = await computePlan();
  if (G.moves !== before || !plan.length || G.cube.busy) return;
  const m = plan[0];
  if (!G.hintOn) { G.hints++; updateStats(); }
  G.hintOn = true;
  G.cube.showHint(m);
  audio.hintSound();
  const cn = G.N % 2 ? (f) => DEFAULT_COLOR_NAME[G.cube.centerColor(f)] : null;
  setHintText((auto ? 'Ếch gợi ý: ' : '') + describeMove(m, G.N, cn) + ' – theo mũi tên hồng.', true);
}
$('#btn-hint').addEventListener('click', () => { $('#btn-hint').classList.remove('pulse'); giveHint(false); });
$('#btn-undo').addEventListener('click', () => {
  if (!G.ready || G.solved || G.cube.busy || !G.moves) return;
  const h = G.history[G.history.length - 1];
  if (!h) return;
  G.cube.move(invertMove({ ...h, q: Math.abs(h.q) === 2 ? 1 : h.q }), { user: true });
});
$('#btn-new').addEventListener('click', () => { audio.pop(); startGame(G.N, G.level); });
$('#btn-view').addEventListener('click', () => { G.cube && G.cube.resetView(); });
function refreshMusicBtn() { $('#btn-music').textContent = S.music ? '🔊' : '🔇'; }
$('#btn-music').addEventListener('click', () => {
  S.music = !S.music; audio.settings.music = S.music; saveS();
  if (S.music) audio.startMusic(); else audio.stopMusic();
  refreshMusicBtn();
});

// ---------------- điểm ----------------
function scoresAll() { return store.get('scores', []); }
function scoresFor(N) { return scoresAll().filter((s) => s.n === N).sort((a, b) => b.score - a.score); }
function calcScore(N, level, sec, hints) {
  const base = Math.round(BASE[N] * LVF[level]);
  const k = base / 1000;
  return Math.max(Math.round(base * 0.1), Math.round(base - sec * k - hints * 20 * k));
}
let lastRecordId = null;
function finishGame() {
  G.solved = true; G.ready = false; stopTimer(); clearTimeout(G.idle);
  const sec = (Date.now() - G.t0) / 1000;
  const score = calcScore(G.N, G.level, sec, G.hints);
  const stars = G.hints === 0 ? 3 : G.hints <= 3 ? 2 : 1;
  const prevBest = scoresFor(G.N)[0];
  const rec = { id: Date.now(), n: G.N, level: G.level, name: S.name || 'Bạn nhỏ', score, sec: Math.round(sec), moves: G.moves, hints: G.hints, stars, date: new Date().toISOString().slice(0, 10) };
  const all = scoresAll(); all.push(rec); store.set('scores', all.slice(-300));
  lastRecordId = rec.id;
  updateStats();
  setTimeout(() => celebrate({
    sub: `Em đã giải xong khối ${G.N}×${G.N} (${LEVEL_VN[G.level]})!`,
    stars, score, record: !prevBest || score > prevBest.score,
    stats: `⏱ ${fmtTime(sec)} &nbsp; 🔄 ${G.moves} lượt &nbsp; 💡 ${G.hints} gợi ý`, askName: true,
  }), 350);
}

// ---------------- màn chúc mừng ----------------
let confettiRAF = null;
function celebrate(o) {
  audio.stopMusic();
  audio.fanfare();
  $('#cele-sub').innerHTML = o.sub;
  $('#cele-stars').textContent = o.stars ? '⭐'.repeat(o.stars) + '☆'.repeat(3 - o.stars) : '🎉🎉🎉';
  $('#cele-score').textContent = o.score != null ? o.score + ' điểm' : '';
  $('#cele-record').classList.toggle('show', !!o.record);
  $('#cele-stats').innerHTML = o.stats || '';
  $('#cele-namebox').style.display = o.askName ? '' : 'none';
  $('#cele-name').value = S.name;
  $('#cele-again').style.display = o.askName ? '' : 'none';
  $('#celebrate').classList.add('show');
  startConfetti();
  if (S.music) setTimeout(() => { if ($('#celebrate').classList.contains('show')) audio.startMusic(); }, 3500);
}
function saveName() {
  const nm = $('#cele-name').value.trim();
  if (!nm || $('#cele-namebox').style.display === 'none') return;
  S.name = nm; saveS();
  const all = scoresAll(); const r = all.find((x) => x.id === lastRecordId);
  if (r) { r.name = nm; store.set('scores', all); }
}
function closeCelebrate() { saveName(); $('#celebrate').classList.remove('show'); cancelAnimationFrame(confettiRAF); audio.stopMusic(); }
$('#cele-home').addEventListener('click', () => { closeCelebrate(); show('home'); });
$('#cele-again').addEventListener('click', () => { closeCelebrate(); startGame(G.N, G.level); });
function startConfetti() {
  const cv = $('#confetti'), ctx = cv.getContext('2d');
  cv.width = cv.clientWidth * devicePixelRatio; cv.height = cv.clientHeight * devicePixelRatio;
  const cols = ['#ff2fa8', '#ffd500', '#00a651', '#1565e0', '#ff7a00', '#e0242e', '#ffffff'];
  const P = Array.from({ length: 160 }, () => ({ x: Math.random() * cv.width, y: -Math.random() * cv.height, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, s: (5 + Math.random() * 8) * devicePixelRatio, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, c: cols[(Math.random() * cols.length) | 0] }));
  const step = () => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of P) {
      p.x += p.vx; p.y += p.vy * devicePixelRatio; p.a += p.va;
      if (p.y > cv.height + 20) { p.y = -20; p.x = Math.random() * cv.width; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    }
    confettiRAF = requestAnimationFrame(step);
  };
  cancelAnimationFrame(confettiRAF); step();
}

// ---------------- bảng điểm ----------------
let scoreN = 3;
function renderScores() {
  $$('#score-chips button').forEach((b) => b.classList.toggle('on', +b.dataset.n === scoreN));
  const list = scoresFor(scoreN).slice(0, 20);
  const el = $('#score-list');
  if (!list.length) { el.innerHTML = '<div class="empty">Chưa có điểm nào cho khối này.<br>Chơi một ván nhé! 🐸</div>'; return; }
  const medal = ['🥇', '🥈', '🥉'];
  el.innerHTML = list.map((r, i) => `<div class="srow"><div class="rk">${medal[i] || i + 1}</div><div><div class="nm">${esc(r.name)} ${'⭐'.repeat(r.stars)}</div><div class="mt">${LEVEL_VN[r.level]} • ⏱ ${fmtTime(r.sec)} • 🔄 ${r.moves} • 💡 ${r.hints} • ${r.date.split('-').reverse().join('/')}</div></div><div class="pt">${r.score}</div></div>`).join('');
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
$$('#score-chips button').forEach((b) => b.addEventListener('click', () => { scoreN = +b.dataset.n; renderScores(); }));
$('#score-clear').addEventListener('click', () => {
  if (confirm(`Xoá hết điểm của khối ${scoreN}×${scoreN}?`)) { store.set('scores', scoresAll().filter((s) => s.n !== scoreN)); renderScores(); }
});
enterHooks.scores = () => { scoreN = S.size; renderScores(); };

// ---------------- cài đặt ----------------
enterHooks.settings = () => {
  $('#set-name').value = S.name; $('#set-music').checked = S.music; $('#set-sfx').checked = S.sfx; $('#set-auto').checked = S.autoHint;
  $('#ver').textContent = 'phiên bản ' + VERSION;
};
$('#set-name').addEventListener('change', (e) => { S.name = e.target.value.trim(); saveS(); });
$('#set-music').addEventListener('change', (e) => { S.music = e.target.checked; audio.settings.music = S.music; saveS(); });
$('#set-sfx').addEventListener('change', (e) => { S.sfx = e.target.checked; audio.settings.sfx = S.sfx; saveS(); });
$('#set-auto').addEventListener('change', (e) => { S.autoHint = e.target.checked; saveS(); });

// ---------------- học cách xếp ----------------
const WB = { U: 0xffd500, D: 0xffffff, F: 0x00a651, B: 0x1565e0, R: 0xff7a00, L: 0xe0242e }; // trắng ở dưới
const STEPS = [
  { t: 'Bước 1: Dấu cộng trắng', p: 'Đưa 4 cạnh có màu trắng xuống mặt dưới thành dấu cộng. Màu bên hông mỗi cạnh phải trùng với màu tâm bên cạnh. Bước này em tự nghĩ nhé, ví dụ một cạnh từ trên đưa xuống bằng F2.', alg: 'F2' },
  { t: 'Bước 2: Bốn góc trắng', p: 'Tìm góc có màu trắng ở tầng trên, xoay U để nó nằm ngay trên chỗ cần đặt (góc phải phía trước). Lặp lại công thức cho đến khi góc vào đúng chỗ.', alg: "R U R' U'" },
  { t: 'Bước 3: Tầng giữa', p: 'Tìm cạnh không có màu vàng ở tầng trên, xoay U cho màu trước khớp tâm trước. Cần đưa sang phải thì dùng công thức 1, sang trái dùng công thức 2.', alg: "U R U' R' U' F' U F", alg2: "U' L' U L U F U' F'" },
  { t: 'Bước 4: Dấu cộng vàng', p: 'Nhìn mặt vàng ở trên. Nếu thấy dấu chấm, chữ L hay đường thẳng, giữ đúng tư thế rồi làm công thức đến khi ra dấu cộng.', alg: "F R U R' U' F'" },
  { t: 'Bước 5: Khớp cạnh vàng', p: 'Xoay U cho 2 cạnh khớp màu tâm bên hông. Đặt 2 cạnh đúng ở phía sau và bên phải rồi làm công thức.', alg: "R U R' U R U2 R' U" },
  { t: 'Bước 6: Đặt góc vàng đúng chỗ', p: 'Tìm một góc đã đúng chỗ (màu khớp, chưa cần đúng hướng), để nó ở phải phía trước rồi làm công thức, lặp đến khi cả 4 góc đúng chỗ.', alg: "U R U' L' U R' U' L" },
  { t: 'Bước 7: Xoay góc vàng', p: "Lật để góc cần xoay ở phải phía trước. Làm R' D' R D lặp lại đến khi màu vàng lên trên, rồi chỉ xoay U để đưa góc tiếp theo vào. Đừng lo khi khối bị rối giữa chừng!", alg: "R' D' R D R' D' R D" },
];
const NOTES = ["R", "R'", "L", "L'", "U", "U'", "D", "D'", "F", "F'", "B", "B'"];
let L = { cube: null, playing: false };
function buildLearn() {
  const el = $('#learn-list');
  el.innerHTML = `<div class="card step"><h3>Ký hiệu xoay</h3><p>Mỗi chữ là một mặt: <b>R</b> phải, <b>L</b> trái, <b>U</b> trên, <b>D</b> dưới, <b>F</b> trước, <b>B</b> sau. Chữ đứng một mình là xoay mặt đó <b>theo chiều kim đồng hồ</b> khi nhìn thẳng vào mặt đó. Có dấu <b>'</b> là xoay ngược lại, có số <b>2</b> là xoay 2 lần. Bấm để xem:</p><div class="notation">${NOTES.map((n) => `<button data-n="${n}">${n}</button>`).join('')}</div><div class="algrow" style="margin-top:8px"><button id="learn-reset">↺ Khối về ban đầu</button></div></div>` +
    STEPS.map((s, i) => `<div class="card step"><h3>${s.t}</h3><p>${s.p}</p><div class="algrow"><span class="alg">${s.alg}</span><button data-s="${i}">▶ Xem</button></div>${s.alg2 ? `<div class="algrow" style="margin-top:6px"><span class="alg">${s.alg2}</span><button data-s2="${i}">▶ Xem</button></div>` : ''}</div>`).join('') +
    `<div class="card step"><h3>Mẹo cho khối 2×2, 4×4, 5×5</h3><p>Khối 2×2 giải giống bước 2, 6, 7 của khối 3×3. Khối 4×4 và 5×5: ghép các ô tâm cùng màu, ghép các cạnh thành cặp, rồi giải như khối 3×3. Trong phần chơi, cứ bấm 💡 để ếch chỉ đường!</p></div>`;
  el.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => { if (!L.cube.busy) { audio.click(); playTokens([b.dataset.n], 450, false); } }));
  el.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => demo(STEPS[+b.dataset.s].alg)));
  el.querySelectorAll('[data-s2]').forEach((b) => b.addEventListener('click', () => demo(STEPS[+b.dataset.s2].alg2)));
  $('#learn-reset').addEventListener('click', () => { L.cube.build(3, WB); $('#learn-alg').innerHTML = ''; });
}
function playTokens(toks, dur, keepLine) {
  const line = $('#learn-alg');
  if (!keepLine) line.innerHTML = toks.map((t) => `<span class="tok">${t}</span>`).join('');
  const spans = line.querySelectorAll('.tok');
  let i = 0;
  const next = () => {
    spans.forEach((s, k) => s.classList.toggle('now', k === i));
    if (i >= toks.length) { L.playing = false; return; }
    L.cube.move(parseMove(toks[i], 3), { dur });
    i++;
    L.cube.whenIdle(() => setTimeout(next, 120));
  };
  L.playing = true; next();
}
function demo(alg) {
  if (L.playing || L.cube.busy) return;
  audio.pop();
  L.cube.build(3, WB);
  const toks = alg.split(' ');
  L.cube.applyInstant(parseAlg(alg, 3).reverse().map(invertMove));
  $('#learn-alg').innerHTML = toks.map((t) => `<span class="tok">${t}</span>`).join('');
  setTimeout(() => playTokens(toks, 480, true), 600);
}
enterHooks.learn = () => {
  if (!L.cube) { L.cube = new Cube3D($('#learn-view'), { interactive: false }); L.cube.build(3, WB); buildLearn(); }
  setTimeout(() => L.cube.resize(), 30);
};

// ---------------- camera ----------------
const SCAN_STEPS = [
  { t: 'Mặt 1/6: mặt TRƯỚC', d: 'Chọn một mặt làm mặt TRÊN (nên là mặt có tâm trắng) và giữ nó luôn ở trên. Đưa mặt trước vào khung rồi bấm Chụp.' },
  { t: 'Mặt 2/6: mặt PHẢI', d: 'Xoay CẢ khối sang trái 1/4 vòng (mặt bên phải ra phía trước). Mặt trên vẫn ở trên.' },
  { t: 'Mặt 3/6: mặt SAU', d: 'Xoay cả khối sang trái thêm 1/4 vòng nữa.' },
  { t: 'Mặt 4/6: mặt TRÁI', d: 'Xoay cả khối sang trái thêm 1/4 vòng nữa.' },
  { t: 'Mặt 5/6: mặt TRÊN', d: 'Xoay sang trái 1 lần nữa để mặt TRƯỚC quay về, rồi lật mặt TRÊN về phía em (mặt trước xuống dưới).' },
  { t: 'Mặt 6/6: mặt DƯỚI', d: 'Lật ngược lại 2 lần (về phía xa em) để mặt DƯỚI hướng vào camera, mặt trước ở phía trên.' },
];
const SCAN_FACE = ['F', 'R', 'B', 'L', 'U', 'D']; // thứ tự quét
const NET_POS = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
const C = { scanner: null, idx: 0, samples: [], faces: null, colors: null };

function renderMiniNet() {
  const el = $('#net-mini'); el.innerHTML = '';
  const cells = {};
  for (let i = 0; i < 12; i++) { const d = document.createElement('div'); d.style.visibility = 'hidden'; el.appendChild(d); cells[i] = d; }
  SCAN_FACE.forEach((f, i) => {
    const [x, y] = NET_POS[f]; const d = cells[y * 4 + x];
    d.style.visibility = 'visible';
    if (i < C.samples.length / 9) d.style.background = `rgb(${C.samples[i * 9 + 4].join(',')})`;
    d.classList.toggle('cur', i === C.idx);
  });
}
function renderScanStep() {
  const s = SCAN_STEPS[Math.min(C.idx, 5)];
  $('#cam-step').textContent = s.t; $('#cam-tip').textContent = s.d;
  $('#cam-redo').disabled = C.idx === 0;
  renderMiniNet();
}
enterHooks.camera = async () => {
  C.idx = 0; C.samples = []; renderScanStep();
  initSolver();
  if (!C.scanner) C.scanner = new Scanner($('#cam-video'), $('#cam-grid'), $('#cam-msg'));
  try { await C.scanner.start(); }
  catch (e) { $('#cam-msg').textContent = 'Không mở được camera. Em hãy cho phép ứng dụng dùng camera, hoặc bấm ✏️ Tự tô.'; }
};
leaveHooks.camera = () => { C.scanner && C.scanner.stop(); };
$('#cam-shot').addEventListener('click', () => {
  const s = C.scanner && C.scanner.sample();
  if (!s) { toast('Camera chưa sẵn sàng'); return; }
  audio.pop();
  C.samples.splice(C.idx * 9, 9, ...s);
  C.idx++;
  if (C.idx >= 6) { buildReview(); show('review'); return; }
  renderScanStep();
  toast('Đã chụp! ' + SCAN_STEPS[C.idx].t, 1500);
});
$('#cam-redo').addEventListener('click', () => { if (C.idx > 0) { C.idx--; C.samples.length = C.idx * 9; renderScanStep(); } });
$('#cam-manual').addEventListener('click', () => {
  // tô tay: bắt đầu từ khối đã giải, người dùng tự sửa
  C.samples = [];
  const canonRGB = { F: [20, 165, 80], R: [190, 25, 40], B: [25, 85, 200], L: [245, 115, 20], U: [235, 235, 235], D: [225, 215, 40] };
  for (const f of SCAN_FACE) for (let i = 0; i < 9; i++) C.samples.push(canonRGB[f]);
  buildReview(); show('review');
});

// ---------------- kiểm tra màu ----------------
let selColor = 'W';
function buildReview() {
  const { cls, faceColor } = classify(C.samples);
  C.faceColor = faceColor; // màu chuẩn của mặt quét thứ i
  C.cls = cls; // lớp (mặt) của từng ô
  renderNet();
  const pal = $('#palette'); pal.innerHTML = '';
  faceColor.forEach((k, i) => {
    const b = document.createElement('button'); b.style.background = CANON[k].css; b.dataset.i = i;
    b.addEventListener('click', () => { selColor = i; pal.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
    pal.appendChild(b);
  });
  selColor = 0; pal.firstChild.classList.add('on');
  $('#review-err').textContent = '';
}
function renderNet() {
  const el = $('#net'); el.innerHTML = '';
  SCAN_FACE.forEach((f, fi) => {
    const [x, y] = NET_POS[f];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const i = fi * 9 + r * 3 + c;
      const d = document.createElement('div');
      d.style.gridColumn = x * 3 + c + 1; d.style.gridRow = y * 3 + r + 1;
      d.style.background = CANON[C.faceColor[C.cls[i]]].css;
      if (r === 1 && c === 1) d.className = 'center';
      else d.addEventListener('click', () => { C.cls[i] = selColor; audio.click(); renderNet(); $('#review-err').textContent = ''; });
      el.appendChild(d);
    }
  });
}
function cubeString() {
  // Chuỗi URFDLB cho bộ giải. Ô quét theo thứ tự SCAN_FACE, mỗi mặt đúng hướng Kociemba.
  const letter = (cl) => SCAN_FACE[cl];
  let out = '';
  for (const f of ['U', 'R', 'F', 'D', 'L', 'B']) {
    const fi = SCAN_FACE.indexOf(f);
    for (let k = 0; k < 9; k++) out += letter(C.cls[fi * 9 + k]);
  }
  return out;
}
const ERR_VN = {
  count: (e) => `Màu ${CANON[C.faceColor[SCAN_FACE.indexOf(e.face)]].name.toLowerCase()} đang có ${e.n} ô, cần đúng 9 ô.`,
  corner: () => 'Có một ô góc bị nhận sai màu. Em so lại các ô ở góc nhé.',
  edge: () => 'Có một ô cạnh bị nhận sai màu. Em so lại các ô cạnh nhé.',
  twist: () => 'Có một góc bị sai màu (hoặc khối đã bị cạy lắp lệch).',
  flip: () => 'Có một cạnh bị sai màu (hoặc khối đã bị cạy lắp lệch).',
  parity: () => 'Có hai ô bị nhận nhầm đổi chỗ cho nhau. Em kiểm tra lại nhé.',
};
$('#rev-rescan').addEventListener('click', () => show('camera'));
$('#rev-solve').addEventListener('click', async () => {
  const str = cubeString();
  loading(true, 'Ếch đang tìm cách giải…');
  try {
    await initSolver();
    const err = await solverCall('validate', str);
    if (err) { loading(false); $('#review-err').textContent = (ERR_VN[err.code] || (() => 'Màu chưa hợp lệ.'))(err); return; }
    const sol = await solverCall('solve', str);
    loading(false);
    if (!sol) { toast('Khối của em đã xếp xong rồi! 🎉'); return; }
    startGuide(str, sol);
  } catch (e) { loading(false); $('#review-err').textContent = 'Có lỗi khi giải, em thử lại nhé.'; }
});

// ---------------- hướng dẫn từng bước ----------------
const GD = { cube: null, toks: [], i: 0, palette: null, names: null };
function startGuide(str, sol) {
  show('guide');
  if (!GD.cube) GD.cube = new Cube3D($('#guide-view'), { interactive: false });
  const palette = {}, names = {};
  for (const f of ['U', 'R', 'F', 'D', 'L', 'B']) {
    const k = C.faceColor[SCAN_FACE.indexOf(f)];
    palette[f] = CANON[k].hex; names[f] = CANON[k].name;
  }
  GD.palette = palette; GD.names = names;
  GD.cube.build(3, palette);
  GD.cube.setFacelets(str, palette);
  GD.toks = sol.trim().split(/\s+/); GD.i = 0;
  $('#guide-hold').innerHTML = `Cầm khối: tâm <b>${names.U}</b> ở trên, tâm <b>${names.F}</b> hướng về em.`;
  setTimeout(() => { GD.cube.resize(); renderGuide(); }, 40);
}
function renderGuide() {
  const n = GD.toks.length;
  $('#guide-bar').style.width = (GD.i / n) * 100 + '%';
  $('#g-prev').disabled = GD.i === 0;
  if (GD.i >= n) {
    $('#guide-num').textContent = `Xong ${n}/${n} bước`;
    $('#guide-move').textContent = '🎉'; $('#guide-text').textContent = 'Khối của em đã xếp xong!'; $('#guide-next').textContent = '';
    return;
  }
  const tok = GD.toks[GD.i], m = parseMove(tok, 3);
  $('#guide-num').textContent = `Bước ${GD.i + 1}/${n}`;
  $('#guide-move').textContent = tok;
  $('#guide-text').innerHTML = describeMove(m, 3, (f) => GD.names[f]);
  $('#guide-next').textContent = GD.toks.slice(GD.i + 1, GD.i + 5).length ? 'Tiếp theo: ' + GD.toks.slice(GD.i + 1, GD.i + 5).join('  ') : 'Bước cuối cùng!';
  GD.cube.whenIdle(() => GD.cube.showHint(m));
}
$('#g-next').addEventListener('click', () => {
  if (GD.cube.busy) return;
  if (GD.i >= GD.toks.length) return;
  audio.click();
  GD.cube.move(parseMove(GD.toks[GD.i], 3), { dur: 420 });
  GD.i++;
  if (GD.i >= GD.toks.length) GD.cube.whenIdle(() => { renderGuide(); celebrate({ sub: 'Khối thật của em đã được xếp xong! Giỏi quá!', stars: 0 }); });
  else renderGuide();
});
$('#g-prev').addEventListener('click', () => {
  if (GD.cube.busy || GD.i === 0) return;
  GD.i--;
  GD.cube.move(invertMove(parseMove(GD.toks[GD.i], 3)), { dur: 420 });
  renderGuide();
});
$('#g-replay').addEventListener('click', () => {
  if (GD.cube.busy || GD.i >= GD.toks.length) return;
  const m = parseMove(GD.toks[GD.i], 3);
  GD.cube.clearHint();
  GD.cube.move(m, { dur: 520 }); GD.cube.move(invertMove(m), { dur: 520 });
  GD.cube.whenIdle(() => GD.cube.showHint(m));
});

// ---------------- khởi động ----------------
window.__pause = () => { audio.stopMusic(); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.stopMusic();
  else if (current === 'game' && S.music && !G.solved) audio.startMusic();
});
refreshHome();
setTimeout(() => initSolver(), 1500);
if (location.hostname === 'localhost') window.__dbg = { G, GD, C, L, startGame, giveHint, computePlan, buildReview, show, classify, cubeString };
