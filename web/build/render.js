const { Resvg } = require('@resvg/resvg-js'); const fs = require('fs');
const [,, src, dst, size] = process.argv;
const r = new Resvg(fs.readFileSync(src), { fitTo: { mode: 'width', value: +size } });
fs.writeFileSync(dst, r.render().asPng());
