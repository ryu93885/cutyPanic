// 自動の対戦で、ステージごとの長さと受けるダメージを見積もる（docs/content_system.md の 6-2。測り方は V-6 と同じ）
//   node estimate.js             … 全部のステージ × 5つのチームの形 × 40戦
//   node estimate.js s001 s003   … 選んだステージだけ
//   N=100 node estimate.js       … 1つの条件あたりの対戦の数（多いほど正確で、時間がかかる）
//   PARAMS='{"objs":{"MATERIALS":{"glass":{"ret":6}}}}' node estimate.js   … 数値を一時的に変えて見積もる（この例は、ガラス玉から飛び出したぷにが戻るまでを6回に。データは変えない。書き方は bench.js の params）
//   SETTINGS='{"popReturn":"time"}' node estimate.js   … 「設定」を変えて見積もる（この例は、第3版と同じく3秒で戻る形。popReturn：count、time、off。restore：count、3、6、0。wallAlly（かべづくりの壁と、味方）：all、others、off）
//   FREQ=off node estimate.js    … 中身の変化を変えて見積もる（off、low、normal、high。ふつうは、ページの初めの設定のまま）
//   AIM=people node estimate.js s001 … 人の遊び方に近い自動の操作（集合をよく使う。第7版。D-103、D-114）で見積もる。ふつうは、V-6 と同じ自動の操作（human）
// 「受けた」は、受けたダメージの合計（回復を引く前。結果の画面の「受けたダメージ」と同じ）。「差し引き」は、回復を引いたあとに減ったチームの HP
// 先に node build.js で、データをページに入れておく。自動の対戦は ../v6_balance/bench.js を使う（Playwright が要る。v6_balance で npm install）
'use strict';
const path = require('path');
const fs = require('fs');
const { openBench, PLAY, PEOPLE } = require('../v6_balance/bench');
const { summarize, mean } = require('../v6_balance/stats');
const { readContent, check } = require('./check.js');

const N = +(process.env.N || 40);
const PARAMS = JSON.parse(process.env.PARAMS || '{}');
const AIM = process.env.AIM || 'human';
if (!['human', 'people'].includes(AIM)) { console.log('AIM は human（V-6 と同じ）か people（人に近い。集合をよく使う）'); process.exit(1); }
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const f1 = (v) => (v === null || v === undefined ? '—' : v.toFixed(1));

async function main() {
  const { errors, by } = check(readContent());
  if (errors.length) { for (const e of errors) console.log('間違い：' + e); process.exit(1); }
  const want = process.argv.slice(2);
  const stages = [...by.stages.values()].map((x) => x.obj).filter((g) => !want.length || want.includes(g.id));
  if (!stages.length) { console.log('ステージが見つかりません：' + want.join('、')); process.exit(1); }
  const comps = [...by.teams.keys()].sort();
  const settings = Object.assign(JSON.parse(process.env.SETTINGS || '{}'), process.env.FREQ ? { freq: process.env.FREQ } : {});
  // どの対戦も V-6 と同じ：人に近い狙い方、人に近いスキルの使い方、負けても止めない（HP が0になった割合は「HP 0」で見る）。
  // AIM=people のときは、人の遊び方に近い自動の操作（bench.js の PEOPLE）にする
  const specs = [];
  for (const g of stages) for (const comp of comps) for (const seed of seeds(N))
    specs.push({ aim: 'human', ...(AIM === 'people' ? PEOPLE : {}), noDefeat: true, use: { smart: true }, stage: g.id, comp, seed, params: PARAMS, settings, _g: g.id, _c: comp });
  const page = fs.readFileSync(PLAY, 'utf8');
  const ver = (page.match(/"version": "(\w+)"/) || [])[1] || '—';
  console.log('見積もり：ステージ ' + stages.length + ' × チームの形 ' + comps.length + ' × ' + N + '戦（' + (AIM === 'people' ? '人に近い自動の操作（集合をよく使う）' : 'V-6 と同じ自動の操作') + '。データの版 ' + ver + (process.env.PARAMS ? '、PARAMS あり' : '') + (process.env.SETTINGS ? '、SETTINGS あり' : '') + (process.env.FREQ ? '、中身の変化 ' + process.env.FREQ : '') + '）');
  const t0 = Date.now();
  const bench = await openBench({ src: PLAY });
  const rows = await bench.run(specs, (d, n) => { if (d % 200 === 0 || d === n) process.stderr.write(d + '/' + n + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + '秒\n'); });
  await bench.close();
  const out = {};
  let spreadT = 0, spreadD = 0;
  for (const g of stages) {
    const rs = comps.map((c) => ({ c, ...summarize(rows.filter((_, i) => specs[i]._g === g.id && specs[i]._c === c)) }));
    const mT = mean(rs.map((r) => r.tAll)), mD = mean(rs.map((r) => r.lossRawPct)), mG = mean(rs.map((r) => r.takenPct));
    // 目標①：チームの形による差（平均から、いちばん離れた形が何%離れているか）
    const sT = Math.max(...rs.map((r) => Math.abs(100 * (r.tAll - mT) / mT))), sD = Math.max(...rs.map((r) => Math.abs(100 * (r.lossRawPct - mD) / mD)));
    spreadT = Math.max(spreadT, sT); spreadD = Math.max(spreadD, sD);
    const tgt = g.target && g.target.time;
    console.log('\n' + g.id + ' ' + g.name + '「' + g.title + '」' + (tgt ? '　目標の長さ ' + tgt[0] + '〜' + tgt[1] + '秒' : ''));
    console.log('  形  かかった時間   受けた  差し引き  HP 0  敵の攻撃  スキル  最初のスキル');
    for (const r of rs) console.log('  ' + r.c.padEnd(3) + f1(r.tAll).padStart(9) + '秒' + (f1(r.takenPct) + '%').padStart(9) + (f1(r.lossRawPct) + '%').padStart(9) + (f1(r.down) + '%').padStart(7) + (r.attacks.toFixed(1) + '回').padStart(9) + (r.uses.toFixed(1) + '回').padStart(8) + (f1(r.firstReady) + '秒').padStart(10));
    const inT = tgt ? (mT >= tgt[0] && mT <= tgt[1] ? '目標の中' : mT < tgt[0] ? '目標より短い' : '目標より長い') : '';
    console.log('  平均 ' + mT.toFixed(1) + '秒' + (inT ? '（' + inT + '）' : '') + '、受けたダメージ ' + mG.toFixed(1) + '%（差し引き ' + mD.toFixed(1) + '%）。形による差：時間 ' + sT.toFixed(1) + '%、ダメージ（差し引き） ' + sD.toFixed(1) + '%');
    out[g.id] = { time: +mT.toFixed(1), takenPct: +mG.toFixed(1), damagePct: +mD.toFixed(1), spreadTime: +sT.toFixed(1), spreadDamage: +sD.toFixed(1), target: tgt || null, comps: Object.fromEntries(rs.map((r) => [r.c, { time: r.tAll, takenPct: r.takenPct, damagePct: r.lossRawPct, attacks: r.attacks, down: r.down, uses: r.uses, firstReady: r.firstReady, per: r.per }])) };
  }
  console.log('\n形による差のいちばん大きいところ（目標①は20%以内）：時間 ' + spreadT.toFixed(1) + '%、ダメージ ' + spreadD.toFixed(1) + '%');
  console.log((specs.length) + '戦、' + ((Date.now() - t0) / 1000).toFixed(0) + '秒');
  if (process.env.OUT) { fs.writeFileSync(process.env.OUT, JSON.stringify({ version: ver, n: N, aim: AIM, params: PARAMS, settings, stages: out, spreadTime: spreadT, spreadDamage: spreadD }, null, 1)); console.log('書き出した：' + process.env.OUT); }
}
main().catch((e) => { console.error(e); process.exit(1); });
