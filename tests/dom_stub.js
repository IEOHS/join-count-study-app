/**
 * tests/dom_stub.js — アプリを Node 上で走らせるための最小 DOM スタブ
 *
 * 目的: ブラウザなしで main.js の描画・イベント処理を実行し、
 *       実行時エラーと計算結果の整合性を検証する。
 */
'use strict';

const CTX_METHODS = [
  'setTransform', 'clearRect', 'fillRect', 'strokeRect', 'beginPath', 'moveTo',
  'lineTo', 'stroke', 'fill', 'save', 'restore', 'arcTo', 'closePath', 'rect',
  'clip', 'fillText', 'setLineDash', 'translate', 'scale', 'arc', 'quadraticCurveTo',
  'bezierCurveTo', 'drawImage', 'createLinearGradient'
];

function makeCtx() {
  const ctx = {};
  CTX_METHODS.forEach(m => { ctx[m] = function () { return m === 'createLinearGradient' ? { addColorStop() {} } : undefined; }; });
  ctx.measureText = () => ({ width: 40 });
  return ctx;
}

const SHARED_CTX = makeCtx();

class ClassList {
  constructor(el) { this.el = el; }
  _list() { return this.el.className.split(/\s+/).filter(Boolean); }
  _set(list) { this.el.className = list.join(' '); }
  add(...c) { const l = this._list(); c.forEach(x => { if (!l.includes(x)) l.push(x); }); this._set(l); }
  remove(...c) { this._set(this._list().filter(x => !c.includes(x))); }
  toggle(c, force) {
    const has = this.contains(c);
    const on = force === undefined ? !has : !!force;
    if (on) this.add(c); else this.remove(c);
    return on;
  }
  contains(c) { return this._list().includes(c); }
}

class El {
  constructor(tag, id) {
    this.tagName = (tag || 'div').toUpperCase();
    this.id = id || '';
    this.className = '';
    this.classList = new ClassList(this);
    this._text = '';
    this._html = '';
    this.children = [];
    this._kids = [];
    this.parentElement = null;
    this.style = {};
    this.dataset = {};
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.open = false;
    this._listeners = Object.create(null);
    this.width = 0;
    this.height = 0;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
    this.isConnected = true;
    this._attrs = Object.create(null);
    this.clientWidth = 900;
    this.clientHeight = 600;
    this._rect = { left: 0, top: 0, width: 400, height: 400 };
  }

  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }

  get innerHTML() { return this._html; }
  set innerHTML(v) {
    this._html = String(v);
    this._kids = [];
    // 生成された要素のうち id を持つものを登録（#mc-chart など）
    const re = /<(\w+)[^>]*\bid="([^"]+)"/g;
    let m;
    while ((m = re.exec(this._html))) {
      const child = register(m[2], m[1]);
      child.parentElement = this;
      this._kids.push(child);
    }
  }

  addEventListener(type, fn) {
    (this._listeners[type] || (this._listeners[type] = [])).push(fn);
  }
  dispatch(type, ev) {
    const list = this._listeners[type] || [];
    list.forEach(fn => fn(ev));
  }
  closest(sel) {
    let node = this;
    while (node) {
      if (matches(node, sel)) return node;
      node = node.parentElement;
    }
    return null;
  }
  appendChild(c) {
    this.children.push(c);
    c.parentElement = this;
    if (c.id && !REG.has(c.id)) REG.set(c.id, c);
    return c;
  }
  getAttribute(n) { return this._attrs[n] === undefined ? null : this._attrs[n]; }
  setAttribute(n, v) { this._attrs[n] = String(v); }
  removeAttribute(n) { delete this._attrs[n]; }
  contains(el) { return el === this; }
  querySelector(sel) { return query(sel, this); }
  querySelectorAll(sel) { return queryAll(sel, this); }
  getBoundingClientRect() { return this._rect; }
  getContext() { return SHARED_CTX; }
  setPointerCapture() {}
  releasePointerCapture() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() {}
}

/* ---------------- レジストリ ---------------- */

const REG = new Map();
const CLASSES = new Map();

function register(id, tag) {
  if (REG.has(id)) return REG.get(id);
  const e = new El(tag || 'div', id);
  REG.set(id, e);
  return e;
}

function byId(id) { return REG.has(id) ? REG.get(id) : register(id); }

function addClass(el, cls) {
  el.classList.add(cls);
  if (!CLASSES.has(cls)) CLASSES.set(cls, []);
  if (!CLASSES.get(cls).includes(el)) CLASSES.get(cls).push(el);
}

function matches(el, sel) {
  sel = sel.trim();
  if (!sel) return false;
  if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  return el.tagName === sel.toUpperCase();
}

function query(sel) {
  sel = sel.trim();
  const m = sel.match(/^#([\w-]+)\s+(\w+)$/);
  if (m) {
    const parent = byId(m[1]);
    return (parent._kids || []).find(k => k.tagName === m[2].toUpperCase()) || null;
  }
  if (sel.startsWith('#')) {
    return byId(sel.slice(1));
  }
  if (sel.startsWith('.')) {
    const list = CLASSES.get(sel.slice(1)) || [];
    return list[0] || null;
  }
  return null;
}

function queryAll(sel) {
  if (sel.includes(',')) {
    return sel.split(',').flatMap(s => queryAll(s));
  }
  sel = sel.trim();
  const m = sel.match(/^#([\w-]+)\s+(\w+)$/);
  if (m) {
    const parent = byId(m[1]);
    return (parent._kids || []).filter(k => k.tagName === m[2].toUpperCase());
  }
  if (sel.startsWith('#')) return [byId(sel.slice(1))];
  if (sel.startsWith('.')) return (CLASSES.get(sel.slice(1)) || []).slice();
  return [];
}

/* ---------------- 初期セットアップ ---------------- */

function setup() {
  const docListeners = Object.create(null);
  const doc = {
    querySelector: query,
    querySelectorAll: queryAll,
    getElementById: (id) => (REG.has(id) ? REG.get(id) : null),
    body: new El('body', '__body'),
    documentElement: { clientWidth: 1024, clientHeight: 768 },
    createElement: (t) => new El(t),
    addEventListener(type, fn) {
      (docListeners[type] || (docListeners[type] = [])).push(fn);
    },
    removeEventListener(type, fn) {
      const l = docListeners[type] || [];
      const i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
    dispatch(type, ev) {
      (docListeners[type] || []).forEach((fn) => fn(ev));
    }
  };

  global.document = doc;
  global.window = {
    devicePixelRatio: 1,
    innerWidth: 1024,
    innerHeight: 900,
    addEventListener() {},
    requestAnimationFrame(fn) { fn(); return 1; }
  };
  global.requestAnimationFrame = (fn) => { fn(); return 1; };
  global.cancelAnimationFrame = () => {};
  global.confirm = () => true;
  global.prompt = () => null;
  global.alert = () => {};

  // 盤面キャンバス
  const board = register('board', 'canvas');
  board.parentElement = { clientWidth: 440, clientHeight: 440 };
  board._rect = { left: 0, top: 0, width: 408, height: 408 };

  // セグメントボタン
  const segSampling = register('seg-sampling');
  segSampling._kids = ['nonfree', 'free'].map(v => {
    const b = new El('button');
    b.dataset.sampling = v;
    b.textContent = v;
    b.parentElement = segSampling;
    return b;
  });
  segSampling._kids[0].classList.add('active');

  const segMatrix = register('seg-matrix');
  segMatrix._kids = ['count', 'z'].map(v => {
    const b = new El('button');
    b.dataset.matrix = v;
    b.parentElement = segMatrix;
    return b;
  });
  segMatrix._kids[0].classList.add('active');

  // ツールボタン
  ['paint', 'bucket', 'pick', 'erase'].forEach(t => {
    const b = new El('button');
    b.dataset.tool = t;
    b.className = 'tool';
    addClass(b, 'tool');
    REG.set('__tool_' + t, b);
  });

  // color-table の tbody
  const table = register('color-table', 'table');
  const tbody = new El('tbody');
  tbody.parentElement = table;
  table._kids = [tbody];
  table.tbodyEl = tbody;

  // 各 ID を先に作っておく（select 要素など）
  [
    'palette', 'palette-count', 'presets', 'matrix-wrap', 'mc-result',
    'cards', 'verdict', 'verdict-icon', 'verdict-title', 'verdict-sub',
    'board-chip', 'tool-hint', 'sampling-note', 'toast', 'help-dialog',
    'btn-help', 'btn-help-close', 'btn-add-color', 'btn-remove-color',
    'btn-fill-20', 'btn-mc', 'chk-same', 'chk-cross', 'mc-chart'
  ].forEach(id => register(id));

  // select 要素
  ['sel-size', 'sel-neigh', 'sel-boundary', 'sel-mode', 'sel-mc-stat', 'sel-mc-reps']
    .forEach(id => {
      const e = register(id, 'select');
      e.value = '';
    });
  register('sel-size', 'select').value = '8';
  register('sel-neigh', 'select').value = 'rook';
  register('sel-boundary', 'select').value = 'fixed';
  register('sel-mode', 'select').value = 'binary';
  register('sel-mc-stat', 'select').value = 'same';
  register('sel-mc-reps', 'select').value = '999';

  return doc;
}

module.exports = { setup, byId, El, REG, CLASSES, addClass, docListeners: () => global.document };
