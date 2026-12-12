// Gọi bộ giải trong Web Worker; nếu không được thì chạy trên luồng chính
let worker = null, seq = 0;
const pending = new Map();
let local = null;
function startWorker() {
  try {
    worker = new Worker('js/solver-worker.js');
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id); if (!p) return;
      pending.delete(e.data.id);
      e.data.err ? p.reject(new Error(e.data.err)) : p.resolve(e.data.res);
    };
    worker.onerror = () => { worker = null; for (const [, p] of pending) p.fallback(); pending.clear(); };
  } catch (e) { worker = null; }
}
async function viaLocal(cmd, arg) {
  if (!local) local = await import('./solver-core.js');
  await new Promise((r) => setTimeout(r, 30));
  if (cmd === 'init') { local.init(); return 'ok'; }
  return local[cmd](arg);
}
export function call(cmd, arg) {
  if (!worker) return viaLocal(cmd, arg);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject, fallback: () => viaLocal(cmd, arg).then(resolve, reject) });
    worker.postMessage({ id, cmd, arg });
  });
}
let initP = null;
export function initSolver() {
  if (!initP) { startWorker(); initP = call('init'); }
  return initP;
}
