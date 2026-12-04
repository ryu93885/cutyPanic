// ステータスの効き方を測る（2026-12-05。docs/stats.md の2章。V-6 の bench を使う）
// node probe.js base   … 当たった強さの分布（今の式）
// node probe.js sens   … ステータスを1つずつ（全員まとめて±20%）変えたときの、時間とダメージの変わり方（今の式）
// node probe.js sens2  … 同じことを、案のダメージの式（当たった速さ ÷ 400、0.3〜3.5倍）で。式は FORM='{"ref":400,"lo":0.3,"hi":3.5}' のように変えられる
// 結果は raw/ に書き出す（大きいのでコミットしない）。まとめは node analyze.js base.json（sens.json、sens2.json）で results/ に書く
'use strict';
const path = require('path');
const fs = require('fs');
const V6 = path.join(__dirname, '..');
const { openBench } = require(path.join(V6, 'bench'));
const { REC } = require(path.join(V6, 'values'));
const { mean, quantile } = require(path.join(V6, 'stats'));

const OUTDIR = path.join(__dirname, 'raw');
const N = +(process.env.N || 40);
const STAGES = ['s1', 's2', 's3'];
const COMPS = (process.env.COMPS || 'a,b,c,d,e').split(',');
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);

function replaceOnce(s, from, to) {
  const i = s.indexOf(from);
  if (i < 0 || s.indexOf(from, i + 1) >= 0) throw new Error('not found or many: ' + from.slice(0, 70));
  return s.slice(0, i) + to + s.slice(i + from.length);
}
// settings.__st：{ atk, def, mass, speed, rest, r, decouple, rec, form } を、戦闘の中で読む
function patch(html) {
  let s = html;
  const ST = '(settings.__st || {})';
  // 速さ：重さから決める式に、速さの倍率を掛ける。decouple のときは、重さの倍率を掛ける前の重さで決める
  s = replaceOnce(s, '    u.speed = clamp(1.32 - 0.1 * u.mass, 0.85, 1.3);',
    '    { const st = ' + ST + '; const mm = st.decouple ? (st.mass || 1) : 1; u.speed = clamp(1.32 - 0.1 * (u.mass / mm), 0.85, 1.3) * (st.speed || 1); }');
  // 防御力
  s = replaceOnce(s, '    u.def = DEF_BASE;\n', '    u.def = DEF_BASE * (' + ST + '.def || 1);\n');
  s = replaceOnce(s, '      def: DEF_BASE * (fav ? FAV_MUL : 1),', '      def: DEF_BASE * (' + ST + '.def || 1) * (fav ? FAV_MUL : 1),');
  // 跳ね返り（玉の外のぷに）
  s = replaceOnce(s, '      rest: REST_BARE * (el === \'mm\' ? UP_MUL : 1),', '      rest: Math.min(0.98, REST_BARE * (' + ST + '.rest || 1) * (el === \'mm\' ? UP_MUL : 1)),');
  // ダメージの式：form で選ぶ。0＝今（atk × clamp(impact/300, 0.4, 2.5)）
  s = replaceOnce(s, '        const dmg = Math.round(u.atk * clamp(c.impact / 300, 0.4, 2.5) * m * powerMul());',
    '        const st = ' + ST + ', F = st.form || null;\n'
    + '        const fac = F ? clamp(Math.pow(c.impact / F.ref, F.pow || 1), F.lo, F.hi) : clamp(c.impact / 300, 0.4, 2.5);\n'
    + '        const dmg = Math.round(u.atk * fac * m * powerMul());\n'
    + '        if (st.rec) { const d = state.diag || (state.diag = { imp: [], cap: [] }); d.imp.push(Math.round(c.impact)); d.cap.push(u.cap ? 1 : u.merged ? 2 : 0); }');
  return s;
}

const SIZES = { 1: { r: 17, mass: 0.6, atk: 11 }, 2: { r: 21, mass: 1.0, atk: 14 }, 3: { r: 25, mass: 1.4, atk: 17 } };
function sizeObjs(st) {
  const o = {};
  for (const k of [1, 2, 3]) o[k] = { r: Math.round(SIZES[k].r * (st.r || 1)), mass: SIZES[k].mass * (st.mass || 1), atk: SIZES[k].atk * (st.atk || 1) };
  return o;
}
function specsFor(key, st, extra) {
  const out = [];
  const params = structuredClone(REC);
  params.objs.PUNI_SIZES = sizeObjs(st);
  for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N))
    out.push({ aim: 'human', noDefeat: true, use: { smart: true }, stage, comp, seed, params, settings: { __st: st }, _k: key, _stage: stage, _comp: comp, _seed: seed, ...(extra || {}) });
  return out;
}

async function main() {
  const mode = process.argv[2] || 'base';
  const bench = await openBench({ workers: 4, patch });
  const t0 = Date.now();
  let specs = [];
  if (mode === 'base') {
    specs = specsFor('base', { rec: 1 });
  } else if (mode === 'sens' || mode === 'sens2') {
    const form = mode === 'sens2' ? (process.env.FORM ? JSON.parse(process.env.FORM) : { ref: 400, lo: 0.3, hi: 3.5 }) : null;
    const V = [['base', {}]];
    for (const [k, lo, hi] of [['atk', 0.8, 1.2], ['def', 0.8, 1.2], ['mass', 0.8, 1.2], ['speed', 0.8, 1.2], ['rest', 0.8, 1.2], ['r', 0.8, 1.2]]) {
      V.push([k + '-lo', { [k]: lo }]); V.push([k + '-hi', { [k]: hi }]);
    }
    V.push(['massPure-lo', { mass: 0.8, decouple: 1 }]); V.push(['massPure-hi', { mass: 1.2, decouple: 1 }]);
    for (const [k, st] of V) specs.push(...specsFor(k, form ? { ...st, form, rec: k === 'base' ? 1 : 0 } : st));
  }
  const rows = await bench.run(specs, (d, n) => { if (d % 500 === 0 || d === n) process.stderr.write(d + '/' + n + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + 's\n'); });
  await bench.close();
  fs.mkdirSync(OUTDIR, { recursive: true });
  const file = path.join(OUTDIR, (process.env.OUT || mode) + '.json');
  fs.writeFileSync(file, JSON.stringify(specs.map((s, i) => ({ k: s._k, stage: s._stage, comp: s._comp, seed: s._seed, ...rows[i] }))));
  console.log('wrote', file, specs.length, 'battles', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
main().catch((e) => { console.error(e); process.exit(1); });
