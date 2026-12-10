/**
 * joincount.js — 多値 Join-Count の計算エンジン
 *
 * 規約（レポート §2.3 と同一）:
 *   J_rr = # 両端がともに色 r のエッジ          （同色ジョイン）
 *   J_rs = # 両端が色 r と s のエッジ (r < s)   （異色ジョイン）
 *   L = Σ_r J_rr + Σ_{r<s} J_rs
 *
 * 理論モーメント（レポート §4、全列挙で検証済み）:
 *   L  : エッジ数
 *   A1 : 頂点を共有するエッジ対の数 = Σ_i C(k_i, 2)
 *   A2 : 互いに素なエッジ対の数     = C(L,2) - A1
 *
 *   free sampling（独立、P(color=r)=π_r）
 *     E[J_rr] = L π_r²
 *     V[J_rr] = L(π_r² - π_r⁴) + 2A1(π_r³ - π_r⁴)
 *     E[J_rs] = 2L π_r π_s
 *     V[J_rs] = L(2π_rπ_s - 4π_r²π_s²) + 2A1(π_rπ_s(π_r+π_s) - 4π_r²π_s²)
 *     E[S]    = L Σπ_r²
 *     V[S]    = L(Σπ_r² - (Σπ_r²)²) + 2A1(Σπ_r³ - (Σπ_r²)²)
 *
 *   non-free sampling（N_r 固定の置換モデル、(x)_j は下降階乗）
 *     m2=(N_r)_2/(n)_2, m3=(N_r)_3/(n)_3, m4=(N_r)_4/(n)_4
 *     E[J_rr] = L m2
 *     V[J_rr] = L(m2-m2²) + 2A1(m3-m2²) + 2A2(m4-m2²)
 *     ν = N_r N_s/(n)_2
 *     E[J_rs] = 2L ν
 *     V[J_rs] = L(2ν-4ν²) + 2A1(ν(N_r+N_s-2)/(n-2) - 4ν²) + 2A2(4(N_r)_2(N_s)_2/(n)_4 - 4ν²)
 *     E[S]    = L Σm2
 *     V[S]    = L(s2-s2²) + 2A1(s3-s2²) + 2A2(p4-s2²)
 *       ※ p4 = [Σ(N_r)_4 + Σ_{r≠s}(N_r)_2(N_s)_2] / (n)_4
 *          （置換モデルでは互いに素なエッジ対も独立でない点に注意）
 */
var JCStats = (function () {
  'use strict';

  var EPS = 1e-12;

  /* ---------------- 観測値のカウント ---------------- */

  /** k×k のジョイン行列を返す（flatten, row-major）。r>s は 0。 */
  function countMatrix(labels, ea, eb, k) {
    var J = new Float64Array(k * k);
    var same = 0;
    for (var i = 0; i < ea.length; i++) {
      var a = labels[ea[i]], b = labels[eb[i]];
      if (a < 0 || b < 0) continue;
      if (a === b) { J[a * k + a]++; same++; }
      else if (a < b) { J[a * k + b]++; }
      else { J[b * k + a]++; }
    }
    return { J: J, same: same, cross: ea.length - same, L: ea.length };
  }

  /** 単一の統計量を直接数える（モンテカルロ用・割当なし） */
  function countStat(labels, ea, eb, stat) {
    var i, a, b, v = 0;
    switch (stat.type) {
      case 'same':
        for (i = 0; i < ea.length; i++) {
          a = labels[ea[i]]; b = labels[eb[i]];
          if (a >= 0 && a === b) v++;
        }
        return v;
      case 'cross':
        for (i = 0; i < ea.length; i++) {
          a = labels[ea[i]]; b = labels[eb[i]];
          if (a >= 0 && b >= 0 && a !== b) v++;
        }
        return v;
      case 'rr':
        for (i = 0; i < ea.length; i++) {
          if (labels[ea[i]] === stat.r && labels[eb[i]] === stat.r) v++;
        }
        return v;
      case 'rs':
        var r = stat.r, s = stat.s;
        for (i = 0; i < ea.length; i++) {
          a = labels[ea[i]]; b = labels[eb[i]];
          if (a < 0 || b < 0) continue;
          if ((a === r && b === s) || (a === s && b === r)) v++;
        }
        return v;
      default:
        return NaN;
    }
  }

  /* ---------------- 理論モーメント ---------------- */

  function ff(a, j) {          // 下降階乗 (a)_j
    var r = 1;
    for (var i = 0; i < j; i++) r *= (a - i);
    return r;
  }

  /**
   * 理論モーメントを返す。
   * @param {'free'|'nonfree'} sampling
   * @param {number} n  割当済みセル数
   * @param {object} g  解析用グラフ（L, A1, A2 を使用）
   * @param {number[]} counts 各色のセル数
   */
  function theory(sampling, n, g, counts) {
    var k = counts.length;
    var L = g.L, A1 = g.A1, A2 = g.A2;
    var res = { k: k, rr: [], rs: [], same: null };

    for (var r = 0; r < k; r++) {
      res.rr.push({ mean: 0, variance: 0 });
      res.rs.push(new Array(k).fill(null));
    }
    res.same = { mean: 0, variance: 0 };

    if (n < 2) return res;   // 判定不能（全て分散0）

    if (sampling === 'free') {
      var pi = counts.map(function (c) { return c / n; });
      for (var i = 0; i < k; i++) {
        var p = pi[i], p2 = p * p, p3 = p2 * p, p4 = p2 * p2;
        res.rr[i] = {
          mean: L * p2,
          variance: L * (p2 - p4) + 2 * A1 * (p3 - p4)
        };
      }
      for (var a = 0; a < k; a++) {
        for (var b = a + 1; b < k; b++) {
          var pr = pi[a], ps = pi[b];
          var mu = 2 * pr * ps;
          var v = L * (mu - mu * mu)
                + 2 * A1 * (pr * ps * (pr + ps) - mu * mu);
          res.rs[a][b] = { mean: L * mu, variance: v };
        }
      }
      var s2 = 0, s3 = 0;
      for (var q = 0; q < k; q++) { s2 += pi[q] * pi[q]; s3 += pi[q] * pi[q] * pi[q]; }
      res.same = {
        mean: L * s2,
        variance: L * (s2 - s2 * s2) + 2 * A1 * (s3 - s2 * s2)
      };
      return res;
    }

    /* non-free（置換モデル） */
    var nn2 = ff(n, 2);
    var nn3 = n >= 3 ? ff(n, 3) : 0;
    var nn4 = n >= 4 ? ff(n, 4) : 0;

    var m2 = [], m3 = [], m4 = [];
    for (var c1 = 0; c1 < k; c1++) {
      m2.push(ff(counts[c1], 2) / nn2);
      m3.push(nn3 ? ff(counts[c1], 3) / nn3 : 0);
      m4.push(nn4 ? ff(counts[c1], 4) / nn4 : 0);
    }

    for (var t = 0; t < k; t++) {
      var M2 = m2[t], M3 = m3[t], M4 = m4[t];
      res.rr[t] = {
        mean: L * M2,
        variance: L * (M2 - M2 * M2) + 2 * A1 * (M3 - M2 * M2) + 2 * A2 * (M4 - M2 * M2)
      };
    }

    for (var u = 0; u < k; u++) {
      for (var w = u + 1; w < k; w++) {
        var Nr = counts[u], Ns = counts[w];
        var nu = Nr * Ns / nn2;
        var mu = 2 * nu;                                   // 1 エッジが異色 r-s である確率
        var shared = n > 2 ? nu * (Nr + Ns - 2) / (n - 2) : 0;
        var disjoint = nn4 ? 4 * ff(Nr, 2) * ff(Ns, 2) / nn4 : 0;
        var vv = L * (mu - mu * mu)
               + 2 * A1 * (shared - mu * mu)
               + 2 * A2 * (disjoint - mu * mu);
        res.rs[u][w] = { mean: L * mu, variance: vv };
      }
    }

    var S2 = 0, S3 = 0;
    for (var z = 0; z < k; z++) { S2 += m2[z]; S3 += m3[z]; }
    var p4same = 0;
    if (nn4) {
      var num = 0;
      for (var x = 0; x < k; x++) {
        num += ff(counts[x], 4);
        for (var y = 0; y < k; y++) {
          if (x !== y) num += ff(counts[x], 2) * ff(counts[y], 2);
        }
      }
      p4same = num / nn4;
    }
    res.same = {
      mean: L * S2,
      variance: L * (S2 - S2 * S2) + 2 * A1 * (S3 - S2 * S2) + 2 * A2 * (p4same - S2 * S2)
    };
    return res;
  }

  /* ---------------- 検定 ---------------- */

  /** 標準正規分布の CDF（Abramowitz-Stegun 7.1.26, 誤差 < 1.5e-7） */
  function erf(x) {
    var sign = x < 0 ? -1 : 1;
    x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t
              - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return sign * y;
  }
  function normCdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }

  /**
   * Z スコアと p 値を返す。分散が 0（縮退）なら degenerate=true。
   */
  function zTest(obs, mean, variance) {
    if (!(variance > 1e-10) || !isFinite(variance)) {
      return { degenerate: true, z: null, p2: null, pgt: null, plt: null };
    }
    var z = (obs - mean) / Math.sqrt(variance);
    var pgt = 1 - normCdf(z);
    var p2 = 2 * (1 - normCdf(Math.abs(z)));
    if (p2 > 1) p2 = 1;
    if (p2 < 0) p2 = 0;
    return { degenerate: false, z: z, p2: p2, pgt: pgt, plt: 1 - pgt };
  }

  /** 観測値・期待値・分散・検定をまとめて返す */
  function evaluate(obs, mom) {
    var t = zTest(obs, mom.mean, mom.variance);
    t.obs = obs;
    t.mean = mom.mean;
    t.variance = mom.variance;
    t.effect = mom.mean > 0 ? obs / mom.mean : null;   // 観測/期待
    return t;
  }

  /** p 値の表示用フォーマット */
  function fmtP(p) {
    if (p == null) return '—';
    if (p < 0.001) return '< 0.001';
    return p.toFixed(3);
  }

  return {
    countMatrix: countMatrix,
    countStat: countStat,
    theory: theory,
    zTest: zTest,
    evaluate: evaluate,
    normCdf: normCdf,
    fmtP: fmtP,
    EPS: EPS
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = JCStats; }
