// 桁の大きい数字の案のための測りもの（2026-12-05。docs/stats.md）。seven.js の手直しを使う
// node big.js mm    … まんまるの下がるステータスを速さにしたときの、下げ幅（なし、0.97、0.95、0.93、0.9 倍）。おばかと短足は案のまま
// node big.js norm  … ダメージの式を「当たった速さ ÷ 1000（0.1〜1.5倍）」に置き直し、攻撃力を2.5倍、HP と敵の数値を1000倍にしても、
//                     今の案（÷ 400、0.3〜3.5倍）と同じ釣り合いになるか（目標①③）
// 結果は raw/ に、まとめは results/big_<mode>_sum.json に書く
'use strict';
const path = require('path');
const fs = require('fs');
const { openBench } = require(path.join(__dirname, '..', 'bench'));
const { summarize } = require(path.join(__dirname, '..', 'stats'));
const S = require('./seven');

const MM = (process.env.MM || '1,0.97,0.95,0.93,0.9').split(',').map(Number);
const MM_PICK = +(process.env.MM_PICK || 0.97);   // norm で使う、まんまるの速さの下げ幅（mm で選んだ値）
const BIG_FORM = { ref: 1000, lo: 0.1, hi: 1.5 };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const all = (el) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((no) => [no, el]));
const downWith = (mm) => ({ of: { ob: ['def', 0.85], mm: ['speed', mm], tn: ['rest', 0.9] } });
// 桁を大きくする：HP と敵の数値とスキルのダメージは1000倍、攻撃力は2500倍（式の当たりの強さを ÷2.5 にしたぶん）
const BIG = {
  consts: { PUNI_HP: 110000, SPIKE_MUL: 0.6, PARADE_DMG: 400000, SHOCK_BASE: 60000, SHOCK_PER: 25000 },
  objs: {
    PUNI_SIZES: { 1: { atk: 27500 }, 2: { atk: 35000 }, 3: { atk: 42500 } },
    ENEMY_TYPES: { normal: { hp: 720000, atk: 30000 }, minion: { hp: 450000, atk: 21000 }, boss: { hp: 1950000, atk: 54000 } },
  },
};

async function main() {
  const mode = process.argv[2] || 'mm';
  // 中身が空の玉の攻撃力（V-9 は3）を、__st.emptyAtk で変えられるようにする（桁を大きくしたときに合わせるため）
  const patch = (h) => {
    const s = S.patch(h), from = '* m.atkMul) : 3;';
    if (s.split(from).length !== 2) throw new Error('空の玉の攻撃力の場所が見つからない');
    return s.replace(from, '* m.atkMul) : ((settings.__st || {}).emptyAtk || 3);');
  };
  const bench = await openBench({ workers: 4, patch });
  const t0 = Date.now();
  const specs = [];
  const NA = +(process.env.NA || 40), N = +(process.env.N || 100);
  if (mode === 'mm') {
    for (const el of ['ob', 'tn']) specs.push(...S.spec('base|' + el, { form: S.FORM, attrs: all(el), neutral: true, consts: { FAV_MUL: 1 }, down: downWith(1), n: NA }));
    for (const v of MM) specs.push(...S.spec('mm|' + v, { form: S.FORM, attrs: all('mm'), neutral: true, consts: { FAV_MUL: 1 }, down: downWith(v), n: NA }));
  } else if (mode === 'norm') {
    // small：今の案（÷400）。big：÷1000（0.1〜1.5倍）。Eq：上下の端を今の案と同じ（0.12〜1.4倍）にしたもの。E：空の玉の攻撃力を桁に合わせて7500にしたもの
    const V = (process.env.NORM || 'small,big,bigE,bigEq,bigEqE').split(',');
    const forms = { big: BIG_FORM, bigE: BIG_FORM, bigEq: { ref: 1000, lo: 0.12, hi: 1.4 }, bigEqE: { ref: 1000, lo: 0.12, hi: 1.4 } };
    for (const k of V) {
      const add = k === 'small' ? { form: S.FORM } : { form: forms[k], consts: BIG.consts, objs: BIG.objs };
      const sp = S.spec(k, { assign: S.ASSIGN, down: downWith(MM_PICK), n: N, ...add });
      if (k.endsWith('E')) for (const x of sp) x.settings.__st.emptyAtk = 7500;
      specs.push(...sp);
    }
  } else throw new Error('mode は mm か norm');
  const rows = await bench.run(specs, (d, n) => { if (d % 1000 === 0 || d === n) process.stderr.write(d + '/' + n + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + 's\n'); });
  await bench.close();
  fs.mkdirSync(path.join(__dirname, 'raw'), { recursive: true });
  const res = specs.map((s, i) => ({ k: s._k, stage: s._stage, comp: s._comp, seed: s.seed, ...rows[i], diag: undefined }));
  fs.writeFileSync(path.join(__dirname, 'raw', 'big_' + mode + '.json'), JSON.stringify(res));
  const g = new Map();
  for (const r of res) { const k = r.k + '|' + r.stage + '|' + r.comp; if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  const cells = [];
  for (const st of S.STAGES) for (const c of S.COMPS) cells.push(st + '|' + c);
  const T = (rs) => mean(rs.map((r) => r.t)), Dp = (rs) => mean(rs.map((r) => r.lossRaw / r.teamMax));
  const out = {};
  if (mode === 'mm') {
    // 効き目：3つの属性の平均より、時間と受けたダメージ（HP に対する割合）が何%減ったかの合計
    for (const v of MM) {
      const set = { ob: 'base|ob', tn: 'base|tn', mm: 'mm|' + v };
      const score = {};
      for (const el of ['ob', 'mm', 'tn']) {
        const dt = [], dd = [];
        for (const c of cells) {
          const mt = mean(['ob', 'mm', 'tn'].map((e) => T(g.get(set[e] + '|' + c)))), md = mean(['ob', 'mm', 'tn'].map((e) => Dp(g.get(set[e] + '|' + c))));
          dt.push(100 * (T(g.get(set[el] + '|' + c)) / mt - 1)); dd.push(100 * (Dp(g.get(set[el] + '|' + c)) / md - 1));
        }
        score[el] = { t: mean(dt), d: mean(dd), score: -(mean(dt) + mean(dd)) };
      }
      const sc = Object.values(score).map((o) => o.score);
      out[v] = { ...score, spread: Math.max(...sc) - Math.min(...sc) };
      console.log('mm speed ×' + v, Object.entries(score).map(([e, o]) => e + ' ' + o.score.toFixed(1)).join('  '), ' spread', out[v].spread.toFixed(1));
    }
  } else {
    const keys = [...new Set(res.map((r) => r.k))];
    for (const k of keys) {
      let maxT = 0, maxL = 0;
      const per = {};
      for (const st of S.STAGES) {
        const rs = S.COMPS.map((c) => ({ c, ...summarize(g.get(k + '|' + st + '|' + c)) }));
        const mT = mean(rs.map((r) => r.tAll)), mL = mean(rs.map((r) => r.lossRawPct));
        for (const r of rs) { maxT = Math.max(maxT, Math.abs(100 * (r.tAll - mT) / mT)); maxL = Math.max(maxL, Math.abs(100 * (r.lossRawPct - mL) / mL)); }
        per[st] = { mT, mL, firstReady: mean(rs.map((r) => r.firstReady)), uses: mean(rs.map((r) => r.uses)) };
      }
      out[k] = { maxT, maxL, per };
      console.log(k.padEnd(6), 'goal1 time', maxT.toFixed(1) + '%', 'dmg', maxL.toFixed(1) + '%', '| s1', per.s1.mT.toFixed(1) + 's', 'first', per.s1.firstReady.toFixed(1) + 's', 'uses', per.s1.uses.toFixed(2), 'dmg', per.s1.mL.toFixed(1) + '%', '| s2', per.s2.mT.toFixed(1), 's3', per.s3.mT.toFixed(1));
    }
    // 対戦ごとの差（同じ種で small と比べる）：同じ時間で終わった割合と、時間の比の平均
    const by = new Map(res.filter((r) => r.k === 'small').map((r) => [r.stage + r.comp + r.seed, r]));
    if (by.size) for (const k of keys.filter((x) => x !== 'small')) {
      const pr = res.filter((r) => r.k === k).map((r) => [r.t, by.get(r.stage + r.comp + r.seed).t]);
      const same = pr.filter(([a, b]) => Math.abs(a - b) < 0.01).length / pr.length;
      const ratio = mean(pr.map(([a]) => a)) / mean(pr.map(([, b]) => b)) - 1;
      out[k].sameTime = same; out[k].timeVsSmall = ratio;
      console.log(k.padEnd(6), '同じ時間で終わった割合', (100 * same).toFixed(1) + '%', '時間（small と比べて）', (ratio >= 0 ? '+' : '') + (100 * ratio).toFixed(1) + '%');
    }
  }
  fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'results', 'big_' + mode + '_sum.json'), JSON.stringify(out, null, 1));
  console.log('battles', specs.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
main().catch((e) => { console.error(e); process.exit(1); });
