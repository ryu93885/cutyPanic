// V-9 第3版（データで動く試し遊びのページ。prototypes/play/）で、V-6 の4つの目標（D-75）を測り直す（2026-12-05）
// 測り方は run.js と report.js と同じ。比べるのは2つ：
//   C   … 第3版のまま（飛び出したぷにが3秒で元の玉に戻る、ぷにパレードの後の段2回。U-42 の C。D-84）
//   noC … C を入れないとき（戻らない、後の段5回。桁を大きくした U-41 のおすすめと同じ。puni_stats/big.js の bigE）
// node play3.js            … 全部（約1万8千戦）
// N=40 node play3.js       … 対戦の数を減らして早く回す（ためし用。目標①③④は N、②は N×1.5）
// 結果は results/play3_sum.json に書く
'use strict';
const fs = require('fs');
const path = require('path');
const { openBench, PLAY } = require('./bench');
const { summarize, mean } = require('./stats');

const N = +(process.env.N || 100);
const STAGES = ['s001', 's002', 's003'];
const COMPS = ['a', 'b', 'c', 'd', 'e'];
const VARIANTS = { C: {}, noC: { consts: { POP_RETURN: 0 }, objs: { COMBOS: [{ count: 5 }] } } };
const BASE = { aim: 'human', noDefeat: true, use: { smart: true } };
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
function deep(a, b) {
  const o = structuredClone(a);
  for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(o[k]) ? deep(o[k], v) : structuredClone(v);
  return o;
}
// もとの7つのスキル（ぷに1〜7）。目標②では、形 c のガラス玉のぷに1に、1つずつ持たせて測る（run.js の skills と同じ）
const ORIG = { 1: { id: 'heal', name: 'かいふく', kind: 'まもり', turn: 30 }, 2: { id: 'power', name: 'パワーアップ', kind: 'こうげき', turn: 25 }, 3: { id: 'stop', name: 'ストップ', kind: 'じゃま', turn: 28 },
  4: { id: 'wall', name: 'かべづくり', kind: 'じゃま', turn: 22 }, 5: { id: 'spike', name: 'トゲトゲ', kind: 'こうげき', turn: 20 }, 6: { id: 'shock', name: 'しょうげき', kind: 'こうげき', turn: 22 }, 7: { id: 'again', name: 'もういちど', kind: 'うごき', turn: 18 } };
const PLAN = (order, off, wait) => ({ order, off, wait, mode: 'ready', v: 2 });
const T = { id: 't', name: 'てっぺき用（ガラス玉に3,4,5）', caps: { G: [3, 4, 5] }, bare: [1, 2, 7] };
// 目標②で比べる7つ（かべづくりと、もういちどは、この測り方では効き目が出にくいので外す。report.js と同じ）
const SK = [['heal', 'ball-1', 'none-c'], ['power', 'ball-2', 'none-c'], ['stop', 'ball-3', 'none-c'], ['spike', 'ball-5', 'none-c'], ['shock', 'ball-6', 'none-c'], ['parade', 'parade', 'none-c'], ['teppeki', 'teppeki', 'none-t']];

function build() {
  const specs = [];
  for (const [v, params] of Object.entries(VARIANTS)) {
    // 目標①③：5つの形 × ステージ1〜3（中身の変化はふつう）
    for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N)) specs.push({ ...BASE, stage, comp, seed, params, _k: 'forms|' + v + '|' + stage + '|' + comp });
    // 目標②：中身の変化なし。スキルを使わない対戦と比べて、時間とダメージが何%減ったか
    const add = (key, comp, extra) => { for (const stage of STAGES) for (const seed of seeds(Math.round(N * 1.5))) specs.push(deep({ ...BASE, stage, comp, seed, params, settings: { freq: 'off' } }, { ...extra, _k: 'skills|' + v + '|' + stage + '|' + key })); };
    add('none-c', 'c', { skills: false });
    add('none-t', T, { skills: false });
    for (const x of [1, 2, 3, 5, 6]) add('ball-' + x, 'c', { params: deep(params, { objs: { SKILLS: { 1: ORIG[x] }, COMBOS: [{ count: 1e9 }] } }), use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [2, 3], false) } });
    add('parade', 'c', { use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [1, 2, 3], true) } });
    add('teppeki', T, { use: { only: 'G' }, plans: { 't:G': PLAN([3, 4, 5], [3, 4, 5], true) } });
    // 目標④：玉の外のぷにの属性を、全部おばか／まんまる／短足にしたときと、得意な属性のまま（fav）
    const all = (el) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, el]));
    for (const stage of STAGES) for (const comp of ['c', 'd']) for (const a of ['fav', 'ob', 'mm', 'tn']) for (const seed of seeds(N))
      specs.push({ ...BASE, stage, comp, seed, params, attrs: a === 'fav' ? undefined : all(a), _k: 'aff|' + v + '|' + stage + '|' + comp + '|' + a });
  }
  return specs;
}

function analyze(data) {
  const out = {};
  for (const v of Object.keys(VARIANTS)) {
    const o = {};
    // ①③
    let maxT = 0, maxL = 0;
    o.forms = {};
    for (const st of STAGES) {
      const rs = COMPS.map((c) => ({ c, ...data['forms|' + v + '|' + st + '|' + c] }));
      const mT = mean(rs.map((r) => r.tAll)), mL = mean(rs.map((r) => r.lossRawPct));
      for (const r of rs) { maxT = Math.max(maxT, Math.abs((100 * (r.tAll - mT)) / mT)); maxL = Math.max(maxL, Math.abs((100 * (r.lossRawPct - mL)) / mL)); }
      o.forms[st] = { mT, mL, comps: Object.fromEntries(rs.map((r) => [r.c, { t: r.tAll, l: r.lossRawPct, uses: r.uses, fr: r.firstReady, down: r.down, parade: (r.per || {})['ぷにパレード'] || 0 }])) };
    }
    const s1 = COMPS.map((c) => data['forms|' + v + '|s001|' + c]);
    o.goal1 = { maxT, maxL };
    o.goal3 = { t: mean(s1.map((r) => r.tAll)), firstReady: mean(s1.map((r) => r.firstReady)), uses: mean(s1.map((r) => r.uses)) };
    // ②
    const sc = {};
    for (const [id, key, base] of SK) {
      const per = STAGES.map((st) => {
        const b = data['skills|' + v + '|' + st + '|' + base], x = data['skills|' + v + '|' + st + '|' + key];
        return (100 * (b.tAll - x.tAll)) / b.tAll + (100 * (b.lossRaw - x.lossRaw)) / b.lossRaw;
      });
      sc[id] = mean(per);
    }
    const avg = mean(Object.values(sc));
    o.goal2 = { score: sc, avg, dev: Object.fromEntries(Object.entries(sc).map(([k, e]) => [k, (100 * (e - avg)) / avg])), maxDev: Math.max(...Object.values(sc).map((e) => Math.abs((100 * (e - avg)) / avg))) };
    // ④
    const aff = {};
    for (const st of STAGES) for (const comp of ['c', 'd']) {
      const t = Object.fromEntries(['fav', 'ob', 'mm', 'tn'].map((a) => [a, data['aff|' + v + '|' + st + '|' + comp + '|' + a].tAll]));
      const ts = ['ob', 'mm', 'tn'].map((a) => t[a]);
      aff[st + comp] = { t, gap: (100 * (Math.max(...ts) - Math.min(...ts))) / Math.max(...ts) };
    }
    o.goal4 = { aff, s1min: Math.min(aff.s001c.gap, aff.s001d.gap) };
    out[v] = o;
  }
  return out;
}

async function main() {
  const specs = build();
  const t0 = Date.now();
  console.log('V-9 第3版で目標①〜④を測る：' + specs.length + '戦');
  const bench = await openBench({ src: PLAY });
  const rows = await bench.run(specs, (d, n) => { if (d % 2000 === 0 || d === n) process.stderr.write(d + '/' + n + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + '秒\n'); });
  await bench.close();
  const g = new Map();
  specs.forEach((s, i) => { if (!g.has(s._k)) g.set(s._k, []); g.get(s._k).push(rows[i]); });
  const data = Object.fromEntries([...g].map(([k, v]) => [k, summarize(v)]));
  const out = analyze(data);
  const f = (x) => x.toFixed(1);
  for (const [v, o] of Object.entries(out)) {
    console.log('\n== ' + v);
    console.log('① 形による差：時間 ' + f(o.goal1.maxT) + '%、ダメージ ' + f(o.goal1.maxL) + '%（20%以内）');
    console.log('② スキルの効き目のずれ：最大 ' + f(o.goal2.maxDev) + '%（30%以内）　' + Object.entries(o.goal2.score).map(([k, e]) => k + ' ' + f(e) + '（' + (o.goal2.dev[k] >= 0 ? '+' : '') + f(o.goal2.dev[k]) + '%）').join('、'));
    console.log('③ ステージ1：' + f(o.goal3.t) + '秒（60〜90）、最初のスキル ' + f(o.goal3.firstReady) + '秒（20以内）、スキル ' + o.goal3.uses.toFixed(2) + '回（3〜6）');
    console.log('④ 相性：ステージ1で有利な属性のほうが ' + f(o.goal4.s1min) + '%早い（20%以上）　' + Object.entries(o.goal4.aff).map(([k, a]) => k + ' ' + f(a.gap) + '%').join('、'));
    for (const st of STAGES) console.log('  ' + st + ' 平均 ' + f(o.forms[st].mT) + '秒 ' + f(o.forms[st].mL) + '%　' + COMPS.map((c) => c + ' ' + f(o.forms[st].comps[c].t) + 's/' + f(o.forms[st].comps[c].l) + '%/パレード' + o.forms[st].comps[c].parade.toFixed(2)).join('　'));
  }
  fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'results', 'play3_sum.json'), JSON.stringify({ date: new Date().toISOString(), battles: specs.length, n: N, variants: VARIANTS, out }, null, 1));
  console.log('\n' + specs.length + '戦、' + ((Date.now() - t0) / 1000).toFixed(0) + '秒。results/play3_sum.json に書いた');
}
main().catch((e) => { console.error(e); process.exit(1); });
