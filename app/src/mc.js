/**
 * mc.js — モンテカルロ置換検定
 *
 * 各色のセル数を固定したまま，割当済みセルのラベルを一様ランダムに
 * 並べ替え（Fisher–Yates），統計量の帰無分布を経験的に構成する。
 * これが non-free sampling の厳密な条件付き分布に対応する。
 */
var JCMonteCarlo = (function () {
  'use strict';

  /** シード付き疑似乱数（mulberry32） */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * @param {Int32Array} labels ラベル（-1 は空セル）
   * @param {{ea:Int32Array,eb:Int32Array}} g 解析用グラフ
   * @param {object} stat {type:'same'|'cross'|'rr'|'rs', r?, s?}
   * @param {number} reps 反復回数
   * @param {number} seed 乱数シード
   * @param {object} JC 統計エンジン（countStat を使用）
   */
  function run(labels, g, stat, reps, seed, JC) {
    var n = labels.length;
    var idx = [];
    for (var i = 0; i < n; i++) if (labels[i] >= 0) idx.push(i);

    var work = Int32Array.from(labels);
    var values = new Float64Array(reps);
    var rnd = mulberry32(seed >>> 0);
    var m = idx.length;

    // 元の配置を復元できるよう、初期ラベルを保持
    var base = Int32Array.from(labels);

    for (var rep = 0; rep < reps; rep++) {
      // 復元してからシャッフル
      for (var q = 0; q < n; q++) work[q] = base[q];
      for (var a = m - 1; a > 0; a--) {
        var b = Math.floor(rnd() * (a + 1));
        var ia = idx[a], ib = idx[b];
        var tmp = work[ia]; work[ia] = work[ib]; work[ib] = tmp;
      }
      values[rep] = JC.countStat(work, g.ea, g.eb, stat);
    }

    var obs = JC.countStat(labels, g.ea, g.eb, stat);

    var sum = 0, min = Infinity, max = -Infinity;
    for (var v = 0; v < reps; v++) {
      var x = values[v];
      sum += x;
      if (x < min) min = x;
      if (x > max) max = x;
    }
    var mean = sum / reps;
    var ss = 0;
    for (var w = 0; w < reps; w++) {
      var d = values[w] - mean;
      ss += d * d;
    }
    var sd = Math.sqrt(ss / reps);

    return {
      values: values, obs: obs, reps: reps,
      mean: mean, sd: sd, min: min, max: max,
      stat: stat, seed: seed
    };
  }

  /** 経験的 p 値（観測値を含める +1 補正つき） */
  function pValues(res) {
    var values = res.values, obs = res.obs, mean = res.mean;
    var M = values.length;
    var ge = 0, le = 0, dev = 0;
    var d0 = Math.abs(obs - mean);
    for (var i = 0; i < M; i++) {
      var v = values[i];
      if (v >= obs) ge++;
      if (v <= obs) le++;
      if (Math.abs(v - mean) >= d0) dev++;
    }
    return {
      pgt: (ge + 1) / (M + 1),
      plt: (le + 1) / (M + 1),
      p2: Math.min(1, (dev + 1) / (M + 1))
    };
  }

  return { run: run, pValues: pValues, mulberry32: mulberry32 };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = JCMonteCarlo; }
