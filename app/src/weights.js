/**
 * weights.js — 空間近傍（隣接グラフ）の構築と、解析用サブグラフの生成
 *
 * 隣接定義:
 *   rook  : 上下左右の4方向
 *   queen : 上下左右＋斜め4方向（8方向）
 * 境界条件:
 *   fixed : 端では隣接が減る（現実の地図）
 *   torus : 上下左右がつながる（周期境界）
 *
 * 空セル（label = -1）はエッジから除外する。そのため解析用グラフは
 * 「割当済みセルだけからなる誘導部分グラフ」になる。
 */
var JCGraph = (function () {
  'use strict';

  var DIRS = {
    rook: [[1, 0], [0, 1]],
    queen: [[1, 0], [0, 1], [1, 1], [1, -1]]
  };

  /**
   * グリッドの隣接グラフを構築する。
   * @returns {{w:number,h:number,n:number,ea:Int32Array,eb:Int32Array,L:number,
   *            deg:Int32Array,A1:number,A2:number}}
   */
  function build(w, h, neigh, boundary) {
    var n = w * h;
    var dirs = DIRS[neigh] || DIRS.rook;
    var seen = new Set();
    var ea = [], eb = [];

    for (var r = 0; r < h; r++) {
      for (var c = 0; c < w; c++) {
        for (var d = 0; d < dirs.length; d++) {
          var rr = r + dirs[d][0];
          var cc = c + dirs[d][1];
          if (boundary === 'torus') {
            rr = ((rr % h) + h) % h;
            cc = ((cc % w) + w) % w;
          }
          if (rr < 0 || rr >= h || cc < 0 || cc >= w) continue;
          var a = r * w + c;
          var b = rr * w + cc;
          if (a === b) continue;
          if (a > b) { var t = a; a = b; b = t; }
          var key = a * n + b;
          if (seen.has(key)) continue;
          seen.add(key);
          ea.push(a);
          eb.push(b);
        }
      }
    }

    var g = {
      w: w, h: h, n: n,
      ea: Int32Array.from(ea),
      eb: Int32Array.from(eb),
      L: ea.length,
      deg: null, A1: 0, A2: 0
    };
    finish(g, g.ea, g.eb);
    return g;
  }

  /** 次数・A1・A2 を計算してグラフに書き込む */
  function finish(g, ea, eb) {
    var n = g.n;
    var deg = new Int32Array(n);
    for (var i = 0; i < ea.length; i++) {
      deg[ea[i]]++;
      deg[eb[i]]++;
    }
    var A1 = 0;
    for (var v = 0; v < n; v++) A1 += deg[v] * (deg[v] - 1) / 2;
    var L = ea.length;
    g.deg = deg;
    g.L = L;
    g.ea = ea;
    g.eb = eb;
    g.A1 = A1;
    g.A2 = L * (L - 1) / 2 - A1;
    return g;
  }

  /**
   * 割当済みセル（label >= 0）だけからなる誘導部分グラフを作る。
   * 空セルに接するエッジは数えない。
   */
  function analysisGraph(base, labels) {
    var ea = [], eb = [];
    var bea = base.ea, beb = base.eb;
    for (var i = 0; i < bea.length; i++) {
      var a = bea[i], b = beb[i];
      if (labels[a] >= 0 && labels[b] >= 0) {
        ea.push(a);
        eb.push(b);
      }
    }
    var g = { w: base.w, h: base.h, n: base.n, ea: null, eb: null, L: 0, deg: null, A1: 0, A2: 0 };
    return finish(g, Int32Array.from(ea), Int32Array.from(eb));
  }

  /** 割当済みセル数 */
  function assignedCount(labels) {
    var c = 0;
    for (var i = 0; i < labels.length; i++) if (labels[i] >= 0) c++;
    return c;
  }

  /** 各ラベルのセル数（k 色ぶんの配列） */
  function colorCounts(labels, k) {
    var out = new Array(k).fill(0);
    for (var i = 0; i < labels.length; i++) {
      var l = labels[i];
      if (l >= 0 && l < k) out[l]++;
    }
    return out;
  }

  return {
    build: build,
    analysisGraph: analysisGraph,
    assignedCount: assignedCount,
    colorCounts: colorCounts
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = JCGraph; }
