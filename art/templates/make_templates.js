// イラストの型紙（ガイドの画像）と見本の絵を作る（docs/art_format.md）。
// 使い方：node art/templates/make_templates.js （Playwright の Chromium と、日本語のフォント（IPA Pゴシック）がある環境で）
// 数値は、試し遊びのページ（prototypes/play/index.html）の描き方に合わせている。ページの描き方を変えたら、ここも直して作り直す。
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OUT = __dirname;
const C = 1024, M = 512, B = 400;               // キャンバス、真ん中、体の円の半径（ゲームの体の半径 r が、この 400 ピクセルになる）
const FONT = "'IPAPGothic','IPAGothic',sans-serif";
const EL = { mm: { name: 'まんまる', color: '#FFC93C' }, ob: { name: 'おばか', color: '#F0649A' }, tn: { name: '短足', color: '#2E6FE0' } };
const ENEMY = { small: 34, normal: 42, boss: 64 };  // 敵の体の半径（content/rules/bodies.json）
const PUNI = { 1: 17, 2: 21, 3: 25 };           // ぷにの半径（content/rules/stats.json の sizes）
const px = (logical, r) => (logical * B) / r;   // ゲームの長さ → 型紙のピクセル
const f0 = (x) => Math.round(x);

const svg = (w, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}"><style>text{font-family:${FONT};font-weight:700;}</style>${body}</svg>`;
const label = (x, y, t, size, fill, anchor) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor || 'middle'}" paint-order="stroke" stroke="#FFFFFF" stroke-width="${Math.max(3, size / 5)}" stroke-linejoin="round">${t}</text>`;
const edge = (w) => `<rect x="2" y="2" width="${w - 4}" height="${w - 4}" fill="none" stroke="#8A93A6" stroke-width="4" stroke-dasharray="14 10"/>`;
const cross = `<path d="M${M - 26} ${M}h52M${M} ${M - 26}v52" stroke="#2F80ED" stroke-width="4"/>`;
const light = (x, y) => `<g><path d="M${x} ${y}l46 46" stroke="#E0A100" stroke-width="7" stroke-linecap="round"/><path d="M${x + 50} ${y + 50}l-26 -4l22 -22z" fill="#E0A100"/>${label(x + 62, y + 22, '光は左上から', 30, '#8A6A00', 'start')}</g>`;
const bodyCircle = `<circle cx="${M}" cy="${M}" r="${B}" fill="none" stroke="#2F80ED" stroke-width="6"/>`;
const outside = `<path d="M0 0H${C}V${C}H0Z M${M + B} ${M}a${B} ${B} 0 1 0 ${-2 * B} 0a${B} ${B} 0 1 0 ${2 * B} 0Z" fill="rgba(47,128,237,0.07)" fill-rule="evenodd"/>`;
const zone = (cx, cy, r, dashed) => dashed
  ? `<circle cx="${f0(cx)}" cy="${f0(cy)}" r="${f0(r)}" fill="none" stroke="#E04876" stroke-width="4" stroke-dasharray="12 9"/>`
  : `<circle cx="${f0(cx)}" cy="${f0(cy)}" r="${f0(r)}" fill="rgba(255,111,145,0.2)" stroke="#E04876" stroke-width="4"/>`;
const face = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#1F9D6B" stroke-width="5" stroke-dasharray="16 10"/>`;

// ---- 敵の型紙 ----
function enemyGuide() {
  const n = ENEMY.normal, s = ENEMY.small;
  // 属性の印（左上）：中心 (-0.8r, -0.62r)、半径 clamp(0.42r, 16, 26)。攻撃までの回数（右上）：中心 (0.8r, -0.62r)、半径 21.25（輪の外まで）
  const mx = M - 0.8 * B, my = M - 0.62 * B, cx2 = M + 0.8 * B;
  const markR = (r) => px(Math.min(26, Math.max(16, 0.42 * r)), r), cntR = (r) => px(21.25, r);
  // 属性の輪：半径 r*1.06+6、太さ 5
  const ringR = px(n * 1.06 + 6, n), ringW = px(5, n);
  return svg(C, edge(C) + outside
    + `<circle cx="${M}" cy="${M}" r="${f0(ringR)}" fill="none" stroke="rgba(160,120,0,0.22)" stroke-width="${f0(ringW)}"/>`
    + zone(mx, my, markR(n)) + zone(mx, my, markR(s), true) + zone(cx2, my, cntR(n)) + zone(cx2, my, cntR(s), true)
    + bodyCircle + cross + face(M, 525, 235, 165)
    + label(mx, my - 6, '属性の印', 34, '#B0204E') + label(mx, my + 34, '（隠れる）', 26, '#B0204E')
    + label(cx2, my - 6, '攻撃までの回数', 34, '#B0204E') + label(cx2, my + 34, '（隠れる）', 26, '#B0204E')
    + label(M, 525 + 10, '顔（目）はこのあたり', 34, '#167A53')
    + label(M, M + B - 44, '体の円　直径800（当たりの円）', 34, '#1D5FBF')
    + label(110, 1000, '属性の輪', 26, '#8A6A00', 'start')
    + label(M, 1000, '点線：小さい敵のとき', 26, '#B0204E')
    + label(1010, 1000, '外：はみ出してよい', 26, '#1D5FBF', 'end')
    + light(390, 34)
    + label(M, 140, '敵の型紙　1024×1024・背景は透明', 30, '#3A3F4D'));
}

// ---- キャラクター（ぷに）の型紙 ----
function puniGuide() {
  // 属性の印（玉の外にいるときだけ。右上）：中心 (0.72r, -0.72r)、半径 max(12, 0.6r)
  const bx = M + 0.72 * B, by = M - 0.72 * B, markR = (r) => px(Math.max(12, 0.6 * r), r);
  // 玉の中では 0.78 倍（中くらいのぷにが、ガラス玉 r=40 に入ったときの、玉の円の大きさの目安）
  const inBall = (px(40, PUNI[2] * 0.78));
  return svg(C, edge(C) + outside
    + zone(bx, by, markR(PUNI[2])) + zone(bx, by, markR(PUNI[1]), true)
    + bodyCircle + cross + face(492, 545, 225, 165)
    + label(bx, by + 40, '属性の印', 34, '#B0204E') + label(bx, by + 78, '（玉の外のとき）', 26, '#B0204E')
    + label(492, 555, '顔はこのあたり', 34, '#167A53')
    + label(M, M + B - 44, '体の円　直径800（当たりの円）', 34, '#1D5FBF')
    + label(M, 1000, '点線：小さいぷにのとき　外：はみ出してよい（つぶれる変形で少し動く）', 24, '#3A3F4D')
    + light(56, 34)
    + label(340, 140, 'ぷにの型紙　1024×1024・背景は透明', 30, '#3A3F4D')
    + `<!-- 玉の中の目安：${f0(inBall)} -->`);
}

// ---- 属性の印の型紙（512×512。絵の下の層に置く） ----
function elementGuide(k) {
  const W = 512, h = W / 2;
  // 印は、正方形の絵を丸く切り抜き（内側の円）、属性の色の丸に重ね、ふちを白くする。白いふちは、半径の外側 1 割を隠す
  return svg(W, edge(W)
    + `<circle cx="${h}" cy="${h}" r="${h}" fill="${EL[k].color}"/>`
    + `<circle cx="${h}" cy="${h}" r="${h - 13}" fill="none" stroke="#FFFFFF" stroke-width="26"/>`
    + `<circle cx="${h}" cy="${h}" r="${f0(h * 0.8)}" fill="none" stroke="#3A3F4D" stroke-width="3" stroke-dasharray="10 8"/>`
    + `<path d="M${h - 16} ${h}h32M${h} ${h - 16}v32" stroke="#3A3F4D" stroke-width="3"/>`
    + label(8, 30, EL[k].name + 'の印', 24, '#3A3F4D', 'start')
    + label(8, 58, '512×512', 20, '#3A3F4D', 'start')
    + label(W - 8, W - 38, '点線の円の中に', 20, '#3A3F4D', 'end')
    + label(W - 8, W - 12, '大事なところ', 20, '#3A3F4D', 'end'));
}

// ---- 見本の絵（読み込みを試すため。型のとおりに描いたもの） ----
function sampleEnemy() {
  const horn = (s) => `<path d="M${M + s * 150} ${M - 300} q${s * 60} -150 ${s * 150} -170 q${-s * 10} 120 ${-s * 40} 230 z" fill="#4B3C8C" stroke="#231B47" stroke-width="16" stroke-linejoin="round"/>`;
  const eye = (s) => `<ellipse cx="${M + s * 120}" cy="${M - 40}" rx="68" ry="80" fill="#FFFFFF" stroke="#231B47" stroke-width="12"/><circle cx="${M + s * 120 + 8}" cy="${M - 28}" r="34" fill="#1B1533"/><path d="M${M + s * 190} ${M - 150} L${M + s * 56} ${M - 100}" stroke="#231B47" stroke-width="26" stroke-linecap="round"/>`;
  return svg(C, `<defs><radialGradient id="g" cx="0.36" cy="0.32" r="0.75"><stop offset="0" stop-color="#9A8AE0"/><stop offset="1" stop-color="#3E3474"/></radialGradient></defs>`
    + horn(-1) + horn(1)
    + `<circle cx="${M}" cy="${M}" r="${B}" fill="url(#g)" stroke="#231B47" stroke-width="18"/>`
    + `<ellipse cx="${M - 170}" cy="${M - 210}" rx="70" ry="40" transform="rotate(-35 ${M - 170} ${M - 210})" fill="rgba(255,255,255,0.45)"/>`
    + eye(-1) + eye(1)
    + `<path d="M${M - 90} ${M + 130} q90 -60 180 0" fill="none" stroke="#231B47" stroke-width="20" stroke-linecap="round"/>`
    + `<path d="M${M - 40} ${M + 112} l14 34 l16 -30 M${M + 10} ${M + 104} l14 32 l16 -30" fill="#FFFFFF" stroke="#231B47" stroke-width="8" stroke-linejoin="round"/>`);
}
function samplePuni() {
  return svg(C, `<defs><radialGradient id="g" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.7" stop-color="#F4F2FA"/><stop offset="1" stop-color="#D9D4EA"/></radialGradient></defs>`
    + `<path d="M${M - 210} ${M - 310} q-40 -110 40 -120 q30 60 20 110 z M${M + 200} ${M - 300} q60 -100 90 -60 q-20 70 -70 100 z" fill="#FFFFFF" stroke="#5F5984" stroke-width="16" stroke-linejoin="round"/>`
    + `<ellipse cx="${M}" cy="${M + 10}" rx="${B}" ry="${B - 10}" fill="url(#g)" stroke="#5F5984" stroke-width="18"/>`
    + `<ellipse cx="${M - 150}" cy="${M - 190}" rx="80" ry="42" transform="rotate(-35 ${M - 150} ${M - 190})" fill="#FFFFFF"/>`
    + `<ellipse cx="${M - 120}" cy="${M + 40}" rx="40" ry="56" fill="#2A2346"/><ellipse cx="${M + 100}" cy="${M + 40}" rx="40" ry="56" fill="#2A2346"/>`
    + `<circle cx="${M - 108}" cy="${M + 20}" r="13" fill="#FFFFFF"/><circle cx="${M + 112}" cy="${M + 20}" r="13" fill="#FFFFFF"/>`
    + `<ellipse cx="${M - 200}" cy="${M + 140}" rx="56" ry="30" fill="#FFB3C7"/><ellipse cx="${M + 180}" cy="${M + 140}" rx="56" ry="30" fill="#FFB3C7"/>`
    + `<path d="M${M - 40} ${M + 130} q40 40 80 0" fill="none" stroke="#2A2346" stroke-width="16" stroke-linecap="round"/>`);
}

(async () => {
  const files = {
    'enemy_guide.png': enemyGuide(), 'puni_guide.png': puniGuide(),
    'element_guide_mm.png': elementGuide('mm'), 'element_guide_ob.png': elementGuide('ob'), 'element_guide_tn.png': elementGuide('tn'),
    'sample_enemy.png': sampleEnemy(), 'sample_puni.png': samplePuni(),
  };
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [name, s] of Object.entries(files)) {
    const w = +s.match(/width="(\d+)"/)[1];
    await page.setViewportSize({ width: w, height: w });
    await page.setContent('<!doctype html><html><body style="margin:0;background:transparent">' + s + '</body></html>');
    await page.evaluate(() => document.fonts.ready);
    await page.locator('svg').screenshot({ path: path.join(OUT, name), omitBackground: true });
    console.log(name, w + '×' + w, fs.statSync(path.join(OUT, name)).size + 'バイト');
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
