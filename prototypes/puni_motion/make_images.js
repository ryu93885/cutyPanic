// art/web/ の絵を、この試作で使う data URL にして images.js に書く（ページを、このフォルダだけで開けるように）
//   node prototypes/puni_motion/make_images.js
// 絵を変えたら作り直す。images.js は手で書き換えない
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', '..', 'art', 'web');
const LIST = { enemy01: 'enemies/enemy01.webp', mm: 'elements/el_mm.webp' };
const out = {};
for (const [k, p] of Object.entries(LIST)) out[k] = 'data:image/webp;base64,' + fs.readFileSync(path.join(WEB, p)).toString('base64');
fs.writeFileSync(path.join(__dirname, 'images.js'), '// make_images.js で作った（art/web/ の絵）。手で書き換えない\nwindow.PUNI_IMAGES = ' + JSON.stringify(out, null, 1) + ';\n');
console.log('images.js を作りました（' + Object.keys(out).join('、') + '）');
