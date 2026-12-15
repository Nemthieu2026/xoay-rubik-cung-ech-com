// Âm thanh tự tổng hợp bằng Web Audio (không dùng file nhạc ngoài)
let ctx = null, master = null, bgmGain = null;
export const settings = { music: true, sfx: true };

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0.16; bgmGain.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlock() {
  // iPhone: phát cả khi gạt nút im lặng (Safari 16.4+), và mở khoá âm thanh bằng một tiếng câm
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  const c = ac(); if (!c) return false;
  try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) {}
  return c.state === 'running';
}

function tone(freq, t, dur, { type = 'triangle', vol = 0.3, out, attack = 0.01, slide = 0 } = {}) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out || master);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, { vol = 0.2, out, freq = 3000, q = 0.8 } = {}) {
  const c = ac(); if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(out || master);
  s.start(t);
}
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export function click() {
  if (!settings.sfx) return; const c = ac(); if (!c) return;
  tone(880, c.currentTime, 0.06, { type: 'square', vol: 0.05, slide: 0.6 });
}
export function pop() {
  if (!settings.sfx) return; const c = ac(); if (!c) return;
  tone(520, c.currentTime, 0.12, { type: 'sine', vol: 0.18, slide: 1.8 });
}
export function hintSound() {
  if (!settings.sfx) return; const c = ac(); if (!c) return;
  const t = c.currentTime;
  tone(midi(76), t, 0.12, { vol: 0.12 }); tone(midi(83), t + 0.1, 0.18, { vol: 0.12 });
}

// ---- nhạc nền: vòng lặp vui tươi 8 ô nhịp, gam ngũ cung ----
const BPM = 112, STEP = 60 / BPM / 2; // nốt móc đơn
const MEL = [72, 0, 76, 79, 81, 79, 76, 0, 74, 76, 79, 0, 76, 74, 72, 0,
  72, 0, 76, 79, 84, 81, 79, 0, 81, 79, 76, 74, 76, 0, 72, 0,
  69, 72, 74, 76, 79, 0, 76, 74, 72, 74, 76, 0, 79, 81, 79, 0,
  84, 0, 81, 79, 76, 79, 81, 0, 79, 76, 74, 76, 72, 0, 0, 0];
const BASS = [48, 55, 45, 52, 50, 57, 43, 50];
let timer = null, step = 0, nextT = 0;
function schedule() {
  const c = ctx; if (!c) return;
  while (nextT < c.currentTime + 0.25) {
    const i = step % 64;
    const n = MEL[i];
    if (n) tone(midi(n), nextT, STEP * 0.9, { type: 'triangle', vol: 0.5, out: bgmGain });
    if (i % 4 === 0) { const b = BASS[(i / 8) | 0]; tone(midi(b), nextT, STEP * 1.8, { type: 'sine', vol: 0.7, out: bgmGain }); }
    if (i % 2 === 1) noise(nextT, 0.05, { vol: 0.25, out: bgmGain, freq: 8000, q: 1.2 });
    if (i % 8 === 4) noise(nextT, 0.12, { vol: 0.5, out: bgmGain, freq: 1800, q: 0.7 });
    nextT += STEP; step++;
  }
}
export function startMusic() {
  if (!settings.music) return;
  const c = ac(); if (!c || timer) return;
  bgmGain.gain.cancelScheduledValues(c.currentTime);
  bgmGain.gain.setTargetAtTime(0.16, c.currentTime, 0.2);
  nextT = c.currentTime + 0.1; step = 0;
  timer = setInterval(schedule, 90);
}
export function stopMusic() {
  if (timer) { clearInterval(timer); timer = null; }
  if (ctx) bgmGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.1);
}
export function musicPlaying() { return !!timer; }

// ---- nhạc chúc mừng + tiếng vỗ tay hò reo ----
export function fanfare() {
  const c = ac(); if (!c) return;
  const t = c.currentTime + 0.05;
  if (settings.sfx || settings.music) {
    const seq = [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [79, 0.6], [84, 0.72]];
    for (const [n, d] of seq) { tone(midi(n), t + d, 0.25, { type: 'square', vol: 0.12 }); tone(midi(n - 12), t + d, 0.25, { type: 'triangle', vol: 0.2 }); }
    for (const n of [72, 76, 79, 84]) tone(midi(n), t + 0.95, 1.3, { type: 'triangle', vol: 0.16, attack: 0.03 });
    // vỗ tay
    for (let i = 0; i < 40; i++) noise(t + 0.9 + Math.random() * 2.2, 0.06, { vol: 0.35, freq: 1200 + Math.random() * 1500, q: 1.5 });
    // "yay" trượt lên
    tone(400, t + 1.0, 0.5, { type: 'sawtooth', vol: 0.05, slide: 2.2 });
  }
}
