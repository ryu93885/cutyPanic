// ぷにごとのステータス（型）と、属性で下がるステータス（U-35）と、ダメージの式を入れて測る（2026-12-05。docs/stats.md）
// node seven.js typeall … 6つの型の釣り合い（全員を同じ型にして、バランス型と比べる）
// node seven.js forms   … 目標①③（5つの形 × ステージ1〜3）：cur（今）、f400（式だけ変える）、types（式＋型＋属性で下がる）
// node seven.js attr    … 属性ごとのステータスの釣り合い（敵の属性なし、得意な属性のバフなし、玉の外のぷにを全部同じ属性に）
// 結果は raw/ に書き出す（大きいのでコミットしない）。まとめは node analyze2.js で results/seven_sum.json に書く
'use strict';
const path = require('path');
const fs = require('fs');
const V6 = path.join(__dirname, '..');
const { openBench } = require(path.join(V6, 'bench'));
const { REC } = require(path.join(V6, 'values'));

const N = +(process.env.N || 100); // forms の1つの条件あたりの対戦の数（typeall は NT、attr は NA。どちらも40）
const STAGES = ['s1', 's2', 's3'];
const COMPS = ['a', 'b', 'c', 'd', 'e'];
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const FORM = { ref: 400, lo: 0.3, hi: 3.5 };
// 型（ステータスに掛ける数）
const TYPES = JSON.parse(process.env.TYPES || 'null') || {
  balance: {},                                   // バランス型
  attack: { atk: 1.2, def: 0.75 },               // こうげき型
  guard: { hp: 1.15, def: 1.2, atk: 0.85 },      // まもり型
  speed: { speed: 1.15, atk: 0.9, hp: 0.95 },    // すばやさ型
  heavy: { mass: 1.4, hp: 1.2, speed: 0.9 },     // どっしり型
  bouncy: { rest: 1.3, mass: 0.8 },              // ぽよん型
};
// ぷに1〜7 の型
const ASSIGN = JSON.parse(process.env.ASSIGN || 'null') || { 1: 'guard', 2: 'balance', 3: 'heavy', 4: 'speed', 5: 'attack', 6: 'bouncy', 7: 'speed' };
const DOWN = JSON.parse(process.env.DOWN || 'null') || { of: { ob: ['def', 0.85], mm: ['mass', 0.9], tn: ['rest', 0.9] } };

function replaceOnce(s, from, to) {
  const i = s.indexOf(from);
  if (i < 0 || s.indexOf(from, i + 1) >= 0) throw new Error('not found or many: ' + from.slice(0, 70));
  return s.slice(0, i) + to + s.slice(i + from.length);
}
function between(s, start, end) {
  const i = s.indexOf(start);
  const j = s.indexOf(end, i);
  if (i < 0 || j < 0) throw new Error('not found: ' + start.slice(0, 40));
  return [i, j + end.length];
}
function patch(html) {
  let s = html;
  const ST = '(settings.__st || {})';
  // ユニットのステータス（ぷにごとの型 p.st を使う）
  const [a, b] = between(s, '  function refreshUnit(u) {', '    u.speed = clamp(1.32 - 0.1 * u.mass, 0.85, 1.3);\n  }');
  s = s.slice(0, a) + `  function refreshUnit(u) {
    const g = (p, k) => (p.st && p.st[k] !== undefined ? p.st[k] : 1);
    const avg = (k) => (u.punis.length ? u.punis.reduce((x, p) => x + g(p, k), 0) / u.punis.length : 1);
    u.el = null;
    u.def = DEF_BASE;
    if (u.cap) {
      const m = MATERIALS[u.cap.material];
      u.r = u.cap.r;
      u.mass = m.mass + u.punis.reduce((x, p) => x + PUNI_SIZES[p.size].mass * g(p, 'mass'), 0);
      u.rest = m.rest;
      u.atk = u.punis.length ? Math.round(u.punis.reduce((x, p) => x + PUNI_SIZES[p.size].atk * g(p, 'atk'), 0) * m.atkMul) : 3;
      if (u.punis.length) u.def = DEF_BASE * avg('def');
      u.speed = clamp(1.32 - 0.1 * u.mass, 0.85, 1.3) * avg('speed');
    } else if (u.merged) {
      u.r = Math.round(Math.sqrt(u.punis.reduce((x, p) => x + PUNI_SIZES[p.size].r ** 2, 0)));
      u.mass = u.punis.reduce((x, p) => x + PUNI_SIZES[p.size].mass * g(p, 'mass'), 0);
      u.rest = REST_MERGED;
      u.atk = Math.round(u.punis.reduce((x, p) => x + PUNI_SIZES[p.size].atk * g(p, 'atk'), 0) * 1.3);
      u.def = DEF_BASE * avg('def');
      u.speed = clamp(1.32 - 0.1 * u.mass, 0.85, 1.3) * avg('speed');
    } else {
      const p = u.punis[0], st = puniStats(p, p.el, p.bare);
      u.el = own(EL, p.el) ? p.el : null;
      u.r = PUNI_SIZES[p.size].r;
      u.mass = st.mass; u.rest = st.rest; u.atk = st.atk; u.def = st.def;
      u.speed = clamp(1.32 - 0.1 * PUNI_SIZES[p.size].mass, 0.85, 1.3) * st.speed;
    }
  }` + s.slice(b);
  const [c, d] = between(s, '  function puniStats(d, el, bare) {', '    };\n  }');
  s = s.slice(0, c) + `  function puniStats(d, el, bare) {
    const q = PUNI_SIZES[d.size], fav = !!el && el === d.fav, g = (k) => (d.st && d.st[k] !== undefined ? d.st[k] : 1);
    const X = ${ST}, dn = X.down || null;
    const D = (k) => (dn && dn.of[el] && dn.of[el][0] === k ? dn.of[el][1] : 1);
    return {
      hp: Math.round(PUNI_HP * g('hp') * (bare ? BARE_HP : 1) * (bare && fav ? FAV_MUL : 1)),
      atk: Math.round(q.atk * g('atk') * (el === 'ob' ? UP_MUL : 1) * D('atk') * (fav ? FAV_MUL : 1)),
      def: DEF_BASE * g('def') * D('def') * (fav ? FAV_MUL : 1),
      mass: q.mass * g('mass') * (el === 'tn' ? UP_MUL : 1) * D('mass'),
      rest: Math.min(0.98, REST_BARE * g('rest') * (el === 'mm' ? UP_MUL : 1) * D('rest')),
      speed: g('speed') * D('speed'),
    };
  }` + s.slice(d);
  // ダメージの式
  s = replaceOnce(s, '        const dmg = Math.round(u.atk * clamp(c.impact / 300, 0.4, 2.5) * m * powerMul());',
    '        const F = ' + ST + '.form || null;\n'
    + '        const dmg = Math.round(u.atk * (F ? clamp(c.impact / F.ref, F.lo, F.hi) : clamp(c.impact / 300, 0.4, 2.5)) * m * powerMul());');
  return s;
}

function defsFor(assign) {
  // PUNI_DEFS は配列（ぷに1〜7 の順）。st を足す
  return [1, 2, 3, 4, 5, 6, 7].map((no) => ({ st: assign ? { ...TYPES[assign[no]] } : {} }));
}
function spec(key, o) {
  const params = structuredClone(REC);
  params.objs.PUNI_DEFS = defsFor(o.assign);
  if (o.consts) Object.assign(params.consts, o.consts);
  if (o.objs) for (const [k, v] of Object.entries(o.objs)) params.objs[k] = v;   // 表の中身を足す（big.js で使う）
  const out = [];
  for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(o.n || N)) {
    const sp = { aim: 'human', noDefeat: true, use: { smart: true }, stage, comp, seed, params, settings: { __st: { form: o.form || null, down: o.down || null } }, _k: key, _stage: stage, _comp: comp };
    if (o.attrs) sp.attrs = o.attrs;
    if (o.neutral) sp.slotMods = { el: null };
    out.push(sp);
  }
  return out;
}

async function main() {
  const mode = process.argv[2] || 'forms';
  const bench = await openBench({ workers: 4, patch });
  const t0 = Date.now();
  let specs = [];
  if (mode === 'forms') {
    const V = (process.env.VARIANTS || 'cur,f400,types').split(',');
    if (V.includes('cur')) specs.push(...spec('cur', {}));
    if (V.includes('f400')) specs.push(...spec('f400', { form: FORM }));
    if (V.includes('types')) specs.push(...spec('types', { form: FORM, assign: ASSIGN, down: DOWN }));
    if (process.env.NODOWN) specs.push(...spec('types-nodown', { form: FORM, assign: ASSIGN }));
  } else if (mode === 'typeall') {
    for (const t of Object.keys(TYPES)) {
      const all = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((no) => [no, t]));
      specs.push(...spec('type|' + t, { form: FORM, assign: all, n: +(process.env.NT || 40) }));
    }
  } else if (mode === 'attr') {
    const all = (el) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((no) => [no, el]));
    for (const el of ['ob', 'mm', 'tn']) {
      specs.push(...spec('up|' + el, { form: FORM, attrs: all(el), neutral: true, consts: { FAV_MUL: 1 }, n: +(process.env.NA || 40) }));
      specs.push(...spec('updown|' + el, { form: FORM, attrs: all(el), neutral: true, consts: { FAV_MUL: 1 }, down: DOWN, n: +(process.env.NA || 40) }));
    }
    // none：属性を付けない形のつもりだったが、付けないと得意な属性になるので、属性なしにはならない。まとめ（analyze2.js）には使わない
    specs.push(...spec('none', { form: FORM, attrs: all(null), neutral: true, consts: { FAV_MUL: 1 }, n: +(process.env.NA || 40) }));
  }
  const rows = await bench.run(specs, (dn, n) => { if (dn % 1000 === 0 || dn === n) process.stderr.write(dn + '/' + n + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + 's\n'); });
  await bench.close();
  fs.mkdirSync(path.join(__dirname, 'raw'), { recursive: true });
  const file = path.join(__dirname, 'raw', (process.env.OUT || 'seven_' + mode) + '.json');
  fs.writeFileSync(file, JSON.stringify(specs.map((s, i) => ({ k: s._k, stage: s._stage, comp: s._comp, seed: s.seed, ...rows[i], diag: undefined }))));
  console.log('wrote', file, specs.length, 'battles', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { patch, spec, TYPES, ASSIGN, DOWN, FORM, STAGES, COMPS };
