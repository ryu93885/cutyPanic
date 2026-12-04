// probe.js の結果をまとめる。node analyze.js sens.json（sens2.json も同じ）… 基準（base）と比べる。node analyze.js base.json … 当たった強さの分布
'use strict';
const fs = require('fs');
const file = process.argv[2] || 'sens.json';
const rows = require('./raw/' + file);
if (file === 'base.json') {
  const imp = rows.flatMap((x) => (x.diag ? x.diag.imp : [])).sort((a, b) => a - b);
  const q = (p) => imp[Math.min(imp.length - 1, Math.floor(imp.length * p))];
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const mf = (f) => imp.reduce((s, i) => s + f(i), 0) / imp.length;
  // 今の式：当たった速さ÷300（0.4〜2.5）。案：÷400（0.3〜3.5）
  const o = { n: imp.length, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), capNow: imp.filter((i) => i >= 750).length / imp.length, capNew: imp.filter((i) => i >= 1400).length / imp.length, meanNow: mf((i) => cl(i / 300, 0.4, 2.5)), meanNew: mf((i) => cl(i / 400, 0.3, 3.5)) };
  console.log(o);
  fs.writeFileSync(__dirname + '/results/impacts.json', JSON.stringify(o, null, 1));
  process.exit(0);
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const by = new Map();
for (const r of rows) {
  const key = r.k + '|' + r.stage + '|' + r.comp;
  if (!by.has(key)) by.set(key, []);
  by.get(key).push(r);
}
const ks = [...new Set(rows.map((r) => r.k))];
const cells = [...new Set(rows.map((r) => r.stage + '|' + r.comp))];
const metric = {
  t: (rs) => mean(rs.map((r) => r.t)),
  dmg: (rs) => mean(rs.map((r) => r.lossRaw)),
  uses: (rs) => mean(rs.map((r) => r.uses)),
  cps: (rs) => mean(rs.map((r) => r.count / Math.max(1, r.t))),
  ev: (rs) => mean(rs.map((r) => (r.events ? Object.values(r.events).reduce((a, b) => a + b, 0) : 0))),
  down: (rs) => mean(rs.map((r) => (r.downAt !== null ? 1 : 0))),
};
const out = {};
for (const k of ks) {
  const o = {};
  for (const [m, f] of Object.entries(metric)) {
    const rel = [];
    for (const c of cells) {
      const a = by.get(k + '|' + c), b = by.get('base|' + c);
      if (!a || !b) continue;
      const fb = f(b);
      rel.push(m === 'down' ? f(a) - fb : fb ? f(a) / fb - 1 : 0);
    }
    o[m] = mean(rel);
  }
  // 形ごと（時間）
  o.byComp = {};
  for (const comp of ['a', 'b', 'c', 'd', 'e']) {
    const rel = [], reld = [];
    for (const stage of ['s1', 's2', 's3']) {
      const a = by.get(k + '|' + stage + '|' + comp), b = by.get('base|' + stage + '|' + comp);
      if (!a || !b) continue;
      rel.push(metric.t(a) / metric.t(b) - 1); reld.push(metric.dmg(a) / metric.dmg(b) - 1);
    }
    if (rel.length) o.byComp[comp] = [Math.round(mean(rel) * 1000) / 10, Math.round(mean(reld) * 1000) / 10];
  }
  out[k] = o;
}
const pc = (v) => (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
const base = ks.includes('base') ? by : null;
// 基準の絶対値
const bt = mean(cells.map((c) => metric.t(by.get('base|' + c)))), bd = mean(cells.map((c) => metric.dmg(by.get('base|' + c))));
console.log(file, 'base: time', bt.toFixed(1), 's, damage', bd.toFixed(0), 'down', mean(cells.map((c) => metric.down(by.get('base|' + c)))).toFixed(3));
for (const k of ks) {
  if (k === 'base') continue;
  const o = out[k];
  console.log(k.padEnd(12), 'time', pc(o.t).padStart(7), 'dmg', pc(o.dmg).padStart(7), 'uses', pc(o.uses).padStart(7), 'cps', pc(o.cps).padStart(7), 'events', pc(o.ev).padStart(7), 'down', (o.down >= 0 ? '+' : '') + (o.down * 100).toFixed(1) + 'pt', JSON.stringify(o.byComp));
}
fs.writeFileSync(__dirname + '/results/' + file.replace('.json', '_sum.json'), JSON.stringify(out, null, 1));
