// V-9 第4版（prototypes/play/）で、元の玉に戻るまでの長さを選び、4つの目標（D-75、D-88）を測り直す（2026-12-05。D-85、U-42）
// 第3版の回答：「戻ったほうがいいが、もう少しクールタイムがあったほうが良さそう。素材によって変更を検討」
//              「自動で元の玉に戻るのは要検討、待てば戻り、さらに待つことに対してペナルティがないため」「戦闘の長さはちょうどいい」
// 操作の間隔は、自動の操作（1.2秒ごと。V-6 と同じ）と、人に近いゆっくりな操作（2秒ごと）の2つで測る。
// 秒で数える決まりは、操作がゆっくりなほど、1回の操作あたりで早く戻る。衝突カウントで数える決まりは、操作の速さによらない。
//   node play4.js choose   … 戻るまでの長さを比べる（第3版の3秒と、衝突カウントの回数をいくつか。ステージ1。約3千戦）
//   node play4.js hp       … 選んだ回数で、敵の HP の倍率を比べる（ステージ1〜3。約4千5百戦）
//   node play4.js goals    … 第4版のデータのままと、第3版の形とで、4つの目標を測る（約2万戦）
//   node play4.js teppeki  … てっぺき（鉄の玉のコンボスキル）の数値を比べる（目標②が30.3%と、わずかに超えたため。U-18 の残り。約1万戦）
//   node play4.js tepuse   … 鉄の玉（てっぺきの2体が入る。チームの形 a、b）で「コンボスキルを待つ」を選んだとき、てっぺきが使われる回数（約1千2百戦）
//   node play4.js wall     … かべづくりの壁と味方の3つの形（設定の「かべづくりの壁と、味方」。D-95）と、壁ができないときを比べる（6千戦）
//   node play4.js wallcap  … かべづくりの壁の長さの上限（D-97）を比べる（操作の間隔1.5秒、3千戦）。1回で作った壁の長さも数える
//   node play4.js enemyatk … 敵のスキル（攻撃の仕方。D-100）の設定ごとに比べる（データのまま・みんな振動・ビーム・落下・3つを順番に。9百戦）。
//                           自動の操作は、敵の攻撃をよけようとはしない（よけた分は、ユニットがたまたま範囲の外にいたもの）
//   node play4.js human7   … 第7版を人が遊んだ記録（試し：トゲの床、チームの形 c。2026-12-07）と、自動の操作（人に近い操作、
//                           それを人の今回の速さにしたもの、V-6 と同じ操作）を比べる。ギミックのないステージ1も測る（各40戦で240戦）。
//                           敵を倒した時刻と、敵・ユニットがトゲの床の上にいた時間も数える（調べもの用の書きかえ patchHuman7）
//   node play4.js flick8   … はじく速さ（rules/battle.json の flick.speed。第8版。D-120）を比べる。①全部のステージで 1250（第7版）・1375・1440・1500（各20戦）、
//                           ②ステージ1で、1250〜1500 と、1375・1500 のときに敵の HP を 1.1・1.15・1.2倍にして長さを戻す形（各40戦）。人に近い操作と V-6 と同じ操作の両方（約8千8百戦）
// goals の now は、今のデータ（第5版：てっぺき6回、かべは味方も跳ね返す）。teppeki は、第4版のデータ（てっぺき5回）で測ったときのもの（D-93 を決めるため）
//   N=20 node play4.js …   … 対戦の数を減らして早く回す（ためし用）
// 結果は results/play4_<名前>.json に書く
'use strict';
const fs = require('fs');
const path = require('path');
const { openBench, contentSkills, PLAY, PEOPLE } = require('./bench');
const { summarize, mean } = require('./stats');

const STAGES = ['s001', 's002', 's003'];
const COMPS = ['a', 'b', 'c', 'd', 'e'];
const PACES = [1.2, 2];
const BASE = { aim: 'human', noDefeat: true, use: { smart: true }, maxT: 400 };
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
function deep(a, b) {
  const o = structuredClone(a);
  for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(o[k]) ? deep(o[k], v) : structuredClone(v);
  return o;
}
const f1 = (x) => x.toFixed(1);
// 敵の HP（第3版の値を10倍したもの。第4版のデータは、これの約0.92倍）
const HP3 = { normal: 7200000, minion: 4500000, boss: 19500000 };
const hpMul = (k) => ({ ENEMY_TYPES: Object.fromEntries(Object.entries(HP3).map(([b, v]) => [b, { hp: Math.round(v * k) }])) });
// 衝突カウントの形：ガラス g・鉄 i・ゴム r 回で戻る。割れたガラス玉は rs 回で戻る。k：敵の HP の倍率（第3版を1とする）
const cnt = (g, i, r, rs, k) => ({ settings: { popReturn: 'count', restore: 'count' }, params: { objs: deep({ MATERIALS: { glass: { ret: g, restore: rs }, iron: { ret: i }, rubber: { ret: r } } }, hpMul(k)) } });
const T3 = { settings: { popReturn: 'time', restore: 6 }, params: { objs: hpMul(1) } };   // 第3版の形（3秒で戻る、割れた玉は6秒、敵の HP は第3版のまま）

// 飛び出してから元の玉に戻るまでの、秒・操作の回数・衝突カウントを記録する（調べもの用の書きかえ。choose だけで使う）
function patchOut(h) {
  const a = '    state.units.push(b);\n    state.events.pop += 1;';
  const c = '    if (home) { state.events.home += 1;';
  if (!h.includes(a) || !h.includes(c)) throw new Error('書きかえる場所が見つからない');
  h = h.replace(a, '    b.popT = state.t; b.popOps = state.ops; b.popC = state.count;\n' + a);
  return h.replace(c, c + ' (state.diag = state.diag || []).push({ dt: state.t - bare.popT, dops: state.ops - bare.popOps, dc: state.count - bare.popC });');
}

async function runAll(specs, patch) {
  const t0 = Date.now();
  const bench = await openBench({ src: PLAY, patch });
  const rows = await bench.run(specs, (d, n) => { if (d % 2000 === 0 || d === n) process.stderr.write(d + '/' + n + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + '秒\n'); });
  await bench.close();
  console.log(specs.length + '戦、' + ((Date.now() - t0) / 1000).toFixed(0) + '秒');
  const g = new Map();
  specs.forEach((s, i) => { if (!g.has(s._k)) g.set(s._k, []); g.get(s._k).push(rows[i]); });
  return g;
}
// 形ごとの平均と、形による差（平均から、いちばん離れた形が何%離れているか）
function forms(g, key, stages) {
  const o = { stages: {} };
  let maxT = 0, maxL = 0;
  for (const st of stages) {
    const per = COMPS.map((c) => { const rs = g.get(key + '|' + st + '|' + c); return { c, rs, s: summarize(rs) }; });
    const mT = mean(per.map((p) => p.s.tAll)), mL = mean(per.map((p) => p.s.lossRawPct));
    for (const p of per) { maxT = Math.max(maxT, Math.abs((100 * (p.s.tAll - mT)) / mT)); maxL = Math.max(maxL, Math.abs((100 * (p.s.lossRawPct - mL)) / mL)); }
    o.stages[st] = { mT, mL, comps: Object.fromEntries(per.map((p) => [p.c, { t: p.s.tAll, l: p.s.lossRawPct, uses: p.s.uses, fr: p.s.firstReady, cps: p.s.cps, parade: p.s.per['ぷにパレード'] || 0,
      pop: mean(p.rs.map((r) => r.events.pop)), home: mean(p.rs.map((r) => r.events.home)), brk: mean(p.rs.map((r) => r.events.brk)) }])) };
  }
  o.maxT = maxT; o.maxL = maxL;
  return o;
}
const save = (name, obj) => {
  fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'results', 'play4_' + name + '.json'), JSON.stringify({ date: new Date().toISOString(), ...obj }, null, 1));
  console.log('results/play4_' + name + '.json に書いた');
};

// ---- choose：戻るまでの長さを比べる ----
async function choose() {
  const N = +(process.env.N || 40);
  const V = { T3, U3: cnt(3, 3, 3, 6, 1), G4I6R3: cnt(4, 6, 3, 8, 1), G5I7R4: cnt(5, 7, 4, 8, 1), G6I8R4: cnt(6, 8, 4, 12, 1), U8: cnt(8, 8, 8, 12, 1) };
  const specs = [];
  for (const every of PACES) for (const [v, x] of Object.entries(V)) for (const comp of COMPS) for (const seed of seeds(N))
    specs.push(deep({ ...BASE, stage: 's001', comp, seed, every, params: x.params, settings: x.settings }, { _k: v + '@' + every + '|s001|' + comp }));
  console.log('元の玉に戻るまでの長さを比べる（ステージ1。' + Object.keys(V).length + '通り × 操作の間隔 ' + PACES.join('秒・') + '秒）');
  const g = await runAll(specs, patchOut);
  const out = {};
  for (const every of PACES) {
    console.log('\n操作の間隔 ' + every + '秒');
    for (const v of Object.keys(V)) {
      const key = v + '@' + every, o = forms(g, key, ['s001']);
      const rs = COMPS.flatMap((c) => g.get(key + '|s001|' + c)), d = rs.flatMap((r) => r.diag || []);
      o.out = { sec: mean(d.map((x) => x.dt)), ops: mean(d.map((x) => x.dops)), count: mean(d.map((x) => x.dc)), n: d.length / rs.length };
      out[key] = o;
      const s = o.stages.s001;
      console.log(v.padEnd(7) + ' ステージ1 ' + f1(s.mT) + '秒（形による差 ' + f1(o.maxT) + '%：' + COMPS.map((c) => f1(s.comps[c].t)).join('/') + '）　戻るまで ' + f1(o.out.sec) + '秒・' + f1(o.out.ops) + '操作'
        + '（戻った ' + f1(o.out.n) + '回）　割れた ' + f1(mean(COMPS.map((c) => s.comps[c].brk))) + '回　パレード ' + mean(COMPS.map((c) => s.comps[c].parade)).toFixed(2) + '回');
    }
  }
  save('choose', { n: N, variants: V, out });
}

// ---- hp：敵の HP の倍率を比べる ----
async function hp() {
  const N = +(process.env.N || 30);
  const V = { T3, 'k1.00': cnt(4, 6, 3, 8, 1), 'k0.95': cnt(4, 6, 3, 8, 0.95), 'k0.92': cnt(4, 6, 3, 8, 0.92), 'k0.90': cnt(4, 6, 3, 8, 0.9) };
  const specs = [];
  for (const every of PACES) for (const [v, x] of Object.entries(V)) for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N))
    specs.push(deep({ ...BASE, stage, comp, seed, every, params: x.params, settings: x.settings }, { _k: v + '@' + every + '|' + stage + '|' + comp }));
  console.log('敵の HP の倍率を比べる（ガラス4・鉄6・ゴム3、割れたら8。ステージ1〜3）');
  const g = await runAll(specs);
  const out = {};
  for (const every of PACES) {
    console.log('\n操作の間隔 ' + every + '秒');
    for (const v of Object.keys(V)) {
      const o = forms(g, v + '@' + every, STAGES);
      out[v + '@' + every] = o;
      console.log(v.padEnd(6) + STAGES.map((st) => '  ' + st + ' ' + f1(o.stages[st].mT) + '秒/' + o.stages[st].mL.toFixed(0) + '%').join('') + '  形による差 ' + f1(o.maxT) + '%・' + f1(o.maxL) + '%');
    }
  }
  save('hp', { n: N, variants: V, out });
}

// ---- goals：4つの目標（測り方は play3.js と同じ） ----
const ORIG = contentSkills();   // ぷにの番号ごとの、データのスキル（ぷに1のスキルを入れ替えて、ほかのスキルの効き目を測る）
const PLAN = (order, off, wait) => ({ order, off, wait, mode: 'ready', v: 2 });
const TT = { id: 't', name: 'てっぺき用（ガラス玉に3,4,5）', caps: { G: [3, 4, 5] }, bare: [1, 2, 7] };   // ぷにの番号（play3.js と同じ）
const SK = [['heal', 'ball-1', 'none-c'], ['power', 'ball-2', 'none-c'], ['stop', 'ball-3', 'none-c'], ['spike', 'ball-5', 'none-c'], ['shock', 'ball-6', 'none-c'], ['parade', 'parade', 'none-c'], ['teppeki', 'teppeki', 'none-t']];
async function goals() {
  const N = +(process.env.N || 100);
  const V = { now: { settings: {}, params: {} }, T3, 'now@2': { settings: {}, params: {}, every: 2 }, 'T3@2': { ...T3, every: 2 } };
  const specs = [];
  for (const [v, x] of Object.entries(V)) {
    const base = { ...BASE, params: x.params, settings: x.settings, every: x.every || 1.2 };
    for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N)) specs.push(deep({ ...base, stage, comp, seed }, { _k: 'forms|' + v + '|' + stage + '|' + comp }));
    if (x.every) continue;   // ②④は、自動の操作（1.2秒）だけで測る
    const add = (key, comp, extra) => { for (const stage of STAGES) for (const seed of seeds(Math.round(N * 1.5))) specs.push(deep({ ...base, stage, comp, seed, settings: deep(x.settings, { freq: 'off' }) }, { ...extra, _k: 'skills|' + v + '|' + stage + '|' + key })); };
    add('none-c', 'c', { skills: false });
    add('none-t', TT, { skills: false });
    for (const n of [1, 2, 3, 5, 6]) add('ball-' + n, 'c', { params: deep(x.params, { objs: { SKILLS: { 1: ORIG[n] }, COMBOS: [{ count: 1e9 }] } }), use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [2, 3], false) } });
    add('parade', 'c', { use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [1, 2, 3], true) } });
    add('teppeki', TT, { use: { only: 'G' }, plans: { 't:G': PLAN([3, 4, 5], [3, 4, 5], true) } });
    const all = (el) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, el]));
    for (const stage of STAGES) for (const comp of ['c', 'd']) for (const a of ['fav', 'ob', 'mm', 'tn']) for (const seed of seeds(N))
      specs.push(deep({ ...base, stage, comp, seed, attrs: a === 'fav' ? undefined : all(a) }, { _k: 'aff|' + v + '|' + stage + '|' + comp + '|' + a }));
  }
  console.log('今のデータ（now）と、第3版の形（T3）で、4つの目標を測る');
  const g = await runAll(specs);
  const data = Object.fromEntries([...g].map(([k, rs]) => [k, summarize(rs)]));
  const out = {};
  for (const [v, x] of Object.entries(V)) {
    const o = forms(g, 'forms|' + v, STAGES);
    const s1 = COMPS.map((c) => data['forms|' + v + '|s001|' + c]);
    o.goal1 = { maxT: o.maxT, maxL: o.maxL };
    o.goal3 = { t: mean(s1.map((r) => r.tAll)), firstReady: mean(s1.map((r) => r.firstReady)), uses: mean(s1.map((r) => r.uses)) };
    if (!x.every) {
      const sc = {};
      for (const [id, key, base] of SK) sc[id] = mean(STAGES.map((st) => { const b = data['skills|' + v + '|' + st + '|' + base], y = data['skills|' + v + '|' + st + '|' + key]; return (100 * (b.tAll - y.tAll)) / b.tAll + (100 * (b.lossRaw - y.lossRaw)) / b.lossRaw; }));
      const avg = mean(Object.values(sc));
      o.goal2 = { score: sc, avg, maxDev: Math.max(...Object.values(sc).map((e) => Math.abs((100 * (e - avg)) / avg))) };
      const aff = {};
      for (const st of STAGES) for (const comp of ['c', 'd']) {
        const t = Object.fromEntries(['fav', 'ob', 'mm', 'tn'].map((a) => [a, data['aff|' + v + '|' + st + '|' + comp + '|' + a].tAll]));
        const ts = ['ob', 'mm', 'tn'].map((a) => t[a]);
        aff[st + comp] = { t, gap: (100 * (Math.max(...ts) - Math.min(...ts))) / Math.max(...ts) };
      }
      o.goal4 = { aff, s1min: Math.min(aff.s001c.gap, aff.s001d.gap) };
    }
    out[v] = o;
    console.log('\n== ' + v + '（操作の間隔 ' + (x.every || 1.2) + '秒）');
    console.log('① 形による差：時間 ' + f1(o.goal1.maxT) + '%、ダメージ ' + f1(o.goal1.maxL) + '%（20%以内）');
    if (o.goal2) console.log('② スキルの効き目のずれ：最大 ' + f1(o.goal2.maxDev) + '%（30%以内）　' + Object.entries(o.goal2.score).map(([k, e]) => k + ' ' + f1(e)).join('、'));
    console.log('③ ステージ1：' + f1(o.goal3.t) + '秒（45〜60。D-88）、最初のスキル ' + f1(o.goal3.firstReady) + '秒（20以内）、スキル ' + o.goal3.uses.toFixed(2) + '回（3〜6）');
    if (o.goal4) console.log('④ 相性：ステージ1で有利な属性のほうが ' + f1(o.goal4.s1min) + '%早い（20%以上）　' + Object.entries(o.goal4.aff).map(([k, a]) => k + ' ' + f1(a.gap) + '%').join('、'));
    for (const st of STAGES) console.log('  ' + st + ' 平均 ' + f1(o.stages[st].mT) + '秒 ' + f1(o.stages[st].mL) + '%　' + COMPS.map((c) => c + ' ' + f1(o.stages[st].comps[c].t) + 's/' + f1(o.stages[st].comps[c].l) + '%').join('　')
      + '　飛び出し ' + f1(mean(COMPS.map((c) => o.stages[st].comps[c].pop))) + '・戻った ' + f1(mean(COMPS.map((c) => o.stages[st].comps[c].home))) + '・割れた ' + f1(mean(COMPS.map((c) => o.stages[st].comps[c].brk))) + '・パレード ' + mean(COMPS.map((c) => o.stages[st].comps[c].parade)).toFixed(2));
  }
  save('goals', { n: N, variants: V, out });
}

// ---- teppeki：てっぺきの数値を比べる（目標②。ほかの6つのスキルの効き目は、goals の結果を使う） ----
async function teppeki() {
  const N = +(process.env.N || 100);
  const gl = JSON.parse(fs.readFileSync(path.join(__dirname, 'results', 'play4_goals.json'), 'utf8')).out, goal = (gl.now || gl.v4).goal2.score;
  const V = { now: {}, hits6: { consts: { SHIELD_HITS: 6 } }, hits7: { consts: { SHIELD_HITS: 7 } }, mul20: { consts: { SHIELD_MUL: 0.2 } }, combo1: { objs: { COMBOS: [{}, { count: 1 }] } } };
  const NAMES = { now: '今（次の5回を4分の1、後の段2回）', hits6: '守る回数 5 → 6回', hits7: '守る回数 5 → 7回', mul20: '受けるダメージ 4分の1 → 5分の1', combo1: '後の段 2 → 1回' };
  const specs = [];
  for (const [v, prm] of Object.entries(V)) {
    const base = { ...BASE, params: prm, settings: {}, every: 1.2 };
    for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N)) specs.push(deep({ ...base, stage, comp, seed }, { _k: 'forms|' + v + '|' + stage + '|' + comp }));
    for (const stage of STAGES) for (const seed of seeds(Math.round(N * 1.5)))
      specs.push(deep({ ...base, stage, comp: TT, seed, settings: { freq: 'off' } }, { use: { only: 'G' }, plans: { 't:G': PLAN([3, 4, 5], [3, 4, 5], true) }, _k: 'tep|' + v + '|' + stage }));
  }
  for (const stage of STAGES) for (const seed of seeds(Math.round(N * 1.5)))
    specs.push(deep({ ...BASE, params: {}, settings: { freq: 'off' }, every: 1.2, stage, comp: TT, seed }, { skills: false, _k: 'none|' + stage }));
  console.log('てっぺきの数値を比べる（目標②は、ほかの6つのスキルの効き目を goals の結果から使う）');
  const g = await runAll(specs);
  const data = Object.fromEntries([...g].map(([k, rs]) => [k, summarize(rs)]));
  const out = {};
  for (const v of Object.keys(V)) {
    const o = forms(g, 'forms|' + v, STAGES);
    const s1 = COMPS.map((c) => data['forms|' + v + '|s001|' + c]);
    const tep = mean(STAGES.map((st) => { const b = data['none|' + st], y = data['tep|' + v + '|' + st]; return (100 * (b.tAll - y.tAll)) / b.tAll + (100 * (b.lossRaw - y.lossRaw)) / b.lossRaw; }));
    const sc = { ...goal, teppeki: tep }, avg = mean(Object.values(sc));
    o.goal2 = { teppeki: tep, avg, maxDev: Math.max(...Object.values(sc).map((e) => Math.abs((100 * (e - avg)) / avg))) };
    o.goal3 = { t: mean(s1.map((r) => r.tAll)), uses: mean(s1.map((r) => r.uses)) };
    o.teppekiUses = mean(STAGES.flatMap((st) => COMPS.map((c) => data['forms|' + v + '|' + st + '|' + c].per['てっぺき'] || 0)));
    out[v] = o;
    console.log(NAMES[v].padEnd(22) + '　てっぺきの効き目 ' + f1(tep) + '（平均 ' + f1(avg) + '）　② ' + f1(o.goal2.maxDev) + '%　① ' + f1(o.maxT) + '%・' + f1(o.maxL) + '%　ステージ1 ' + f1(o.goal3.t) + '秒　てっぺきを使った回数 ' + o.teppekiUses.toFixed(2));
  }
  save('teppeki', { n: N, variants: V, names: NAMES, out });
}

// ---- tepuse：鉄の玉で「コンボスキルを待つ」を選んだとき、てっぺきが使われる回数（初めの設定は待たない） ----
async function tepuse() {
  const N = +(process.env.N || 100);
  const W = { now: false, wait: true };
  const NAMES = { now: '待たない（初めの設定）', wait: 'コンボスキルを待つ' };
  const specs = [];
  for (const [v, wait] of Object.entries(W)) for (const comp of ['a', 'b']) for (const stage of STAGES) for (const seed of seeds(N))
    specs.push(deep({ ...BASE, params: {}, settings: {}, every: 1.2, stage, comp, seed }, { plans: wait ? { [comp + ':I']: PLAN([4, 5], [], true) } : {}, _k: v + '|' + comp + '|' + stage }));
  console.log('鉄の玉で「コンボスキルを待つ」を選んだとき（チームの形 a、b。ステージ1〜3）');
  const g = await runAll(specs);
  const data = Object.fromEntries([...g].map(([k, rs]) => [k, summarize(rs)]));
  const out = {};
  for (const v of Object.keys(W)) {
    const xs = ['a', 'b'].flatMap((c) => STAGES.map((st) => data[v + '|' + c + '|' + st]));
    const per = (name) => mean(xs.map((x) => x.per[name] || 0));
    const o = { teppeki: per('てっぺき'), wall: per('かべづくり'), spike: per('トゲトゲ'), t: mean(xs.map((x) => x.tAll)), loss: mean(xs.map((x) => x.lossRaw)) };
    out[v] = o;
    console.log(NAMES[v].padEnd(14) + '　1回の戦闘で　てっぺき ' + o.teppeki.toFixed(2) + '回　かべづくり ' + o.wall.toFixed(2) + '回　トゲトゲ ' + o.spike.toFixed(2) + '回　時間 ' + f1(o.t) + '秒　受けたダメージ ' + Math.round(o.loss).toLocaleString('en-US'));
  }
  save('tepuse', { n: N, names: NAMES, out });
}

// ---- wall：かべづくりの壁と味方の3つの形を比べる（設定の「かべづくりの壁と、味方」。D-95） ----
// all：味方も跳ね返す（作ったユニットも、離れたら当たる。第5版の初め）。others：作ったぷにのユニットは、自分の壁をいつでも通れる。off：敵だけ（第4版まで）
// かべづくりを持つぷに4は、どのチームの形にもいる（形 a、b は鉄の玉、c、d は玉の外、e はガラス玉）。自動の操作は、溜まったらすぐ使う
async function wall() {
  const N = +(process.env.N || 100);
  // none は、かべづくりを使っても壁ができないようにしたもの（壁を作る秒数を0にする）。かべづくりが、どれだけ役に立っているかを見るため
  const W = { none: { settings: {}, params: { consts: { WALL_TIME: 0 } } }, off: { settings: { wallAlly: 'off' } }, others: { settings: { wallAlly: 'others' } }, all: { settings: { wallAlly: 'all' } } };
  const NAMES = { none: '壁ができない（比べるため）', off: '敵だけ（第4版まで）', others: '作ったぷには通れる', all: '味方も跳ね返す（第5版。D-95）' };
  const specs = [];
  for (const [v, x] of Object.entries(W)) for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N))
    specs.push(deep({ ...BASE, params: x.params || {}, settings: x.settings, every: 1.2, stage, comp, seed }, { _k: 'forms|' + v + '|' + stage + '|' + comp }));
  console.log('かべづくりの壁と味方の3つの形と、壁ができないときを比べる（ステージ1〜3、チームの形 a〜e）');
  const g = await runAll(specs);
  const out = {};
  for (const v of Object.keys(W)) {
    const o = forms(g, 'forms|' + v, STAGES);
    const rows = STAGES.flatMap((st) => COMPS.flatMap((c) => g.get('forms|' + v + '|' + st + '|' + c)));
    const per = (f) => mean(rows.map(f));
    o.walls = per((r) => r.per['かべづくり'] || 0);
    o.enemyBlocks = per((r) => r.wallBlocks);
    o.allyHits = per((r) => r.allyWallHits);
    o.tAll = per((r) => r.t);
    o.lossPct = per((r) => (100 * r.lossRaw) / r.teamMax);
    o.byComp = Object.fromEntries(COMPS.map((c) => { const rs = STAGES.flatMap((st) => g.get('forms|' + v + '|' + st + '|' + c)); return [c, { t: mean(rs.map((r) => r.t)), allyHits: mean(rs.map((r) => r.allyWallHits)), walls: mean(rs.map((r) => r.per['かべづくり'] || 0)) }]; }));
    out[v] = o;
    console.log(NAMES[v].padEnd(18) + '　1回の戦闘で　かべづくり ' + o.walls.toFixed(2) + '回　壁で止めた敵 ' + o.enemyBlocks.toFixed(2) + '回　壁に当たった味方 ' + o.allyHits.toFixed(2) + '回'
      + '　時間 ' + f1(o.tAll) + '秒　受けたダメージ ' + f1(o.lossPct) + '%　① ' + f1(o.maxT) + '%・' + f1(o.maxL) + '%');
    console.log('  ' + COMPS.map((c) => c + ' ' + f1(o.byComp[c].t) + '秒・味方 ' + o.byComp[c].allyHits.toFixed(2) + '回').join('　'));
  }
  save('wall', { n: N, variants: W, names: NAMES, out });
}

// ---- wallcap：かべづくりの壁の長さの上限（D-97。設定の「かべづくりの壁の長さ」）を比べる ----
// 1回のかべづくりで作った長さ（上限がなければ、8秒で作れるだけ）と、戦闘の長さ、受けたダメージ、目標①
async function wallcap() {
  const N = +(process.env.N || 40), every = +(process.env.EVERY || 1.5);
  const W = ['none', 'long', 'data', 'short', 'time'];
  const NAMES = { none: '上限なし（第5版）', long: '長め（900）', data: 'ふつう（600。第6版）', short: '短め（400）', time: '上限なしで8秒→4秒' };
  const specs = [];
  for (const v of W) for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N))
    specs.push(deep({ ...BASE, params: {}, settings: { wallCap: v }, every, stage, comp, seed }, { _k: 'forms|' + v + '|' + stage + '|' + comp }));
  console.log('かべづくりの壁の長さの上限を比べる（ステージ1〜3、チームの形 a〜e、操作の間隔 ' + every + '秒）');
  const g = await runAll(specs);
  const out = {};
  const q = (a, p) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  for (const v of W) {
    const o = forms(g, 'forms|' + v, STAGES);
    const rows = STAGES.flatMap((st) => COMPS.flatMap((c) => g.get('forms|' + v + '|' + st + '|' + c)));
    const lens = rows.flatMap((r) => r.wallLens);
    o.uses = mean(rows.map((r) => r.per['かべづくり'] || 0));
    o.lenMean = mean(lens); o.len50 = q(lens, 0.5); o.len90 = q(lens, 0.9); o.lenMax = Math.max(0, ...lens);
    o.over600 = lens.length ? lens.filter((x) => x >= 599).length / lens.length : 0;
    o.tAll = mean(rows.map((r) => r.t)); o.lossPct = mean(rows.map((r) => (100 * r.lossRaw) / r.teamMax));
    o.enemyBlocks = mean(rows.map((r) => r.wallBlocks)); o.allyHits = mean(rows.map((r) => r.allyWallHits));
    out[v] = o;
    console.log(NAMES[v].padEnd(16) + '　1回のかべの長さ 平均 ' + Math.round(o.lenMean) + '（真ん中 ' + Math.round(o.len50) + '、上から1割 ' + Math.round(o.len90) + '、いちばん長い ' + Math.round(o.lenMax) + '。600以上 ' + f1(100 * o.over600) + '%）'
      + '　壁で止めた敵 ' + o.enemyBlocks.toFixed(2) + '回　味方 ' + o.allyHits.toFixed(2) + '回　時間 ' + f1(o.tAll) + '秒　ダメージ ' + f1(o.lossPct) + '%　① ' + f1(o.maxT) + '%・' + f1(o.maxL) + '%');
  }
  save('wallcap', { n: N, every, names: NAMES, out });
}

// ---- enemyatk：敵のスキル（D-100。設定の「敵のスキル」）を比べる ----
// 撃った回数（だれかに当たった攻撃＋よけた攻撃）、当たった割合、当たった攻撃1回で当たったユニットの数、戦闘の長さ、受けたダメージ、目標①
async function enemyatk() {
  const N = +(process.env.N || 12);
  const M = ['data', 'quake', 'beam', 'drop', 'mix'];
  const NAMES = { data: 'データのまま（ねらい撃ち）', quake: 'みんな振動', beam: 'みんなビーム', drop: 'みんな落下', mix: '3つを順番に' };
  const specs = [];
  for (const v of M) for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(N))
    specs.push(deep({ ...BASE, params: {}, settings: { enemyAtk: v }, stage, comp, seed }, { _k: 'forms|' + v + '|' + stage + '|' + comp }));
  console.log('敵のスキルの設定を比べる（ステージ1〜3、チームの形 a〜e、' + N + '戦ずつ。操作の間隔 1.2秒）');
  const g = await runAll(specs);
  const out = {};
  for (const v of M) {
    const o = forms(g, 'forms|' + v, STAGES);
    o.stages = {};
    for (const st of STAGES) {
      const rows = COMPS.flatMap((c) => g.get('forms|' + v + '|' + st + '|' + c));
      const fired = mean(rows.map((r) => r.attacks + r.dodged)), hit = mean(rows.map((r) => r.attacks));
      o.stages[st] = { t: mean(rows.map((r) => r.t)), lossPct: mean(rows.map((r) => (100 * r.lossRaw) / r.teamMax)), fired, hitRate: fired ? hit / fired : 0, perHit: hit ? mean(rows.map((r) => r.attackHits)) / hit : 0 };
    }
    out[v] = o;
    console.log(NAMES[v] + '　① ' + f1(o.maxT) + '%・' + f1(o.maxL) + '%');
    for (const st of STAGES) { const x = o.stages[st]; console.log('  ' + st + '　時間 ' + f1(x.t) + '秒　ダメージ ' + f1(x.lossPct) + '%　撃った ' + f1(x.fired) + '回　当たった ' + f1(100 * x.hitRate) + '%　1回で ' + x.perHit.toFixed(2) + '体'); }
  }
  save('enemyatk', { n: N, names: NAMES, out });
}

// ---- human7：第7版を人が遊んだ記録と、自動の操作を比べる（2026-12-07。U-19。../../docs/balance.md の 7-13） ----
// 人の記録は、試し遊びのページの「結果をコピー」の文から写した（1回）。アイテムは、敵を倒すとその場所に落ち、15秒で消えるので、
// 拾った時刻から、敵を倒した時刻の幅がわかる（回復のハートは1体目、ゲージの星は2体目を倒したときに落ちる。決着の3体目は落とさない）
const HUMAN7 = { stage: 'try_thorns', comp: 'c', t: 259.7, ops: 70, count: 291, moveTurns: 88, attacks: 16,
  teamMax: 8597600, taken: 9137896, thornDmg: 6319236, thornHits: 49, healed: 1289640, hpLeft: 749344,
  picks: { it_heal: 34.6, it_gauge: 215.4 }, itemLife: 15 };
// 敵を倒した時刻（敵ごと）と、トゲの床の上にいた秒数（敵ごと、ユニットの合計）と、アイテムが落ちてから拾うまでの秒数を state.diag に書く。
// 上にいるかは、トゲの床のダメージと同じ決め方
function patchHuman7(h) {
  const a = '    if (state.gimmicks.length) thornTouches(dt);   // トゲの床（第7版）\n';
  const b = '    it.taken = true;\n    state.picked += 1;\n';
  if (!h.includes(a) || !h.includes(b)) throw new Error('書きかえる場所が見つからない');
  h = h.replace(b, b + '    { const d = state.diag || (state.diag = { unitOn: 0, en: {} }); (d.pick || (d.pick = [])).push(it.t); }\n');
  return h.replace(a, a + '    if (state.phase === \'play\') { const d = state.diag || (state.diag = { unitOn: 0, en: {} });\n'
    + '      for (const e of state.enemies) { const x = d.en[e.no] || (d.en[e.no] = { base: e.base, on: 0, down: null }); x.down = e.downAt;\n'
    + '        if (e.alive && state.gimmicks.some((g) => g.thorns && shapeDist(g, e.x, e.y) <= e.r * THORN_REACH)) x.on += dt; }\n'
    + '      for (const u of state.units) if (!u.dead && state.gimmicks.some((g) => g.thorns && shapeDist(g, u.x, u.y) <= u.r * THORN_REACH)) d.unitOn += dt; }\n');
}
async function human7() {
  const N = +(process.env.N || 40), SLOW = +(HUMAN7.t / HUMAN7.ops).toFixed(1);
  const V = { people: { ...PEOPLE }, slow: { ...PEOPLE, every: SLOW }, standard: { aim: 'human', every: 1.2 } };
  const NAMES = { people: '人に近い自動の操作（1.5秒に1回）', slow: '人に近い自動の操作を、人の今回の速さに（' + SLOW + '秒に1回）', standard: 'V-6 と同じ自動の操作（1.2秒に1回）' };
  const ST = ['try_thorns', 's001'];
  const specs = [];
  for (const v of Object.keys(V)) for (const stage of ST) for (const seed of seeds(N))
    specs.push({ ...BASE, maxT: 900, ...V[v], stage, comp: HUMAN7.comp, seed, _k: v + '|' + stage });
  console.log('第7版を人が遊んだ記録と比べる（チームの形 ' + HUMAN7.comp + '、' + N + '戦ずつ）');
  const g = await runAll(specs, patchHuman7);
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  const H = HUMAN7, pc = (x) => (100 * x) / H.teamMax;
  const kill1 = [H.picks.it_heal - H.itemLife, H.picks.it_heal], kill2 = [H.picks.it_gauge - H.itemLife, H.picks.it_gauge];
  const human = { t: H.t, ops: H.ops, opsPerMin: (60 * H.ops) / H.t, count: H.count, moveTurns: H.moveTurns, attacks: H.attacks,
    takenPct: pc(H.taken), thornPct: pc(H.thornDmg), enemyPct: pc(H.taken - H.thornDmg), thornHits: H.thornHits, thornPerMin: (60 * H.thornHits) / H.t,
    healPct: pc(H.healed), hpLeftPct: pc(H.hpLeft), kill1, kill2, kill3: H.t, gap12: [kill2[0] - kill1[1], kill2[1] - kill1[0]] };
  console.log('人（1回）　時間 ' + f1(H.t) + '秒　操作 ' + H.ops + '回（1分に ' + f1(human.opsPerMin) + '回）　衝突カウント ' + H.count + '　移動カウント ' + H.moveTurns + '　敵の攻撃 ' + H.attacks + '回');
  console.log('  受けた ' + f1(human.takenPct) + '%（トゲ ' + f1(human.thornPct) + '%・' + H.thornHits + '回、敵 ' + f1(human.enemyPct) + '%）　回復 ' + f1(human.healPct) + '%　残り ' + f1(human.hpLeftPct) + '%');
  console.log('  倒した時刻：1体目 ' + kill1.map(f1).join('〜') + '秒、2体目 ' + kill2.map(f1).join('〜') + '秒、3体目 ' + f1(H.t) + '秒（1体目から2体目まで ' + human.gap12.map(f1).join('〜') + '秒）');
  const out = {};
  for (const v of Object.keys(V)) for (const stage of ST) {
    const rs = g.get(v + '|' + stage);
    const ks = rs.map((r) => Object.values(r.diag.en).map((x) => (x.down === null ? r.t : x.down)).sort((a, b) => a - b));
    const ts = rs.map((r) => r.t), gaps = ks.map((k) => k[1] - k[0]);
    const en = {};
    for (const r of rs) for (const x of Object.values(r.diag.en)) {
      const e = en[x.base] || (en[x.base] = { n: 0, down: 0, onShare: 0 });
      const life = x.down === null ? r.t : x.down;
      e.n += 1; e.down += life; e.onShare += life > 0 ? x.on / life : 0;
    }
    for (const e of Object.values(en)) { e.down /= e.n; e.onShare /= e.n; }
    const o = { n: rs.length, t: mean(ts), t50: q(ts, 0.5), t90: q(ts, 0.9), tMax: Math.max(...ts),
      kills: [0, 1, 2].map((i) => mean(ks.map((k) => k[i]))), gap12: mean(gaps), gap12Max: Math.max(...gaps), gap12Over: gaps.filter((x) => x >= human.gap12[0]).length / rs.length,
      ops: mean(rs.map((r) => r.ops)), opsPerMin: mean(rs.map((r) => (60 * r.ops) / r.t)), count: mean(rs.map((r) => r.count)), moveTurns: mean(rs.map((r) => r.moveTurns)), attacks: mean(rs.map((r) => r.attacks)),
      takenPct: mean(rs.map((r) => (100 * r.taken) / r.teamMax)), thornPct: mean(rs.map((r) => (100 * r.gim.thornDmg) / r.teamMax)), enemyPct: mean(rs.map((r) => (100 * (r.taken - r.gim.thornDmg)) / r.teamMax)),
      thornHits: mean(rs.map((r) => r.gim.thornHits)), thornPerMin: mean(rs.map((r) => (60 * r.gim.thornHits) / r.t)), healPct: mean(rs.map((r) => (100 * r.gim.itemHealed) / r.teamMax)),
      zero: rs.filter((r) => r.downAt !== null).length / rs.length, unitOnPerSec: mean(rs.map((r) => r.diag.unitOn / r.t)), enemies: en };
    const picks = rs.flatMap((r) => r.diag.pick || []), drops = rs.reduce((a, r) => a + r.gim.drops, 0);
    o.items = { drops: drops / rs.length, pickRate: drops ? picks.length / drops : 0, wait: picks.length ? mean(picks) : 0, wait50: picks.length ? q(picks, 0.5) : 0, wait90: picks.length ? q(picks, 0.9) : 0,
      within: Object.fromEntries([5, 8, 10, 12].map((s) => [s, drops ? picks.filter((x) => x <= s).length / drops : 0])) };
    out[v + '|' + stage] = o;
    console.log(NAMES[v] + '　' + stage);
    console.log('  時間 ' + f1(o.t) + '秒（真ん中 ' + f1(o.t50) + '、上から1割 ' + f1(o.t90) + '、いちばん長い ' + f1(o.tMax) + '）　操作 ' + f1(o.ops) + '回（1分に ' + f1(o.opsPerMin) + '回）　衝突カウント ' + Math.round(o.count) + '　移動カウント ' + Math.round(o.moveTurns) + '　敵の攻撃 ' + f1(o.attacks) + '回');
    console.log('  受けた ' + f1(o.takenPct) + '%（トゲ ' + f1(o.thornPct) + '%・' + f1(o.thornHits) + '回・1分に ' + f1(o.thornPerMin) + '回、敵 ' + f1(o.enemyPct) + '%）　回復 ' + f1(o.healPct) + '%　HP が0になった ' + Math.round(100 * o.zero) + '%');
    console.log('  倒した時刻：' + o.kills.map(f1).join('、') + '秒　1体目から2体目まで 平均 ' + f1(o.gap12) + '秒・いちばん長い ' + f1(o.gap12Max) + '秒・人の幅（' + f1(human.gap12[0]) + '秒）以上 ' + Math.round(100 * o.gap12Over) + '%');
    console.log('  トゲの床の上にいた割合：ユニット ' + o.unitOnPerSec.toFixed(2) + '体ぶん　' + Object.entries(en).map(([b, e]) => b + '（倒した時刻 ' + f1(e.down) + '秒、生きている間の ' + f1(100 * e.onShare) + '%）').join('　'));
    const it = o.items;
    if (it.drops) console.log('  アイテム：1戦に ' + it.drops.toFixed(2) + '個落ち、' + Math.round(100 * it.pickRate) + '%を拾った。落ちてから拾うまで 平均 ' + f1(it.wait) + '秒（真ん中 ' + f1(it.wait50) + '、上から1割 ' + f1(it.wait90) + '）。'
      + Object.entries(it.within).map(([s, x]) => s + '秒までに ' + Math.round(100 * x) + '%').join('、') + '（落ちた数に対する割合）');
  }
  save('human7', { n: N, human: HUMAN7, humanSum: human, names: NAMES, out });
}

// ---- flick8：はじく速さを比べる（2026-12-08。D-120。../../docs/balance.md の 7-14） ----
// 測り方は estimate.js と同じ（戦闘の長さの上限も同じ300秒）。はじく速さは params.objs の FLICK で、敵の HP は slotMods の hpMul で変える（データは変えない）
const FLICK_SPEEDS = [1250, 1375, 1440, 1500];
const ALL_STAGES = ['s001', 's002', 's003', 'try_block', 'try_bumper', 'try_thorns'];
const KINDS = [['people', '人に近い操作'], ['standard', 'V-6 と同じ操作']];
async function flick8() {
  const n1 = +(process.env.N || 20), n2 = 2 * n1;
  const spec = (kind, stage, comp, seed, speed, hpk) => ({ aim: 'human', ...(kind === 'people' ? PEOPLE : {}), noDefeat: true, use: { smart: true }, stage, comp, seed,
    params: { objs: { FLICK: { speed } } }, ...(hpk !== 1 ? { slotMods: { hpMul: hpk } } : {}) });
  const specs = [];
  for (const [kind] of KINDS) for (const speed of FLICK_SPEEDS) for (const stage of ALL_STAGES) for (const comp of COMPS) for (const seed of seeds(n1))
    specs.push({ ...spec(kind, stage, comp, seed, speed, 1), _k: 'all|' + kind + '|' + speed + '|1|' + stage });
  const s1 = FLICK_SPEEDS.map((v) => [v, 1]).concat([1375, 1500].flatMap((v) => [1.1, 1.15, 1.2].map((h) => [v, h])));
  for (const [kind] of KINDS) for (const [speed, hpk] of s1) for (const comp of COMPS) for (const seed of seeds(n2))
    specs.push({ ...spec(kind, 's001', comp, seed, speed, hpk), _k: 's1|' + kind + '|' + speed + '|' + hpk + '|s001' });
  const g = await runAll(specs);
  const sum = (rs) => ({ t: mean(rs.map((r) => r.t)), takenPct: 100 * mean(rs.map((r) => r.taken / r.teamMax)), netPct: 100 * mean(rs.map((r) => r.lossRaw / r.teamMax)), zero: rs.filter((r) => r.hpLeft <= 0).length / rs.length,
    attacks: mean(rs.map((r) => r.attacks)), count: mean(rs.map((r) => r.count)), ops: mean(rs.map((r) => r.ops)),
    pop: mean(rs.map((r) => r.events.pop)), brk: mean(rs.map((r) => r.events.brk)), merge: mean(rs.map((r) => r.events.merge)), n: rs.length });
  const out = {};
  for (const [k, rs] of g) out[k] = sum(rs);
  const line = (o) => f1(o.t) + '秒　受けた ' + f1(o.takenPct) + '%（差し引き ' + f1(o.netPct) + '%）　HP 0 ' + Math.round(100 * o.zero) + '%　敵の攻撃 ' + f1(o.attacks) + '回　飛び出し ' + f1(o.pop) + '回　割れた ' + o.brk.toFixed(2) + '回　合体 ' + f1(o.merge) + '回';
  for (const [kind, label] of KINDS) {
    console.log('\n' + label + '：全部のステージ（各ステージ × 5つの形 × ' + n1 + '戦の平均）');
    for (const speed of FLICK_SPEEDS) {
      const rs = ALL_STAGES.flatMap((st) => g.get('all|' + kind + '|' + speed + '|1|' + st));
      out['all|' + kind + '|' + speed + '|1|ALL'] = sum(rs);
      console.log('  はじく速さ ' + speed + '：' + line(out['all|' + kind + '|' + speed + '|1|ALL']));
    }
    for (const st of ALL_STAGES) console.log('  ' + st + '：' + FLICK_SPEEDS.map((v) => v + ' ' + f1(out['all|' + kind + '|' + v + '|1|' + st].t) + '秒・' + f1(out['all|' + kind + '|' + v + '|1|' + st].takenPct) + '%').join('　'));
    console.log(label + '：ステージ1（5つの形 × ' + n2 + '戦）');
    for (const [speed, hpk] of s1) console.log('  はじく速さ ' + speed + (hpk !== 1 ? '・敵の HP ' + hpk + '倍' : '') + '：' + line(out['s1|' + kind + '|' + speed + '|' + hpk + '|s001']));
  }
  save('flick8', { n: n1, nStage1: n2, speeds: FLICK_SPEEDS, stages: ALL_STAGES, out });
}

const what = process.argv[2];
const run = { choose, hp, goals, teppeki, tepuse, wall, wallcap, enemyatk, human7, flick8 }[what];
if (!run) { console.log('使い方：node play4.js choose | hp | goals | teppeki | tepuse | wall | wallcap | enemyatk | human7 | flick8'); process.exit(1); }
run().catch((e) => { console.error(e); process.exit(1); });
