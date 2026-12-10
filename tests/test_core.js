/**
 * tests/test_core.js — Web アプリの計算コアの検証
 *
 *   1) 理論モーメント vs 完全列挙（free / non-free, 2〜4色）
 *   2) 置換モンテカルロ vs 理論値（8x8）
 *   3) Python 検証スクリプトのゴールデン値との一致
 *   4) 穴あきグリッド（誘導部分グラフ）の整合性
 *
 * 実行: node tests/test_core.js
 */
'use strict';

const path = require('path');
const JCGraph = require(path.join(__dirname, '..', 'app', 'src', 'weights.js'));
const JCStats = require(path.join(__dirname, '..', 'app', 'src', 'joincount.js'));
const MC = require(path.join(__dirname, '..', 'app', 'src', 'mc.js'));

let failures = 0;

function approx(a, b, tol = 1e-9) {
  return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
}

function report(ok, label, detail) {
  if (!ok) { failures++; console.log(`  FAIL  ${label} ${detail || ''}`); }
  else console.log(`  PASS  ${label}`);
}

/* ---------- 全列挙 ---------- */

// n 桁の k 進オドメータで全ラベル列を列挙し，counts に一致するものだけ集計
function enumerate(n, k, counts, fn) {
  const tally = new Array(k).fill(0);
  const labels = new Int32Array(n);
  const target = counts.join(',');
  const total = Math.pow(k, n);
  let visited = 0;
  for (let code = 0; code < total; code++) {
    let c = code;
    tally.fill(0);
    for (let i = 0; i < n; i++) {
      const v = c % k;
      c = (c - v) / k;
      labels[i] = v;
      tally[v]++;
    }
    if (tally.join(',') !== target) continue;
    visited++;
    fn(labels);
  }
  return visited;
}

function momentsOf(values) {
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  const v = values.reduce((a, b) => a + (b - m) * (b - m), 0) / values.length;
  return { mean: m, variance: v };
}

function exactNonFree(w, h, neigh, bd, counts) {
  const base = JCGraph.build(w, h, neigh, bd);
  const k = counts.length;
  const g = JCGraph.analysisGraph(base, Int32Array.from({ length: base.n }, () => 0));
  // 全セル割当済みなので base と一致
  const rr = Array.from({ length: k }, () => []);
  const rs = Array.from({ length: k }, () => new Array(k).fill(null));
  for (let r = 0; r < k; r++) for (let s = r + 1; s < k; s++) rs[r][s] = [];
  const same = [];

  enumerate(base.n, k, counts, (labels) => {
    const out = JCStats.countMatrix(labels, g.ea, g.eb, k);
    for (let r = 0; r < k; r++) rr[r].push(out.J[r * k + r]);
    for (let r = 0; r < k; r++)
      for (let s = r + 1; s < k; s++) rs[r][s].push(out.J[r * k + s]);
    same.push(out.same);
  });

  return { base: g, rr: rr.map(momentsOf), rs: rs.map(row => row.map(a => a ? momentsOf(a) : null)), same: momentsOf(same) };
}

function exactFree(w, h, neigh, bd, pi) {
  const base = JCGraph.build(w, h, neigh, bd);
  const k = pi.length;
  const g = base;
  const n = base.n;

  // 重み付き全列挙
  const rr = Array.from({ length: k }, () => ({ s1: 0, s2: 0 }));
  const rs = Array.from({ length: k }, () => new Array(k).fill(null));
  for (let r = 0; r < k; r++) for (let s = r + 1; s < k; s++) rs[r][s] = { s1: 0, s2: 0 };
  const same = { s1: 0, s2: 0 };

  const labels = new Int32Array(n);
  const total = Math.pow(k, n);

  for (let code = 0; code < total; code++) {
    let c = code, p = 1;
    for (let i = 0; i < n; i++) {
      const v = c % k;
      c = (c - v) / k;
      labels[i] = v;
      p *= pi[v];
    }
    if (p === 0) continue;
    const out = JCStats.countMatrix(labels, g.ea, g.eb, k);
    for (let r = 0; r < k; r++) {
      const x = out.J[r * k + r];
      rr[r].s1 += p * x; rr[r].s2 += p * x * x;
    }
    for (let r = 0; r < k; r++) {
      for (let s = r + 1; s < k; s++) {
        const x = out.J[r * k + s];
        rs[r][s].s1 += p * x; rs[r][s].s2 += p * x * x;
      }
    }
    same.s1 += p * out.same; same.s2 += p * out.same * out.same;
  }

  const mk = (o) => ({ mean: o.s1, variance: o.s2 - o.s1 * o.s1 });
  return {
    base: g,
    rr: rr.map(mk),
    rs: rs.map(row => row.map(a => a ? mk(a) : null)),
    same: mk(same)
  };
}

function compareTheory(label, got, want, tol = 1e-9) {
  let worst = 0;
  for (let r = 0; r < want.rr.length; r++) {
    worst = Math.max(worst, Math.abs(got.rr[r].mean - want.rr[r].mean));
    worst = Math.max(worst, Math.abs(got.rr[r].variance - want.rr[r].variance));
  }
  for (let r = 0; r < want.rs.length; r++) {
    for (let s = r + 1; s < want.rs.length; s++) {
      worst = Math.max(worst, Math.abs(got.rs[r][s].mean - want.rs[r][s].mean));
      worst = Math.max(worst, Math.abs(got.rs[r][s].variance - want.rs[r][s].variance));
    }
  }
  worst = Math.max(worst, Math.abs(got.same.mean - want.same.mean));
  worst = Math.max(worst, Math.abs(got.same.variance - want.same.variance));
  report(worst < tol, `${label} (max|err|=${worst.toExponential(2)})`);
  return worst < tol;
}

/* ---------- テスト本体 ---------- */

console.log('='.repeat(70));
console.log('1) free sampling: 理論式 vs 全列挙');
console.log('='.repeat(70));
const freeCases = [
  [2, 2, 'rook', 'fixed', [0.3, 0.7]],
  [3, 2, 'rook', 'fixed', [0.5, 0.5]],
  [3, 2, 'queen', 'torus', [0.2, 0.8]],
  [3, 3, 'rook', 'fixed', [0.2, 0.3, 0.5]],
  [3, 3, 'queen', 'fixed', [1 / 3, 1 / 3, 1 / 3]],
  [2, 3, 'rook', 'torus', [0.1, 0.2, 0.3, 0.4]]
];
freeCases.forEach(([w, h, nb, bd, pi]) => {
  const ex = exactFree(w, h, nb, bd, pi);
  const th = freeTheoryFromPi(ex.base, pi, ex.base.n);
  compareTheory(`${w}x${h} ${nb}/${bd} k=${pi.length}`, th, ex);
});

// counts ではなく π を直接渡す版（テスト用にローカル実装）
function freeTheoryFromPi(g, pi, n) {
  const k = pi.length, L = g.L, A1 = g.A1;
  const rr = pi.map(p => ({
    mean: L * p * p,
    variance: L * (p * p - p * p * p * p) + 2 * A1 * (p * p * p - p * p * p * p)
  }));
  const rs = Array.from({ length: k }, () => new Array(k).fill(null));
  for (let r = 0; r < k; r++) {
    for (let s = r + 1; s < k; s++) {
      const pr = pi[r], ps = pi[s], mu = 2 * pr * ps;
      rs[r][s] = {
        mean: L * mu,
        variance: L * (mu - mu * mu) + 2 * A1 * (pr * ps * (pr + ps) - mu * mu)
      };
    }
  }
  let s2 = 0, s3 = 0;
  for (const p of pi) { s2 += p * p; s3 += p * p * p; }
  return {
    rr, rs,
    same: { mean: L * s2, variance: L * (s2 - s2 * s2) + 2 * A1 * (s3 - s2 * s2) }
  };
}

console.log('\n' + '='.repeat(70));
console.log('2) non-free sampling: 理論式 vs 全列挙');
console.log('='.repeat(70));
const nfCases = [
  [2, 2, 'rook', 'fixed', [2, 2]],
  [3, 2, 'rook', 'fixed', [3, 3]],
  [2, 2, 'queen', 'fixed', [2, 1, 1]],
  [3, 3, 'rook', 'fixed', [4, 5]],
  [3, 3, 'queen', 'fixed', [3, 3, 3]],
  [2, 3, 'rook', 'torus', [2, 4]],
  [1, 5, 'rook', 'fixed', [2, 2, 1]],
  [2, 2, 'rook', 'fixed', [1, 2, 1]]
];
nfCases.forEach(([w, h, nb, bd, counts]) => {
  const ex = exactNonFree(w, h, nb, bd, counts);
  const th = JCStats.theory('nonfree', ex.base.n, ex.base, counts);
  compareTheory(`${w}x${h} ${nb}/${bd} N=[${counts}]`, th, ex);
});

console.log('\n' + '='.repeat(70));
console.log('3) モンテカルロ置換 vs 理論値（8x8 queen fixed, 5色）');
console.log('='.repeat(70));
{
  const base = JCGraph.build(8, 8, 'queen', 'fixed');
  const labels = new Int32Array(base.n);
  for (let i = 0; i < labels.length; i++) labels[i] = i % 5;
  const counts = JCGraph.colorCounts(labels, 5);
  const g = JCGraph.analysisGraph(base, labels);
  const th = JCStats.theory('nonfree', g.n, g, counts);
  const reps = 6000;
  ['same', 'rr', 'rs'].forEach((type, idx) => {
    const stat = type === 'same' ? { type: 'same' }
      : type === 'rr' ? { type: 'rr', r: 2 }
      : { type: 'rs', r: 1, s: 3 };
    const res = MC.run(labels, g, stat, reps, 2024, JCStats);
    const mom = type === 'same' ? th.same : type === 'rr' ? th.rr[2] : th.rs[1][3];
    const se = Math.sqrt(mom.variance / reps);
    const z = Math.abs(res.mean - mom.mean) / se;
    report(z < 4.5, `MC ${type}: theory=${mom.mean.toFixed(3)} mc=${res.mean.toFixed(3)} z=${z.toFixed(2)}`);
  });
}

console.log('\n' + '='.repeat(70));
console.log('4) Python 検証のゴールデン値（6x6 rook fixed, N=[18,18]）');
console.log('='.repeat(70));
{
  const base = JCGraph.build(6, 6, 'rook', 'fixed');
  report(base.L === 60, `L=60 (got ${base.L})`);
  report(base.A1 === 148, `A1=148 (got ${base.A1})`);
  report(base.A2 === 1622, `A2=1622 (got ${base.A2})`);
  const th = JCStats.theory('nonfree', 36, base, [18, 18]);
  report(approx(th.rr[0].mean, 14.5714285714), `E[J_BB]=14.5714 (got ${th.rr[0].mean})`);
  report(approx(th.rr[0].variance, 4.5929499072), `V[J_BB]=4.59295 (got ${th.rr[0].variance})`);
  report(approx(th.rs[0][1].mean, 30.8571428571), `E[J_BW]=30.8571 (got ${th.rs[0][1].mean})`);
  report(approx(th.rs[0][1].variance, 14.2575139147), `V[J_BW]=14.2575 (got ${th.rs[0][1].variance})`);
  report(approx(th.same.mean, 29.1428571429), `E[S]=29.1429 (got ${th.same.mean})`);
  report(approx(th.same.variance, 14.2575139147), `V[S]=14.2575 (got ${th.same.variance})`);
}

console.log('\n' + '='.repeat(70));
console.log('5) 穴あきグリッド（誘導部分グラフ）');
console.log('='.repeat(70));
{
  const base = JCGraph.build(3, 3, 'rook', 'fixed');
  const labels = Int32Array.from([0, 1, 0, 1, -1, 1, 0, 1, 0]);
  const g = JCGraph.analysisGraph(base, labels);
  // 中心セル(4)を除くと、中心に接する4本のエッジが消える
  report(base.L === 12, `base L=12 (got ${base.L})`);
  report(g.L === 8, `hole L=8 (got ${g.L})`);
  // 中心を除くと残り 8 セルはすべて次数 2 → A1 = 8*C(2,2) = 8
  report(g.A1 === 8, `hole A1=8 (got ${g.A1})`);
  report(g.A2 === 20, `hole A2=20 (got ${g.A2})`);
  const out = JCStats.countMatrix(labels, g.ea, g.eb, 2);
  // 残るエッジ: 角の4本 + 辺の4本 = 8
  report(out.L === 8, `count L=8 (got ${out.L})`);
  report(out.same + out.cross === 8, 'same+cross=L');
}

console.log('\n' + '='.repeat(70));
console.log('6) 縮退ケース');
console.log('='.repeat(70));
{
  const base = JCGraph.build(2, 2, 'rook', 'fixed');
  const th = JCStats.theory('nonfree', 4, base, [1, 3]);
  report(th.rr[0].variance === 0, 'N_r=1 → Var=0');
  const z = JCStats.zTest(0, 0, 0);
  report(z.degenerate === true, '分散0 → degenerate');
  const th2 = JCStats.theory('nonfree', 4, base, [0, 4]);
  report(th2.same.variance === 0 ? true : th2.same.variance < 1e-10, '単色 → Var[S]≈0');
}

console.log('\n' + '='.repeat(70));
console.log(failures === 0 ? '結果: すべて PASS' : `結果: ${failures} 件 FAIL`);
console.log('='.repeat(70));
process.exit(failures === 0 ? 0 : 1);
