/**
 * grid.js — 盤面（キャンバス）の描画とポインタ操作
 */
class Board {
  constructor(canvas, onCell) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onCell = onCell;
    this.model = null;
    this.cell = 20;
    this.dragging = false;
    this.lastCell = -1;

    const c = this.canvas;
    const toIndex = (ev) => {
      if (!this.model) return -1;
      const rect = c.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const col = Math.floor(x / this.cell);
      const row = Math.floor(y / this.cell);
      if (col < 0 || row < 0 || col >= this.model.w || row >= this.model.h) return -1;
      return row * this.model.w + col;
    };

    c.addEventListener('pointerdown', (ev) => {
      if (!this.model) return;
      ev.preventDefault();
      c.setPointerCapture(ev.pointerId);
      const i = toIndex(ev);
      this.dragging = true;
      this.lastCell = i;
      if (i >= 0) this.onCell(i, ev, 'down');
    });

    c.addEventListener('pointermove', (ev) => {
      if (!this.dragging || !this.model) return;
      if (this.model.tool !== 'paint' && this.model.tool !== 'erase') return;
      const i = toIndex(ev);
      if (i < 0 || i === this.lastCell) return;
      // 高速ドラッグでも隙間ができないよう線形補間
      const w = this.model.w;
      const r0 = Math.floor(this.lastCell / w), c0 = this.lastCell % w;
      const r1 = Math.floor(i / w), c1 = i % w;
      const steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
      for (let s = 1; s <= steps; s++) {
        const rr = Math.round(r0 + (r1 - r0) * s / steps);
        const cc = Math.round(c0 + (c1 - c0) * s / steps);
        this.onCell(rr * w + cc, ev, 'move');
      }
      this.lastCell = i;
    });

    const end = (ev) => {
      if (!this.dragging) return;
      this.dragging = false;
      this.lastCell = -1;
      if (this.onCell) this.onCell(-1, ev, 'up');
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  setModel(model) {
    this.model = model;
    this.layout();
    this.draw();
  }

  layout() {
    const m = this.model;
    if (!m) return;
    const wrap = this.canvas.parentElement;
    const availW = Math.max(200, wrap.clientWidth - 28);
    const availH = Math.min(window.innerHeight * 0.58, 520);
    let cell = Math.floor(Math.min(availW / m.w, availH / m.h));
    cell = Math.max(12, Math.min(cell, 54));

    const cw = cell * m.w;
    const chh = cell * m.h;
    const dpr = window.devicePixelRatio || 1;

    this.cell = cell;
    this.canvas.style.width = cw + 'px';
    this.canvas.style.height = chh + 'px';
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(chh * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = cw;
    this.height = chh;
  }

  draw() {
    const m = this.model;
    if (!m) return;
    const ctx = this.ctx;
    const cell = this.cell;
    const w = m.w, h = m.h;

    ctx.clearRect(0, 0, w * cell, h * cell);

    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const lbl = m.labels[r * w + c];
        if (lbl >= 0 && m.palette[lbl]) {
          ctx.fillStyle = m.palette[lbl].hex;
        } else {
          ctx.fillStyle = '#e8ecf2';
        }
        ctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }

    // 空セルの目印（薄い斜線）
    ctx.save();
    ctx.strokeStyle = 'rgba(100,116,139,.18)';
    ctx.lineWidth = 1;
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        if (m.labels[r * w + c] >= 0) continue;
        ctx.beginPath();
        ctx.moveTo(c * cell + 3, r * cell + cell - 3);
        ctx.lineTo(c * cell + cell - 3, r * cell + 3);
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(15,23,42,.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= w; c++) {
      ctx.moveTo(Math.round(c * cell) + .5, 0);
      ctx.lineTo(Math.round(c * cell) + .5, h * cell);
    }
    for (let r = 0; r <= h; r++) {
      ctx.moveTo(0, Math.round(r * cell) + .5);
      ctx.lineTo(w * cell, Math.round(r * cell) + .5);
    }
    ctx.stroke();

    this.drawHighlights();
  }

  drawHighlights() {
    const m = this.model;
    const hl = m.highlight;
    if (!hl) return;
    const layers = [];
    if (hl.pair) layers.push({ color: '#7c3aed', mode: 'pair' });
    if (hl.same) layers.push({ color: '#0891b2', mode: 'same' });
    if (hl.cross) layers.push({ color: '#dc2626', mode: 'cross' });
    if (layers.length === 0) return;

    const ctx = this.ctx;
    const cell = this.cell;
    const w = m.w;
    const ea = m.g.ea, eb = m.g.eb, labels = m.labels;

    const segs = [];
    for (let i = 0; i < ea.length; i++) {
      const a = ea[i], b = eb[i];
      const la = labels[a], lb = labels[b];
      if (la < 0 || lb < 0) continue;
      const isSame = la === lb;
      for (let li = 0; li < layers.length; li++) {
        const L = layers[li];
        let ok = false;
        if (L.mode === 'same') ok = isSame;
        else if (L.mode === 'cross') ok = !isSame;
        else if (L.mode === 'pair') {
          ok = (la === hl.pair.r && lb === hl.pair.s) ||
               (la === hl.pair.s && lb === hl.pair.r);
        }
        if (!ok) continue;
        segs.push({
          x1: (a % w + 0.5) * cell, y1: (Math.floor(a / w) + 0.5) * cell,
          x2: (b % w + 0.5) * cell, y2: (Math.floor(b / w) + 0.5) * cell,
          color: L.color
        });
      }
    }
    if (segs.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';

    // 背景のハロー（視認性向上）
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = Math.max(4, cell * 0.22);
    ctx.beginPath();
    for (const s of segs) { ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
    ctx.stroke();

    for (let li = 0; li < layers.length; li++) {
      ctx.strokeStyle = layers[li].color;
      ctx.lineWidth = Math.max(1.8, cell * 0.12);
      ctx.beginPath();
      for (const s of segs) {
        if (s.color !== layers[li].color) continue;
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
