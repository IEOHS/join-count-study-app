/**
 * charts.js — 帰無分布ヒストグラムの描画（Canvas）
 */
var JCCharts = (function () {
  'use strict';

  function normPdf(x, mean, sd) {
    var z = (x - mean) / sd;
    return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
  }

  function niceTicks(lo, hi, n) {
    var span = hi - lo;
    if (span <= 0) return [lo];
    var step = span / n;
    var mag = Math.pow(10, Math.floor(Math.log10(step)));
    var norm = step / mag;
    var mult = norm >= 5 ? 5 : norm >= 2 ? 2 : 1;
    step = mult * mag;
    var out = [];
    var start = Math.ceil(lo / step) * step;
    for (var v = start; v <= hi + 1e-9; v += step) out.push(v);
    return out;
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} res  MonteCarlo.run() の戻り値
   * @param {object|null} mom 理論モーメント {mean, variance}（null なら曲線なし）
   */
  function drawHistogram(canvas, res, mom) {
    var wrap = canvas.parentElement;
    var cssW = Math.max(280, wrap.clientWidth);
    var cssH = 224;
    var dpr = window.devicePixelRatio || 1;

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = '100%';
    canvas.style.height = cssH + 'px';

    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var values = res.values;
    var M = values.length;
    var sd = mom && mom.variance > 0 ? Math.sqrt(mom.variance) : 0;
    var mean = mom ? mom.mean : res.mean;

    // ---- 表示範囲 ----
    var lo = res.min, hi = res.max;
    if (sd > 0) {
      lo = Math.min(lo, mean - 3.3 * sd);
      hi = Math.max(hi, mean + 3.3 * sd);
    }
    if (!(hi > lo)) { lo -= 0.5; hi += 0.5; }

    var isInt = Number.isInteger(res.min) && Number.isInteger(res.max) &&
                (res.max - res.min) <= 40;
    var x0, binW, nb;
    if (isInt) {
      x0 = Math.floor(lo);
      binW = 1;
      nb = Math.max(1, Math.ceil(hi) - x0 + 1);
    } else {
      x0 = lo;
      nb = Math.max(12, Math.min(36, Math.round(Math.sqrt(M))));
      binW = (hi - lo) / nb;
    }

    var counts = new Array(nb).fill(0);
    for (var i = 0; i < M; i++) {
      var k = Math.floor((values[i] - x0) / binW);
      if (k < 0) k = 0;
      if (k >= nb) k = nb - 1;
      counts[k]++;
    }

    var maxCount = 0;
    for (var j = 0; j < nb; j++) if (counts[j] > maxCount) maxCount = counts[j];

    var normalPeak = 0;
    if (sd > 0) normalPeak = M * binW * normPdf(mean, mean, sd);

    var yMax = Math.max(maxCount, normalPeak, 1) * 1.12;

    // ---- レイアウト ----
    var L = 42, R = 14, T = 14, B = 28;
    var W = cssW - L - R;
    var H = cssH - T - B;

    function px(x) { return L + (x - x0) / (nb * binW) * W; }
    function py(v) { return T + H - (v / yMax) * H; }

    // ---- グリッド ----
    ctx.save();
    ctx.strokeStyle = 'rgba(148,163,184,.28)';
    ctx.lineWidth = 1;
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    var yTicks = niceTicks(0, yMax, 3);
    for (var t = 0; t < yTicks.length; t++) {
      var yv = yTicks[t];
      var yy = Math.round(py(yv)) + .5;
      ctx.beginPath();
      ctx.moveTo(L, yy);
      ctx.lineTo(L + W, yy);
      ctx.stroke();
      ctx.fillText(Math.round(yv).toLocaleString(), L - 6, yy);
    }
    ctx.restore();

    // ---- 棒 ----
    var slot = W / nb;
    var barW = Math.max(1, slot - (slot > 4 ? 1.5 : 0.5));
    var obs = res.obs;
    var upperTail = obs >= mean;

    for (var b = 0; b < nb; b++) {
      if (counts[b] === 0) continue;
      var xc = x0 + (b + 0.5) * binW;
      var inTail = upperTail ? (xc >= obs) : (xc <= obs);
      var x = L + b * slot;
      var yTop = py(counts[b]);
      var hgt = T + H - yTop;

      ctx.fillStyle = inTail ? '#fca5a5' : '#bfdbfe';
      ctx.fillRect(x + (slot - barW) / 2, yTop, barW, hgt);

      ctx.strokeStyle = inTail ? '#ef4444' : '#93c5fd';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + (slot - barW) / 2 + .5, yTop + .5, barW - 1, Math.max(0, hgt - 1));
    }

    // ---- 正規近似曲線 ----
    if (sd > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(L, T, W, H);
      ctx.clip();
      ctx.beginPath();
      var steps = 240;
      for (var s = 0; s <= steps; s++) {
        var xv = x0 + (nb * binW) * s / steps;
        var yv2 = M * binW * normPdf(xv, mean, sd);
        var XX = px(xv), YY = py(yv2);
        if (s === 0) ctx.moveTo(XX, YY); else ctx.lineTo(XX, YY);
      }
      ctx.strokeStyle = 'rgba(37,99,235,.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // ---- 軸 ----
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, T + H + .5);
    ctx.lineTo(L + W, T + H + .5);
    ctx.stroke();

    ctx.save();
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    var xTicks = niceTicks(x0, x0 + nb * binW, 4);
    for (var q = 0; q < xTicks.length; q++) {
      var gx = px(xTicks[q]);
      if (gx < L + 4 || gx > L + W - 4) continue;
      var label = Math.abs(xTicks[q] - Math.round(xTicks[q])) < 1e-9
        ? String(Math.round(xTicks[q]))
        : xTicks[q].toFixed(1);
      ctx.fillText(label, gx, T + H + 7);
    }
    ctx.restore();

    // ---- 観測値の線 ----
    var ox = px(obs);
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox, T);
    ctx.lineTo(ox, T + H);
    ctx.stroke();
    ctx.restore();

    // 観測値ラベル
    var text = '観測 ' + fmtNum(obs);
    ctx.save();
    ctx.font = '600 10.5px system-ui, sans-serif';
    var tw = ctx.measureText(text).width;
    var lx = Math.min(Math.max(ox + 6, L + 2), L + W - tw - 8);
    var ly = T + 2;
    ctx.fillStyle = 'rgba(220,38,38,.92)';
    roundRect(ctx, lx, ly, tw + 8, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, lx + 4, ly + 8.5);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fmtNum(v) {
    if (Number.isInteger(v)) return String(v);
    return v.toFixed(1);
  }

  return { drawHistogram: drawHistogram };
})();
