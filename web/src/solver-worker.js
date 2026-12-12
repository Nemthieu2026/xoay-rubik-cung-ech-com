import { init, solve, scramble, validate } from './solver-core.js';
self.onmessage = (e) => {
  const { id, cmd, arg } = e.data;
  try {
    let res;
    if (cmd === 'init') { init(); res = 'ok'; }
    else if (cmd === 'solve') res = solve(arg);
    else if (cmd === 'scramble') res = scramble();
    else if (cmd === 'validate') res = validate(arg);
    self.postMessage({ id, res });
  } catch (err) { self.postMessage({ id, err: String(err && err.message || err) }); }
};
