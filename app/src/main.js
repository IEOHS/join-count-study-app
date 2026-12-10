/**
 * main.js — UI の組み立てとイベント処理
 */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ======================================================================
     状態
     ====================================================================== */

  const state = {
    w: 8, h: 8,
    neigh: 'rook',
    boundary: 'fixed',
    mode: 'binary',                 // 'binary' | 'multi'
    palette: [
      { name: '黒', hex: '#111827' },
      { name: '白', hex: '#f8fafc' }
    ],
    labels: new Int32Array(64),
    tool: 'paint',
    selected: 0,
    highlight: { same: false, cross: false, pair: null },
    matrixMode: 'count',
    sampling: 'nonfree',
    mc: null,
    mcStat: 'same',
    an: null,
    baseCache: Object.create(null)
  };

  let board = null;
  let rafId = 0;

  /* ======================================================================
     ユーティリティ
     ====================================================================== */

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function fmt(x, d) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    const n = Math.abs(x) >= 100 ? 0 : (d === undefined ? 2 : d);
    return x.toFixed(n);
  }

  function fmtSigned(x, d) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    return (x > 0 ? '+' : '') + fmt(x, d);
  }

  /** p 値の表示文字列（'p < 0.001' / 'p = 0.034'） */
  function pText(p) {
    if (p === null || p === undefined || !isFinite(p)) return 'p = —';
    if (p < 0.001) return 'p < 0.001';
    return 'p = ' + p.toFixed(3);
  }

  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function hslHex(h, s, l) {
    s /= 100; l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    const to = v => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
  }

  /* ======================================================================
     グラフ・解析
     ====================================================================== */

  function baseGraph() {
    const key = state.w + 'x' + state.h + '|' + state.neigh + '|' + state.boundary;
    let g = state.baseCache[key];
    if (!g) {
      g = JCGraph.build(state.w, state.h, state.neigh, state.boundary);
      state.baseCache[key] = g;
    }
    return g;
  }

  function analyze() {
    const base = baseGraph();
    const g = JCGraph.analysisGraph(base, state.labels);
    const countsFull = JCGraph.colorCounts(state.labels, state.palette.length);
    const active = [];
    countsFull.forEach((c, i) => { if (c > 0) active.push(i); });
    const countsA = active.map(i => countsFull[i]);
    const n = countsA.reduce((a, b) => a + b, 0);
    const theory = JCStats.theory(state.sampling, n, g, countsA);
    const cm = JCStats.countMatrix(state.labels, g.ea, g.eb, state.palette.length);
    return {
      base, g, countsFull, active, countsA, n, theory,
      J: cm.J, same: cm.same, cross: cm.cross, L: cm.L
    };
  }

  /* ======================================================================
     描画
     ====================================================================== */

  function scheduleRender() {
    if (rafId) return;
    // 予約済みフラグを先に立てる（requestAnimationFrame が同期実行される環境でも
    // 再描画が 1 回だけ確実に行われるようにするため）
    rafId = 1;
    requestAnimationFrame(() => {
      rafId = 0;
      renderAll();
    });
  }

  function renderAll() {
    const an = analyze();
    state.an = an;

    board.setModel({
      w: state.w, h: state.h,
      labels: state.labels,
      palette: state.palette,
      tool: state.tool,
      highlight: state.highlight,
      g: an.g
    });

    $('#board-chip').textContent =
      state.w + ' × ' + state.h + ' ・ ' +
      (state.neigh === 'rook' ? 'ルーク' : 'クイーン') + ' ・ ' +
      (state.boundary === 'fixed' ? '固定境界' : 'トーラス');

    renderPalette(an);
    renderVerdict(an);
    renderCards(an);
    renderColorTable(an);
    renderMatrix(an);
    renderMcOptions(an);
    renderMcResult();

    // 再描画でホバー対象が消えた場合はツールチップを隠す
    if (typeof JCTooltip !== 'undefined') JCTooltip.refresh();
  }

  function renderPalette(an) {
    const wrap = $('#palette');
    const vis = state.mode === 'binary' ? Math.min(2, state.palette.length) : state.palette.length;
    const counts = an ? an.countsFull : JCGraph.colorCounts(state.labels, state.palette.length);

    let html = '';
    for (let i = 0; i < vis; i++) {
      const p = state.palette[i];
      const active = i === state.selected ? ' active' : '';
      const cnt = counts[i] || 0;
      const share = an && an.n ? Math.round(100 * cnt / an.n) : 0;
      html += '<button class="swatch' + active + '" data-index="' + i + '" ' +
        'data-tip="' + esc(p.name) + '" ' +
        'data-tip-body="セル数 ' + cnt + '（' + share + '%）|ダブルクリックで名前を変更">' +
        '<span class="dot" style="background:' + p.hex + '"></span>' +
        '<span class="nm">' + esc(p.name) + '</span>' +
        '<span class="ct">' + (counts[i] || 0) + '</span>' +
        '</button>';
    }
    wrap.innerHTML = html;
    $('#palette-count').textContent = vis + ' / 20 色';
    $('#btn-add-color').disabled = state.mode === 'binary' || state.palette.length >= 20;
    $('#btn-remove-color').disabled = state.mode === 'binary' || state.palette.length <= 2;
  }

  function verdictOf(an) {
    const mom = an.theory.same;
    const t = JCStats.zTest(an.same, mom.mean, mom.variance);
    if (t.degenerate) {
      return {
        kind: 'none', icon: '–', title: '判定できません',
        sub: '各色 2 セル以上・2 色以上が必要です（分散が 0 のため検定できません）'
      };
    }
    const z = t.z;

    if (z >= 1.96) {
      return {
        kind: 'pos', icon: '▲', title: '正の空間自己相関（クラスタ型）',
        sub: '同色ジョインが期待より多い ・ Z = ' + fmtSigned(z) + ' ・ ' + pText(t.p2)
      };
    }
    if (z <= -1.96) {
      return {
        kind: 'neg', icon: '▼', title: '負の空間自己相関（分散型）',
        sub: '同色ジョインが期待より少ない ・ Z = ' + fmtSigned(z) + ' ・ ' + pText(t.p2)
      };
    }
    return {
      kind: 'none', icon: '＝', title: '空間的ランダムの範囲',
      sub: '偶然のばらつきの範囲内 ・ Z = ' + fmtSigned(z) + ' ・ ' + pText(t.p2)
    };
  }

  function renderVerdict(an) {
    const v = verdictOf(an);
    const el = $('#verdict');
    el.className = 'verdict ' + (v.kind === 'pos' ? 'pos' : v.kind === 'neg' ? 'neg' : '');
    $('#verdict-icon').textContent = v.icon;
    $('#verdict-title').textContent = v.title;
    $('#verdict-sub').textContent = v.sub;
  }

  function renderCards(an) {
    const mom = an.theory.same;
    const t = JCStats.zTest(an.same, mom.mean, mom.variance);
    const total = state.w * state.h;

    const cards = [
      {
        tip: 'card-cells', k: 'セル数', v: String(an.n),
        s: '/ ' + total + ' マス' + (an.n < total ? '（空 ' + (total - an.n) + '）' : '')
      },
      {
        tip: 'card-L', k: 'ジョイン L', v: String(an.g.L),
        s: (state.neigh === 'rook' ? 'ルーク' : 'クイーン') + '・' +
           (state.boundary === 'fixed' ? '固定' : 'トーラス')
      },
      {
        tip: 'card-same', k: '同色ジョイン', v: String(an.same),
        s: '期待 ' + fmt(mom.mean, 1) + ' ・ 異色 ' + an.cross
      },
      {
        tip: 'card-z', k: 'Z スコア', v: t.degenerate ? '—' : fmtSigned(t.z),
        s: t.degenerate ? '検定不能' : pText(t.p2),
        cls: t.degenerate ? '' : (t.z > 0 ? 'pos' : t.z < 0 ? 'neg' : '')
      }
    ];

    $('#cards').innerHTML = cards.map(c =>
      '<div class="card ' + (c.cls || '') + '" data-tip-key="' + c.tip + '">' +
      '<div class="k">' + c.k + '</div>' +
      '<div class="v">' + c.v + '</div>' +
      '<div class="s">' + c.s + '</div>' +
      '</div>'
    ).join('');

    $('#sampling-note').textContent = state.sampling === 'nonfree'
      ? '置換（non-free）モデル：各色のセル数を観測値に固定し、配置のみがランダムであると仮定しています。'
      : '自由（free）モデル：各セルが独立に色 r を確率 π_r でとると仮定（π_r は観測された構成比を使用）。';
  }

  function renderColorTable(an) {
    const tbody = $('#color-table tbody');
    if (an.active.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8"><span class="muted">まだ色が塗られていません</span></td></tr>';
      return;
    }

    let html = '';
    an.active.forEach((pi, pos) => {
      const p = state.palette[pi];
      const obs = an.J[pi * state.palette.length + pi];
      const mom = an.theory.rr[pos];
      const t = JCStats.zTest(obs, mom.mean, mom.variance);
      const ratio = mom.mean > 0 ? obs / mom.mean : null;
      const sig = !t.degenerate && t.p2 < 0.05 ? ' class="sig"' : '';

      html += '<tr' + sig + '>' +
        '<td><span class="color-cell"><span class="dot" style="background:' + p.hex +
        '"></span>' + esc(p.name) + '</span></td>' +
        '<td class="num">' + an.countsA[pos] +
          '<br><span class="dim">' + (an.n ? (100 * an.countsA[pos] / an.n).toFixed(0) : 0) + '%</span></td>' +
        '<td class="num"><strong>' + obs + '</strong></td>' +
        '<td class="num">' + fmt(mom.mean) + '</td>' +
        '<td class="num">' + fmt(mom.variance) + '</td>' +
        '<td class="num ' + (t.degenerate ? '' : (t.z > 0 ? 'z-pos' : t.z < 0 ? 'z-neg' : '')) + '">' +
          (t.degenerate ? '—' : fmtSigned(t.z)) + '</td>' +
        '<td class="num">' + (t.degenerate ? '—' : JCStats.fmtP(t.p2)) + '</td>' +
        '<td class="num">' + (ratio === null ? '—' : fmt(ratio)) + '</td>' +
        '</tr>';
    });
    tbody.innerHTML = html;
  }

  function renderMatrix(an) {
    const wrap = $('#matrix-wrap');
    const act = an.active;
    if (act.length === 0) {
      wrap.innerHTML = '<div class="empty-state">色が塗られていません</div>';
      return;
    }

    const kP = state.palette.length;
    const kA = act.length;
    const mode = state.matrixMode;
    const J = an.J;

    let maxObs = 1;
    for (let a = 0; a < kA; a++) {
      for (let b = a; b < kA; b++) {
        const v = J[act[a] * kP + act[b]];
        if (v > maxObs) maxObs = v;
      }
    }

    let html = '<table class="matrix"><thead><tr><th class="corner"></th>';
    act.forEach(pi => {
      html += '<th title="' + esc(state.palette[pi].name) + '">' +
        esc(state.palette[pi].name) + '</th>';
    });
    html += '</tr></thead><tbody>';

    for (let a = 0; a < kA; a++) {
      html += '<tr><th>' + esc(state.palette[act[a]].name) + '</th>';
      for (let b = 0; b < kA; b++) {
        if (b < a) { html += '<td class="empty"></td>'; continue; }
        const pi = act[a], pj = act[b];
        const obs = J[pi * kP + pj];
        const mom = a === b ? an.theory.rr[a] : an.theory.rs[a][b];
        const t = JCStats.zTest(obs, mom.mean, mom.variance);
        const selPair = state.highlight.pair &&
          ((state.highlight.pair.r === pi && state.highlight.pair.s === pj) ||
           (state.highlight.pair.r === pj && state.highlight.pair.s === pi));

        let bg = '#f8fafc', color = 'var(--ink)', text;

        if (mode === 'count') {
          const tt = obs / maxObs;
          bg = 'hsl(211 85% ' + (97 - 48 * tt) + '%)';
          color = tt > 0.58 ? '#fff' : 'var(--ink)';
          text = String(obs);
        } else {
          if (t.degenerate) {
            bg = '#f1f5f9'; color = 'var(--muted)'; text = '—';
          } else {
            const z = t.z;
            if (z > 0) {
              const s = Math.min(1, z / 3);
              bg = 'hsl(199 85% ' + (95 - 40 * s) + '%)';
              color = s > 0.6 ? '#fff' : 'var(--ink)';
            } else if (z < 0) {
              const s = Math.min(1, -z / 3);
              bg = 'hsl(0 78% ' + (95 - 40 * s) + '%)';
              color = s > 0.6 ? '#fff' : 'var(--ink)';
            } else {
              bg = '#f1f5f9';
            }
            text = fmtSigned(z, 1);
          }
        }

        html += '<td class="m' + (a === b ? ' diag' : ' offdiag') +
          (selPair ? ' sel-pair' : '') + '" data-r="' + pi + '" data-s="' + pj +
          '" data-tip="' + esc(state.palette[pi].name) + ' × ' +
          esc(state.palette[pj].name) + '" data-tip-body="観測 ' + obs +
          '|期待 ' + fmt(mom.mean) + '|Z ' +
          (t.degenerate ? '—（検定不能）' : fmtSigned(t.z) + '（' + pText(t.p2) + '）') + '" ' +
          'style="background:' + bg + ';color:' + color + '">' + text + '</td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table>';

    if (mode === 'z') {
      html += '<div class="matrix-legend">' +
        '<span>Z</span><span>−3</span>' +
        '<span class="grad" style="background:linear-gradient(90deg,hsl(0 78% 55%),hsl(0 78% 95%),#f1f5f9,hsl(199 85% 95%),hsl(199 85% 55%))"></span>' +
        '<span>+3</span>' +
        '<span style="margin-left:auto">青＝期待より多い（親和的）／赤＝期待より少ない（排他的）</span>' +
        '</div>';
    } else {
      html += '<div class="matrix-legend">' +
        '<span>少</span>' +
        '<span class="grad" style="background:linear-gradient(90deg,hsl(211 85% 97%),hsl(211 85% 49%))"></span>' +
        '<span>多</span>' +
        '<span style="margin-left:auto">セルをクリックで境界をハイライト</span>' +
        '</div>';
    }

    wrap.innerHTML = html;
  }

  /* ---------------- モンテカルロ ---------------- */

  function mcOptions(an) {
    const opts = [
      { v: 'same', label: '同色ジョイン合計' },
      { v: 'cross', label: '異色ジョイン合計' }
    ];
    const kP = state.palette.length;
    an.active.forEach((pi, a) => {
      if (an.countsA[a] >= 2) {
        opts.push({ v: 'rr:' + pi, label: state.palette[pi].name + ' の同色ジョイン' });
      }
    });
    const kA = an.active.length;
    for (let a = 0; a < kA; a++) {
      for (let b = a + 1; b < kA; b++) {
        const pi = an.active[a], pj = an.active[b];
        const obs = an.J[pi * kP + pj];
        const mom = an.theory.rs[a][b];
        if (obs > 0 || (mom && mom.mean >= 2)) {
          opts.push({
            v: 'rs:' + pi + ':' + pj,
            label: state.palette[pi].name + '–' + state.palette[pj].name + ' のジョイン'
          });
        }
      }
    }
    return opts;
  }

  function renderMcOptions(an) {
    const sel = $('#sel-mc-stat');
    const opts = mcOptions(an);
    const prev = sel.value || state.mcStat;
    let found = false;

    sel.innerHTML = opts.map(o => {
      if (o.v === prev) found = true;
      return '<option value="' + o.v + '">' + esc(o.label) + '</option>';
    }).join('');

    if (found) {
      sel.value = prev;
      state.mcStat = prev;
    } else {
      sel.value = 'same';
      state.mcStat = 'same';
    }
  }

  function parseStat(v) {
    if (v === 'same') return { type: 'same' };
    if (v === 'cross') return { type: 'cross' };
    const p = v.split(':');
    if (p[0] === 'rr') return { type: 'rr', r: +p[1] };
    if (p[0] === 'rs') return { type: 'rs', r: +p[1], s: +p[2] };
    return null;
  }

  function momFor(stat, an) {
    if (stat.type === 'same') return an.theory.same;
    if (stat.type === 'cross') {
      return {
        mean: an.g.L - an.theory.same.mean,
        variance: an.theory.same.variance
      };
    }
    const pa = an.active.indexOf(stat.r);
    if (stat.type === 'rr') return an.theory.rr[pa];
    const pb = an.active.indexOf(stat.s);
    if (pa < 0 || pb < 0) return null;
    return pa < pb ? an.theory.rs[pa][pb] : an.theory.rs[pb][pa];
  }

  function statLabel(v, an) {
    const o = mcOptions(an).find(x => x.v === v);
    return o ? o.label : v;
  }

  function renderMcResult() {
    const el = $('#mc-result');
    if (!state.mc) {
      el.innerHTML = '<div class="empty-state">' +
        '「シミュレーション実行」を押すと、帰無分布と観測値の位置を表示します。' +
        '</div>';
      return;
    }
    const mc = state.mc;
    const res = mc.res, pv = mc.pv, mom = mc.mom;
    const t = mom ? JCStats.zTest(res.obs, mom.mean, mom.variance) : null;

    el.innerHTML =
      '<div class="mc-chart-wrap" data-tip-key="mc-chart"><canvas id="mc-chart"></canvas></div>' +
      '<div class="mc-stats">' +
        card('観測値', String(res.obs), esc(mc.label), '', 'mc-obs') +
        card('帰無平均', fmt(res.mean), '標準偏差 ' + fmt(res.sd), '', 'mc-mean') +
        card('経験 p（両側）', JCStats.fmtP(pv.p2), '上側 ' + JCStats.fmtP(pv.pgt),
             pv.p2 < 0.05 ? 'pos' : '', 'mc-p') +
        card('正規近似 Z', t && !t.degenerate ? fmtSigned(t.z) : '—',
             t && !t.degenerate ? pText(t.p2) : '—', '', 'mc-z') +
      '</div>' +
      '<p class="mc-text">' +
        res.reps.toLocaleString() + ' 回の置換のうち、観測値以上は ' +
        Math.round(pv.pgt * (res.reps + 1) - 1) + ' 回、以下は ' +
        Math.round(pv.plt * (res.reps + 1) - 1) + ' 回でした。' +
        '（乱数シード ' + res.seed + '、' + Math.round(mc.ms) + ' ms）' +
      '</p>';

    const canvas = $('#mc-chart');
    if (canvas) JCCharts.drawHistogram(canvas, res, mom);
  }

  function card(k, v, s, cls, tip) {
    return '<div class="card ' + (cls || '') + '"' +
      (tip ? ' data-tip-key="' + tip + '"' : '') + '>' +
      '<div class="k">' + esc(k) + '</div>' +
      '<div class="v">' + esc(v) + '</div>' +
      '<div class="s">' + esc(s) + '</div>' +
      '</div>';
  }

  function invalidateMc() {
    state.mc = null;
  }

  function runMc() {
    const an = analyze();
    state.an = an;
    const stat = parseStat(state.mcStat);
    if (!stat) { toast('統計量を選択してください'); return; }

    const mom = momFor(stat, an);
    const reps = parseInt($('#sel-mc-reps').value, 10) || 999;

    if (an.n < 2) { toast('セルが足りません'); return; }

    const t0 = performance.now();
    const res = JCMonteCarlo.run(state.labels, an.g, stat, reps, 20240101, JCStats);
    const pv = JCMonteCarlo.pValues(res);
    const ms = performance.now() - t0;

    state.mc = {
      res, pv, mom, ms,
      label: statLabel(state.mcStat, an)
    };
    renderMcResult();
  }

  /* ======================================================================
     編集
     ====================================================================== */

  function setLabel(idx, value) {
    if (idx < 0 || idx >= state.labels.length) return;
    if (state.labels[idx] === value) return;
    state.labels[idx] = value;
    invalidateMc();
    scheduleRender();
  }

  function floodFill(start, color) {
    const w = state.w, h = state.h, L = state.labels;
    const from = L[start];
    if (from === color) return;
    const stack = [start];
    const seen = new Uint8Array(w * h);
    let changed = 0;
    while (stack.length) {
      const i = stack.pop();
      if (seen[i]) continue;
      seen[i] = 1;
      if (L[i] !== from) continue;
      L[i] = color;
      changed++;
      const r = Math.floor(i / w), c = i % w;
      if (r > 0) stack.push(i - w);
      if (r < h - 1) stack.push(i + w);
      if (c > 0) stack.push(i - 1);
      if (c < w - 1) stack.push(i + 1);
    }
    if (changed) { invalidateMc(); scheduleRender(); }
  }

  function onCell(idx, ev, phase) {
    if (idx < 0) return;
    const vis = state.mode === 'binary' ? Math.min(2, state.palette.length) : state.palette.length;

    if (state.tool === 'pick') {
      const v = state.labels[idx];
      if (v >= 0 && v < vis) {
        state.selected = v;
        renderPalette(state.an);
        toast('色「' + state.palette[v].name + '」を選択');
      }
      return;
    }

    if (state.tool === 'bucket') {
      if (phase !== 'down') return;
      floodFill(idx, Math.min(state.selected, vis - 1));
      return;
    }

    if (state.tool === 'erase') {
      setLabel(idx, -1);
      return;
    }

    setLabel(idx, Math.min(state.selected, vis - 1));
  }

  /* ======================================================================
     プリセット
     ====================================================================== */

  function ensurePalette(n) {
    while (state.palette.length < n && state.palette.length < 20) {
      let next = JCPalette.nextUnused(state.palette);
      if (!next) {
        next = {
          name: '色' + (state.palette.length + 1),
          hex: hslHex((state.palette.length * 137.508) % 360, 62, 54)
        };
      }
      state.palette.push(next);
    }
  }

  function setBinary(silent) {
    let merged = 0;
    for (let i = 0; i < state.labels.length; i++) {
      if (state.labels[i] >= 2) { state.labels[i] = 1; merged++; }
    }
    state.mode = 'binary';
    state.selected = Math.min(state.selected, 1);
    $('#sel-mode').value = 'binary';
    if (merged && !silent) toast('3色目以降の ' + merged + ' マスを白に統合しました');
    return merged;
  }

  function setMulti() {
    state.mode = 'multi';
    $('#sel-mode').value = 'multi';
    if (state.palette.length < 6) ensurePalette(6);
  }

  function fillPattern(fn) {
    for (let r = 0; r < state.h; r++) {
      for (let c = 0; c < state.w; c++) {
        state.labels[r * state.w + c] = fn(r, c);
      }
    }
  }

  function patchFill(indices, seed) {
    const w = state.w, h = state.h, k = indices.length;
    const rnd = JCMonteCarlo.mulberry32(seed || 7);
    const cols = Math.ceil(Math.sqrt(k));
    const rows = Math.ceil(k / cols);
    const seeds = [];
    for (let i = 0; i < k; i++) {
      const gr = Math.floor(i / cols), gc = i % cols;
      seeds.push({
        r: (gr + 0.5) * h / rows + (rnd() - 0.5) * (h / rows) * 0.55,
        c: (gc + 0.5) * w / cols + (rnd() - 0.5) * (w / cols) * 0.55
      });
    }
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const wob = 0.92 + 0.16 * Math.sin(r * 1.7 + c * 2.3);
        let best = 0, bestD = Infinity;
        for (let i = 0; i < k; i++) {
          const dr = r - seeds[i].r, dc = c - seeds[i].c;
          const d = (dr * dr + dc * dc) * wob;
          if (d < bestD) { bestD = d; best = i; }
        }
        state.labels[r * w + c] = indices[best];
      }
    }
  }

  function randomFill(k, seed) {
    const rnd = JCMonteCarlo.mulberry32(seed || 42);
    for (let i = 0; i < state.labels.length; i++) {
      state.labels[i] = Math.floor(rnd() * k);
    }
  }

  const PRESETS = [
    {
      id: 'cluster', name: 'クラスタ', desc: '左半分ずつ',
      run() {
        setBinary(true);
        fillPattern((r, c) => (c < state.w / 2 ? 0 : 1));
      }
    },
    {
      id: 'checker', name: 'チェッカー', desc: '市松模様',
      run() {
        setBinary(true);
        fillPattern((r, c) => (r + c) % 2);
      }
    },
    {
      id: 'random', name: 'ランダム', desc: '50/50 で無作為',
      run() {
        setBinary(true);
        randomFill(2, Date.now() & 0xffff);
      }
    },
    {
      id: 'stripe', name: '縞模様', desc: '横ストライプ',
      run() {
        setBinary(true);
        fillPattern(r => r % 2);
      }
    },
    {
      id: 'landuse', name: '土地利用風', desc: '5色のパッチ',
      run() {
        setMulti();
        ensurePalette(12);
        patchFill([4, 3, 10, 5, 11], 11);
      }
    },
    {
      id: 'multiCluster', name: '多色クラスタ', desc: '色ごとに固まる',
      run() {
        setMulti();
        ensurePalette(6);
        const k = Math.min(6, state.palette.length);
        const idx = [];
        for (let i = 0; i < k; i++) idx.push(i);
        patchFill(idx, 23);
      }
    },
    {
      id: 'multiChecker', name: '多色市松', desc: 'k色の周期的配置',
      run() {
        setMulti();
        ensurePalette(6);
        const k = Math.min(6, state.palette.length);
        const idx = [];
        for (let i = 0; i < k; i++) idx.push(i);
        fillPattern((r, c) => idx[(r + c) % k]);
      }
    },
    {
      id: 'multiRandom', name: '多色ランダム', desc: '全色を無作為',
      run() {
        setMulti();
        ensurePalette(6);
        randomFill(Math.min(6, state.palette.length), Date.now() & 0xffff);
      }
    }
  ];

  function applyPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    p.run();
    state.highlight.pair = null;
    document.querySelectorAll('#chk-same, #chk-cross').forEach(el => { el.checked = false; });
    state.highlight.same = false;
    state.highlight.cross = false;
    invalidateMc();
    renderAll();
    toast('「' + p.name + '」を適用しました');
  }

  /* ======================================================================
     イベント
     ====================================================================== */

  function bindEvents() {
    /* --- ツール --- */
    $$('.tool').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.tool').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.tool = btn.dataset.tool;
        const hints = {
          paint: 'クリックまたはドラッグで塗れます',
          bucket: '同じ色の連結した領域をまとめて塗ります',
          pick: 'クリックしたセルの色を選択します',
          erase: 'セルを空にします（解析から除外）'
        };
        $('#tool-hint').textContent = hints[state.tool] || '';
        board.draw();
      });
    });

    /* --- パレット --- */
    $('#palette').addEventListener('click', ev => {
      const btn = ev.target.closest('.swatch');
      if (!btn) return;
      state.selected = parseInt(btn.dataset.index, 10);
      if (!(state.selected >= 0)) state.selected = 0;
      renderPalette(state.an);
      if (state.tool === 'erase') {
        state.tool = 'paint';
        $$('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === 'paint'));
        $('#tool-hint').textContent = 'クリックまたはドラッグで塗れます';
      }
    });

    $('#palette').addEventListener('dblclick', ev => {
      const btn = ev.target.closest('.swatch');
      if (!btn) return;
      const i = parseInt(btn.dataset.index, 10);
      const name = prompt('色の名前', state.palette[i].name);
      if (name && name.trim()) {
        state.palette[i].name = name.trim().slice(0, 12);
        renderAll();
      }
    });

    $('#btn-add-color').addEventListener('click', () => {
      if (state.palette.length >= 20) { toast('20色が上限です'); return; }
      ensurePalette(state.palette.length + 1);
      state.selected = state.palette.length - 1;
      renderAll();
    });

    $('#btn-remove-color').addEventListener('click', () => {
      if (state.palette.length <= 2) { toast('最低2色は必要です'); return; }
      const i = state.selected;
      const used = JCGraph.colorCounts(state.labels, state.palette.length)[i] || 0;
      if (used > 0 && !confirm('「' + state.palette[i].name + '」の ' + used +
        ' マスを空にします。よろしいですか？')) return;
      state.palette.splice(i, 1);
      const L = state.labels;
      for (let j = 0; j < L.length; j++) {
        if (L[j] === i) L[j] = -1;
        else if (L[j] > i) L[j]--;
      }
      state.selected = Math.min(state.selected, state.palette.length - 1);
      invalidateMc();
      renderAll();
      toast('色を削除しました');
    });

    $('#btn-fill-20').addEventListener('click', () => {
      if (state.mode === 'binary') setMulti();
      ensurePalette(20);
      renderAll();
      toast('20色パレットを用意しました');
    });

    /* --- プリセット --- */
    const pw = $('#presets');
    pw.innerHTML = PRESETS.map(p =>
      '<button class="preset" data-preset="' + p.id + '" data-tip-key="preset-' + p.id + '">' +
      '<b>' + p.name + '</b><span>' + p.desc + '</span></button>'
    ).join('');
    pw.addEventListener('click', ev => {
      const btn = ev.target.closest('.preset');
      if (btn) applyPreset(btn.dataset.preset);
    });

    /* --- 設定 --- */
    $('#sel-size').addEventListener('change', ev => {
      const n = parseInt(ev.target.value, 10);
      const old = state.labels, ow = state.w, oh = state.h;
      const nl = new Int32Array(n * n).fill(-1);
      const mm = Math.min(n, ow), mh = Math.min(n, oh);
      for (let r = 0; r < mh; r++) {
        for (let c = 0; c < mm; c++) nl[r * n + c] = old[r * ow + c];
      }
      state.w = n; state.h = n; state.labels = nl;
      invalidateMc();
      renderAll();
    });

    $('#sel-neigh').addEventListener('change', ev => {
      state.neigh = ev.target.value;
      invalidateMc();
      renderAll();
    });

    $('#sel-boundary').addEventListener('change', ev => {
      state.boundary = ev.target.value;
      invalidateMc();
      renderAll();
    });

    $('#sel-mode').addEventListener('change', ev => {
      if (ev.target.value === 'binary') {
        const counts = JCGraph.colorCounts(state.labels, state.palette.length);
        let extra = 0;
        for (let i = 2; i < counts.length; i++) extra += counts[i];
        if (extra > 0 && !confirm('2色モードにすると、3色目以降の ' + extra +
          ' マスは白に統合されます。よろしいですか？')) {
          ev.target.value = 'multi';
          return;
        }
        setBinary();
      } else {
        setMulti();
      }
      invalidateMc();
      renderAll();
    });

    /* --- サンプリングモデル --- */
    $('#seg-sampling').addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      $$('#seg-sampling button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.sampling = btn.dataset.sampling;
      invalidateMc();
      renderAll();
    });

    /* --- 行列 --- */
    $('#seg-matrix').addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      $$('#seg-matrix button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.matrixMode = btn.dataset.matrix;
      renderMatrix(state.an);
    });

    $('#matrix-wrap').addEventListener('click', ev => {
      const td = ev.target.closest('td.m');
      if (!td) return;
      const r = parseInt(td.dataset.r, 10);
      const s = parseInt(td.dataset.s, 10);
      const cur = state.highlight.pair;
      if (cur && cur.r === r && cur.s === s) {
        state.highlight.pair = null;
        toast('ハイライトを解除しました');
      } else {
        state.highlight.pair = { r, s };
        toast(state.palette[r].name + ' × ' + state.palette[s].name + ' の境界を表示');
      }
      renderAll();
    });

    /* --- ハイライト --- */
    $('#chk-same').addEventListener('change', ev => {
      state.highlight.same = ev.target.checked;
      board.draw();
    });
    $('#chk-cross').addEventListener('change', ev => {
      state.highlight.cross = ev.target.checked;
      board.draw();
    });

    /* --- モンテカルロ --- */
    $('#sel-mc-stat').addEventListener('change', ev => {
      state.mcStat = ev.target.value;
      invalidateMc();
      renderMcResult();
    });
    $('#btn-mc').addEventListener('click', runMc);

    /* --- ヘルプ --- */
    $('#btn-help').addEventListener('click', () => $('#help-dialog').showModal());
    $('#btn-help-close').addEventListener('click', () => $('#help-dialog').close());

    /* --- リサイズ --- */
    let rt = 0;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        if (!board) return;
        board.layout();
        board.draw();
        if (state.mc) {
          const c = $('#mc-chart');
          if (c) JCCharts.drawHistogram(c, state.mc.res, state.mc.mom);
        }
      }, 120);
    });
  }

  /* ======================================================================
     初期化
     ====================================================================== */

  function init() {
    board = new Board($('#board'), onCell);
    bindEvents();
    if (typeof JCTooltip !== 'undefined') JCTooltip.init();

    // 初期表示はクラスタ配置（左半分）
    state.mode = 'binary';
    $('#sel-mode').value = 'binary';
    fillPattern((r, c) => (c < state.w / 2 ? 0 : 1));

    renderAll();
  }

  init();
})();
