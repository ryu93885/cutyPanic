// V-6：自動の対戦をまとめて回し、結果を results/ に書き出す
//   node run.js            … 全部
//   node run.js forms bot  … 選んだものだけ（forms skills tune affinity knobs bot freq combo）
//   N=40 node run.js       … 1つの条件あたりの対戦の数を減らして、早く回す（ためし用）
// 結果のページは node report.js で作る
'use strict';
const fs = require('fs');
const path = require('path');
const { openBench } = require('./bench');
const { groupBy } = require('./stats');
const { CUR, REC, CHANGES, KEEP, scaleEnemies } = require('./values');

const OUT = path.join(__dirname, 'results');
const STAGES = ['s1', 's2', 's3'];
const COMPS = ['a', 'b', 'c', 'd', 'e'];
const SETS = { CUR, REC };
const nOf = (n) => (process.env.N ? +process.env.N : n);

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
function deep(a, b) {
  const o = structuredClone(a);
  for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(o[k]) ? deep(o[k], v) : structuredClone(v);
  return o;
}
// どの対戦にも共通：人に近い狙い方、人に近いスキルの使い方、負けても止めない（受けたダメージを最後まで数える。HP が0になった割合は down）
const BASE = { aim: 'human', noDefeat: true, use: { smart: true } };
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);

// もとの7つのスキル（V-9 第2版）。ほかのぷにに持たせるときに写す
const ORIG = { 1: { id: 'heal', name: 'かいふく', kind: 'まもり', turn: 30 }, 2: { id: 'power', name: 'パワーアップ', kind: 'こうげき', turn: 25 }, 3: { id: 'stop', name: 'ストップ', kind: 'じゃま', turn: 28 },
  4: { id: 'wall', name: 'かべづくり', kind: 'じゃま', turn: 22 }, 5: { id: 'spike', name: 'トゲトゲ', kind: 'こうげき', turn: 20 }, 6: { id: 'shock', name: 'しょうげき', kind: 'こうげき', turn: 22 }, 7: { id: 'again', name: 'もういちど', kind: 'うごき', turn: 18 } };
const PLAN = (order, off, wait) => ({ order, off, wait, mode: 'ready', v: 2 });
// てっぺきを、ほかのスキルと同じガラス玉（3体入り）で測るための形。自動の操作は「敵にいちばん近いユニット」を選ぶので、
// 形 b の鉄の玉はステージ1・2 でほとんど選ばれず（ガラス玉の約3分の1）、スキルが溜まらない。同じ玉で比べて、スキルの差だけを見る
const T = { id: 't', name: 'てっぺき用（ガラス玉に3,4,5）', caps: { G: [3, 4, 5] }, bare: [1, 2, 7] };

const EXPERIMENTS = {
  // 目標①（チームの形）と③（ステージ1の長さ、最初のスキル、使う回数）
  forms() {
    const specs = [];
    for (const [set, params] of Object.entries(SETS)) for (const stage of STAGES) for (const comp of COMPS) for (const seed of seeds(nOf(100)))
      specs.push({ ...BASE, set, stage, comp, seed, params, _k: set + '|' + stage + '|' + comp });
    return { specs, done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 目標②（9つのスキル）。中身の変化を止めて、1つのスキルだけを使う対戦と、スキルを使わない対戦（none）を比べる。
  // 1体のスキル：ball＝形 c のガラス玉のぷに1に持たせる（ほかの2体は使わない。ぷにパレードは止める）。これで比べる。
  //   bare＝形 c の玉の外のぷに4に持たせる（参考。自動の操作では、玉の外のぷにはあまり選ばれず、使う回数が少ない）
  // コンボスキル：ぷにパレード＝形 c のガラス玉。てっぺき＝ガラス玉に 3,4,5（形 T）。teppeki-iron＝形 b の鉄の玉（参考）。
  // 中身の変化が「ふつう」のときにコンボスキルを使えた回数も測る（-normal。比べる相手も「ふつう」で回す）
  skills() {
    const specs = [];
    const add = (set, key, comp, extra) => { for (const stage of STAGES) for (const seed of seeds(nOf(150))) specs.push(deep({ ...BASE, set, stage, comp, seed, params: SETS[set], settings: { freq: 'off' } }, { ...extra, _k: set + '|' + stage + '|' + key })); };
    const normal = { settings: { freq: 'normal' } };
    for (const set of Object.keys(SETS)) {
      add(set, 'none-c', 'c', { skills: false });
      add(set, 'none-b', 'b', { skills: false });
      add(set, 'none-t', T, { skills: false });
      add(set, 'none-c-normal', 'c', { ...normal, skills: false });
      add(set, 'none-b-normal', 'b', { ...normal, skills: false });
      for (const x of [1, 2, 3, 4, 5, 6, 7]) {
        add(set, 'bare-' + x, 'c', { params: { objs: { SKILLS: { 4: ORIG[x] } } }, use: { only: 'P4' } });
        add(set, 'ball-' + x, 'c', { params: { objs: { SKILLS: { 1: ORIG[x] }, COMBOS: [{ count: 1e9 }] } }, use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [2, 3], false) } });
      }
      add(set, 'parade', 'c', { use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [1, 2, 3], true) } });
      add(set, 'teppeki', T, { use: { only: 'G' }, plans: { 't:G': PLAN([3, 4, 5], [3, 4, 5], true) } });
      add(set, 'teppeki-iron', 'b', { use: { only: 'I' }, plans: { 'b:I': PLAN([4, 5], [4, 5], true) } });
      add(set, 'parade-normal', 'c', { ...normal, use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [1, 2, 3], true) } });
      add(set, 'teppeki-normal', 'b', { ...normal, use: { only: 'I' }, plans: { 'b:I': PLAN([4, 5], [4, 5], true) } });
    }
    return { specs, done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 目標②のために試した数値（おすすめの数値を土台に、スキルの数値を1つずつ変える。測り方は skills と同じ）
  tune() {
    const V = [
      // [スキル, 数値の書き方, consts, objs, 今の値か, おすすめか]
      ['heal', '最大 HP の20%', { HEAL_RATE: 0.2 }, null, true], ['heal', '15%', { HEAL_RATE: 0.15 }], ['heal', '12%', {}, null, false, true], ['heal', '10%', { HEAL_RATE: 0.1 }],
      ['stop', '4秒・半径280', { STOP_HOLD: 0 }, null, true], ['stop', '8秒・半径350', { STOP_HOLD: 0, STOP_TIME: 8, STOP_R: 350 }], ['stop', '8秒・半径450', { STOP_HOLD: 0, STOP_TIME: 8, STOP_R: 450 }],
      ['stop', '4秒・半径280＋止まっている間は回数も減らない', {}, null, false, true],
      ['parade', '80', { PARADE_DMG: 80 }, null, true], ['parade', '240', { PARADE_DMG: 240 }], ['parade', '320', { PARADE_DMG: 320 }], ['parade', '400', {}, null, false, true], ['parade', '480', { PARADE_DMG: 480 }],
      ['teppeki', '3回を半分・後の段4回', { SHIELD_HITS: 3, SHIELD_MUL: 0.5 }, { COMBOS: [{}, { count: 4 }] }, true], ['teppeki', '3回を半分・後の段2回', { SHIELD_HITS: 3, SHIELD_MUL: 0.5 }],
      ['teppeki', '5回を4分の1・後の段4回', {}, { COMBOS: [{}, { count: 4 }] }], ['teppeki', '5回を4分の1・後の段2回', {}, null, false, true],
      ['spike', '攻撃力の1.3倍', { SPIKE_MUL: 1.3 }], ['spike', '1.5倍', {}, null, true, true],
      ['power', '1.5倍', { POWER_MUL: 1.5 }], ['power', '1.6倍', {}, null, true, true],
    ];
    const NO = { heal: 1, power: 2, stop: 3, spike: 5 };
    const specs = [];
    const add = (key, comp, extra) => { for (const stage of STAGES) for (const seed of seeds(nOf(150))) specs.push(deep({ ...BASE, stage, comp, seed, params: REC, settings: { freq: 'off' } }, { ...extra, _k: stage + '|' + key })); };
    add('none-c', 'c', { skills: false });
    add('none-t', T, { skills: false });
    const labels = [];
    V.forEach(([skill, label, consts, objs, cur, rec], i) => {
      const key = skill + '#' + i, params = { consts: consts || {}, objs: objs || {} };
      labels.push({ key, skill, label, cur: !!cur, rec: !!rec, base: skill === 'teppeki' ? 'none-t' : 'none-c' });
      if (skill === 'parade') add(key, 'c', { params, use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [1, 2, 3], true) } });
      else if (skill === 'teppeki') add(key, T, { params, use: { only: 'G' }, plans: { 't:G': PLAN([3, 4, 5], [3, 4, 5], true) } });
      else add(key, 'c', { params: deep(params, { objs: { SKILLS: { 1: ORIG[NO[skill]] }, COMBOS: [{ count: 1e9 }] } }), use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [2, 3], false) } });
    });
    return { specs, labels, done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 目標④（相性）。玉の外のぷにの属性を、全部おばか／まんまる／短足にしたときと、得意な属性のまま（fav）を比べる
  affinity() {
    const specs = [];
    const all = (el) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, el]));
    for (const [set, params] of Object.entries(SETS)) for (const stage of STAGES) for (const comp of ['c', 'd']) for (const a of ['fav', 'ob', 'mm', 'tn']) for (const seed of seeds(nOf(100)))
      specs.push({ ...BASE, set, stage, comp, seed, params, attrs: a === 'fav' ? undefined : all(a), _k: set + '|' + stage + '|' + comp + '|' + a });
    return { specs, done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 敵のつまみの効き方（D-73）。おすすめの数値を標準にして、つまみを1つずつ変える（形 c）
  knobs() {
    const V = [
      ['標準', {}],
      ['全体の速さ 0.5倍', { settings: { speed: 0.5 } }], ['全体の速さ 0.75倍', { settings: { speed: 0.75 } }], ['全体の速さ 1.25倍', { settings: { speed: 1.25 } }], ['全体の速さ 1.5倍', { settings: { speed: 1.5 } }],
      ['よけ始める近さ 近い', { settings: { reach: 'near' } }], ['よけ始める近さ 遠い', { settings: { reach: 'far' } }],
      ['次によけるまでの休み 0秒', { settings: { rest: 0 } }], ['次によけるまでの休み 0.5秒', { settings: { rest: 0.5 } }], ['次によけるまでの休み 2秒', { settings: { rest: 2 } }],
      ['合図の長さ 0.3秒', { settings: { tele: 0.3 } }], ['合図の長さ 0.8秒', { settings: { tele: 0.8 } }],
      ['攻撃の型 重い一撃', { slotMods: { attack: 'heavy' } }], ['攻撃の型 小刻み', { slotMods: { attack: 'rapid' } }],
      ['緩急 あり', { slotMods: { tempo: true } }],
      ['動きの切り替え あり', { slotMods: { bases: ['wander', 'corner', 'chase'] } }],
      ['動いた距離 400ごと', { params: { objs: { MOVE_STEPS: { normal: 400 } } } }], ['動いた距離 900ごと', { params: { objs: { MOVE_STEPS: { normal: 900 } } } }], ['動いた距離 減らさない', { params: { objs: { MOVE_STEPS: { normal: 1e9 } } } }],
      ['敵の HP 0.75倍', { params: { objs: { ENEMY_TYPES: scaleEnemies(REC, 'hp', 0.75) } } }], ['敵の HP 1.25倍', { params: { objs: { ENEMY_TYPES: scaleEnemies(REC, 'hp', 1.25) } } }],
      ['敵の攻撃力 0.75倍', { params: { objs: { ENEMY_TYPES: scaleEnemies(REC, 'atk', 0.75) } } }], ['敵の攻撃力 1.25倍', { params: { objs: { ENEMY_TYPES: scaleEnemies(REC, 'atk', 1.25) } } }],
      ['攻撃までの回数 0.75倍', { params: { objs: { ENEMY_TYPES: scaleEnemies(REC, 'interval', 0.75) } } }], ['攻撃までの回数 1.5倍', { params: { objs: { ENEMY_TYPES: scaleEnemies(REC, 'interval', 1.5) } } }],
    ];
    const specs = [];
    for (const [label, patch] of V) for (const stage of STAGES) for (const seed of seeds(nOf(80)))
      specs.push(deep({ ...BASE, stage, comp: 'c', seed, params: REC }, { ...patch, _k: stage + '|' + label }));
    return { specs, labels: V.map((v) => v[0]), done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 自動の操作の腕前（操作の間隔と、狙いのぶれ）で、どれだけ変わるか。ステージ1、形 c
  bot() {
    const specs = [];
    for (const [set, params] of Object.entries(SETS)) for (const every of [1.2, 1.6, 2, 2.5, 3]) for (const aimNoise of [0.06, 0.15]) for (const seed of seeds(nOf(80)))
      specs.push({ ...BASE, set, stage: 's1', comp: 'c', seed, params, every, aimNoise, _k: set + '|' + every + '|' + aimNoise });
    return { specs, done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 中身の変化の起きやすさで、どれだけ変わるか（おすすめの数値、ステージ1）
  freq() {
    const specs = [];
    for (const freq of ['off', 'low', 'normal', 'high']) for (const comp of COMPS) for (const seed of seeds(nOf(80)))
      specs.push({ ...BASE, stage: 's1', comp, seed, params: REC, settings: { freq }, _k: freq + '|' + comp });
    return { specs, done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
  // 中身の変化と、コンボスキル（U-42）。中身の変化が「ふつう」のときに、コンボスキルを1回の戦闘で何回使えるか（おすすめの数値、ステージ1〜3）。
  // ぷにパレード＝形 c のガラス玉（ぷに1,2,3）。てっぺき＝形 b の鉄の玉（ぷに4,5）。none＝スキルを使わないときのクリアまでの時間（形 c）。
  // 案：飛び出したぷにが3秒で元の玉に戻る（POP_RETURN）、ぷにパレードの後の段を5回 → 2回、ガラス玉を割れにくくする（割れる基準 1250 → 2500）。
  // off-*：中身の変化なしで、ぷにパレードの後の段が5回と2回のときの効き目（スキルを使わない対戦と比べる。目標②と同じ測り方）
  combo() {
    const V = [
      ['now', '今のまま', {}],
      ['brk', 'ガラス玉を割れにくくする（割れる基準 1250 → 2500）', { objs: { MATERIALS: { glass: { brk: 2500 } } } }],
      ['return', '飛び出したぷにが、3秒で元の玉に戻る', { consts: { POP_RETURN: 3 } }],
      ['count2', 'ぷにパレードの後の段を、5回 → 2回', { objs: { COMBOS: [{ count: 2 }, { count: 2 }] } }],
      ['both', '元の玉に戻る＋後の段2回', { consts: { POP_RETURN: 3 }, objs: { COMBOS: [{ count: 2 }, { count: 2 }] } }],
    ];
    const specs = [];
    const add = (key, comp, freq, extra) => { for (const stage of STAGES) for (const seed of seeds(nOf(80))) specs.push(deep({ ...BASE, stage, comp, seed, params: REC, settings: { freq } }, { ...extra, _k: key + '|' + stage })); };
    const parade = { use: { only: 'G' }, plans: { 'c:G': PLAN([1, 2, 3], [1, 2, 3], true) } };
    for (const [id, , p] of V) {
      const params = deep(REC, p);
      add(id + '|parade', 'c', 'normal', { params, ...parade });
      if (id === 'now' || id === 'return') add(id + '|teppeki', 'b', 'normal', { params, use: { only: 'I' }, plans: { 'b:I': PLAN([4, 5], [4, 5], true) } });
      if (id === 'now' || id === 'return' || id === 'brk') add(id + '|none', 'c', 'normal', { params, skills: false });
    }
    add('off|none', 'c', 'off', { skills: false });
    add('off|parade5', 'c', 'off', parade);
    add('off|parade2', 'c', 'off', { params: deep(REC, V[3][2]), ...parade });
    return { specs, labels: V.map(([id, label]) => ({ id, label })), done: (rows) => groupBy(specs, rows, (s) => s._k) };
  },
};

(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(EXPERIMENTS);
  for (const n of names) if (!EXPERIMENTS[n]) throw new Error('ない実験：' + n);
  fs.mkdirSync(OUT, { recursive: true });
  const bench = await openBench({});
  try {
    for (const name of names) {
      const ex = EXPERIMENTS[name]();
      const t0 = Date.now();
      let last = 0;
      const rows = await bench.run(ex.specs, (d, all) => { const p = Math.floor((100 * d) / all); if (process.stdout.isTTY && p >= last + 10) { last = p; process.stdout.write(`\r${name}: ${p}%`); } });
      const data = ex.done(rows);
      const sec = Math.round((Date.now() - t0) / 1000);
      process.stdout.write(`\r${name}: ${ex.specs.length} 戦（${sec} 秒）\n`);
      fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify({ name, date: new Date().toISOString(), battles: ex.specs.length, seconds: sec, values: { CUR, REC, CHANGES, KEEP }, labels: ex.labels, data }, null, 1));
    }
  } finally {
    await bench.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
