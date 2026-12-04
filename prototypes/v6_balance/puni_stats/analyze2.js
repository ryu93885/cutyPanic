// seven.js の結果をまとめる（typeall / attr / forms）
'use strict';
const fs = require('fs');
const { summarize } = require('../stats');
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const load = (f) => (fs.existsSync(__dirname + '/raw/' + f) ? require('./raw/' + f) : null);
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
const pc = (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
const cells = [];
for (const st of ['s1', 's2', 's3']) for (const c of ['a', 'b', 'c', 'd', 'e']) cells.push(st + '|' + c);
const T = (rs) => mean(rs.map((r) => r.t));
const Dp = (rs) => mean(rs.map((r) => r.lossRaw / r.teamMax));
const Draw = (rs) => mean(rs.map((r) => r.lossRaw));
const out = {};

// ① 型を全員に付けたとき（バランス型と比べる）
const ta = load('seven_typeall.json');
if (ta) {
  const g = group(ta, (r) => r.k + '|' + r.stage + '|' + r.comp);
  const types = [...new Set(ta.map((r) => r.k))];
  out.typeall = {};
  console.log('== 型を全員に付けたとき（バランス型と比べる。時間、受けたダメージ（HP に対する割合）、効き目＝両方の減り方の合計）');
  for (const k of types) {
    const dt = [], dd = [], dr = [], du = [];
    for (const c of cells) {
      const a = g.get(k + '|' + c), b = g.get('type|balance|' + c);
      dt.push(100 * (T(a) / T(b) - 1)); dd.push(100 * (Dp(a) / Dp(b) - 1)); dr.push(100 * (Draw(a) / Draw(b) - 1));
      du.push(100 * (mean(a.map((r) => r.uses)) / mean(b.map((r) => r.uses)) - 1));
    }
    const o = { t: mean(dt), d: mean(dd), raw: mean(dr), uses: mean(du), score: -(mean(dt) + mean(dd)) };
    out.typeall[k] = o;
    console.log(k.padEnd(14), 'time', pc(o.t).padStart(7), 'dmg/HP', pc(o.d).padStart(7), 'dmg', pc(o.raw).padStart(7), 'uses', pc(o.uses).padStart(7), 'score', o.score.toFixed(1));
  }
}

// ② 属性ごとのステータスの釣り合い（敵の属性なし、得意な属性のバフなし）
const at = load('seven_attr.json');
if (at) {
  const g = group(at, (r) => r.k + '|' + r.stage + '|' + r.comp);
  out.attr = {};
  console.log('== 属性（玉の外のぷにを全部同じ属性に。3つの平均と比べる）');
  for (const set of ['up', 'updown']) {
    const val = {};
    for (const el of ['ob', 'mm', 'tn']) val[el] = cells.map((c) => ({ t: T(g.get(set + '|' + el + '|' + c)), d: Dp(g.get(set + '|' + el + '|' + c)) }));
    const res = {};
    for (const el of ['ob', 'mm', 'tn']) {
      const dt = [], dd = [];
      cells.forEach((c, i) => {
        const mt = mean(['ob', 'mm', 'tn'].map((e) => val[e][i].t)), md = mean(['ob', 'mm', 'tn'].map((e) => val[e][i].d));
        dt.push(100 * (val[el][i].t / mt - 1)); dd.push(100 * (val[el][i].d / md - 1));
      });
      res[el] = { t: mean(dt), d: mean(dd), score: -(mean(dt) + mean(dd)) };
    }
    out.attr[set] = res;
    console.log(set.padEnd(7), Object.entries(res).map(([e, o]) => e + ': time ' + pc(o.t) + ' dmg/HP ' + pc(o.d) + ' score ' + o.score.toFixed(1)).join(' | '));
  }
}

// ③ 目標①③（5つの形）
const fo = load('seven_forms.json');
if (fo) {
  const g = group(fo, (r) => r.k + '|' + r.stage + '|' + r.comp);
  out.forms = {};
  console.log('== 目標①③');
  for (const k of [...new Set(fo.map((r) => r.k))]) {
    let maxT = 0, maxL = 0;
    const per = {};
    for (const st of ['s1', 's2', 's3']) {
      const rows = ['a', 'b', 'c', 'd', 'e'].map((c) => ({ c, ...summarize(g.get(k + '|' + st + '|' + c)) }));
      const mT = mean(rows.map((r) => r.tAll)), mL = mean(rows.map((r) => r.lossRawPct));
      for (const r of rows) { maxT = Math.max(maxT, Math.abs(100 * (r.tAll - mT) / mT)); maxL = Math.max(maxL, Math.abs(100 * (r.lossRawPct - mL) / mL)); }
      per[st] = { mT, mL, rows: rows.map((r) => ({ c: r.c, t: r.tAll, l: r.lossRawPct, dT: 100 * (r.tAll - mT) / mT, dL: 100 * (r.lossRawPct - mL) / mL, fr: r.firstReady, nr: r.noReady, uses: r.uses, hp: r.teamMax })) };
    }
    const s1 = per.s1.rows;
    const o = { maxT, maxL, s1T: mean(s1.map((r) => r.t)), s1FR: mean(s1.map((r) => r.fr)), s1U: mean(s1.map((r) => r.uses)), s1L: per.s1.mL, s2T: per.s2.mT, s3T: per.s3.mT, per };
    out.forms[k] = o;
    console.log(k.padEnd(6), 'goal1 time maxdev', o.maxT.toFixed(1) + '%', 'dmg maxdev', o.maxL.toFixed(1) + '%', '| s1', o.s1T.toFixed(1) + 's', 'first', o.s1FR.toFixed(1) + 's', 'uses', o.s1U.toFixed(2), 'dmg', o.s1L.toFixed(1) + '%', '| s2', o.s2T.toFixed(1), 's3', o.s3T.toFixed(1));
    for (const st of ['s1', 's2', 's3']) console.log('   ', st, per[st].rows.map((r) => r.c + ' ' + r.t.toFixed(0) + 's(' + (r.dT >= 0 ? '+' : '') + r.dT.toFixed(0) + ') ' + r.l.toFixed(0) + '%(' + (r.dL >= 0 ? '+' : '') + r.dL.toFixed(0) + ') hp' + r.hp.toFixed(0)).join(' | '));
  }
}
fs.writeFileSync(__dirname + '/results/seven_sum.json', JSON.stringify(out, null, 1));
