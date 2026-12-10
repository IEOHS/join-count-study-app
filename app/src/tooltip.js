/**
 * tooltip.js — ホバー／フォーカスで解説を表示する軽量ツールチップ
 *
 * 使い方:
 *   <button data-tip-key="size">…</button>        … 辞書（tips.js）を参照
 *   <button data-tip="見出し" data-tip-body="本文1|本文2"> … 直接指定（| は改行）
 *
 * 機能:
 *   - 画面外にはみ出さないよう上下左右に自動配置（矢印つき）
 *   - キーボードフォーカスでも表示（アクセシビリティ）
 *   - ツールチップ自身は pointer-events: none（クリックを邪魔しない）
 *   - スクロール・リサイズ時は位置を追従、対象が消えたら自動で隠す
 */
var JCTooltip = (function () {
  'use strict';

  var box = null, inner = null, arrow = null;
  var current = null;
  var showTimer = 0, hideTimer = 0;
  var SHOW_DELAY = 130;
  var HIDE_DELAY = 70;
  var MARGIN = 10;

  /* ---------------- コンテンツ解決 ---------------- */

  function attr(el, name) {
    if (el.getAttribute) return el.getAttribute(name);
    return null;
  }

  function datasetOf(el, camel, kebab) {
    if (el.dataset) {
      if (el.dataset[camel] !== undefined) return el.dataset[camel];
    }
    return attr(el, kebab);
  }

  /** 要素に対応する {title, lines[]} を返す（なければ null） */
  function contentOf(el) {
    if (!el) return null;
    var key = datasetOf(el, 'tipKey', 'data-tip-key');
    if (key && typeof JCTips !== 'undefined' && JCTips.DATA[key]) {
      return JCTips.DATA[key];
    }
    var title = datasetOf(el, 'tip', 'data-tip') || '';
    var body = datasetOf(el, 'tipBody', 'data-tip-body') || '';

    // 従来の title 属性にも対応（二重表示を避けるため後で外す）
    if (!title) {
      var native = attr(el, 'title');
      if (native) title = native;
    }
    if (!title) return null;

    var lines = body ? body.split('|').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    return { title: title, lines: lines };
  }

  /* ---------------- DOM ---------------- */

  function ensure() {
    if (box && box.isConnected !== false) return true;

    box = document.getElementById ? document.getElementById('jc-tip') : null;
    if (!box) {
      box = document.createElement('div');
      box.id = 'jc-tip';
      box.className = 'jc-tip';
      if (box.setAttribute) box.setAttribute('role', 'tooltip');
      (document.body || document.documentElement).appendChild(box);
    }
    inner = document.createElement('div');
    inner.className = 'jc-tip-inner';
    arrow = document.createElement('span');
    arrow.className = 'jc-tip-arrow';
    box.appendChild(inner);
    box.appendChild(arrow);
    return true;
  }

  /* ---------------- 表示・非表示 ---------------- */

  function show(target) {
    clearTimeout(showTimer);
    var c = contentOf(target);
    if (!c) return;
    ensure();

    current = target;
    inner.innerHTML = '';

    if (c.title) {
      var t = document.createElement('div');
      t.className = 'jc-tip-title';
      t.textContent = c.title;
      inner.appendChild(t);
    }
    c.lines.forEach(function (line) {
      var p = document.createElement('div');
      p.className = 'jc-tip-body';
      p.textContent = line;
      inner.appendChild(p);
    });

    // ネイティブの title 属性は二重表示になるので退避
    var native = attr(target, 'title');
    if (native) {
      target.setAttribute('data-native-title', native);
      target.removeAttribute('title');
    }

    box.classList.add('show');
    if (target.setAttribute) target.setAttribute('aria-describedby', 'jc-tip');
    place();
  }

  function hide() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    if (!box) return;
    box.classList.remove('show');
    if (current && current.removeAttribute) current.removeAttribute('aria-describedby');
    current = null;
  }

  function place() {
    if (!current || !box) return;
    if (current.isConnected === false) { hide(); return; }

    var r = current.getBoundingClientRect();
    var vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = window.innerHeight || document.documentElement.clientHeight || 768;

    // 対象が画面外にスクロールされたら隠す
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) { hide(); return; }

    box.style.left = '0px';
    box.style.top = '0px';

    var w = box.offsetWidth || 280;
    var h = box.offsetHeight || 72;

    var below = r.bottom + 9;
    var above = r.top - h - 9;
    var pos = (below + h <= vh - 8 || above < 8) ? 'bottom' : 'top';
    var top = pos === 'bottom' ? below : above;
    if (top + h > vh - 8) top = Math.max(8, vh - h - 8);
    if (top < 8) top = 8;

    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vw - w - 8));

    box.style.left = Math.round(left) + 'px';
    box.style.top = Math.round(top) + 'px';
    box.dataset.pos = pos;

    var ax = r.left + r.width / 2 - left;
    ax = Math.max(14, Math.min(ax, w - 14));
    arrow.style.left = Math.round(ax - 4.5) + 'px';
  }

  /* ---------------- 予約 ---------------- */

  function scheduleShow(target) {
    clearTimeout(hideTimer);
    clearTimeout(showTimer);
    showTimer = setTimeout(function () { show(target); }, SHOW_DELAY);
  }

  function scheduleHide() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, HIDE_DELAY);
  }

  /* ---------------- イベント ---------------- */

  function find(el) {
    if (!el || !el.closest) return null;
    return el.closest('[data-tip-key],[data-tip]');
  }

  function onOver(ev) {
    if (ev.pointerType === 'touch') return;
    var t = find(ev.target);
    if (!t || t === current) return;
    scheduleShow(t);
  }

  function onOut(ev) {
    var t = find(ev.target);
    if (!t) return;
    if (ev.relatedTarget && t.contains && t.contains(ev.relatedTarget)) return;
    if (t === current) scheduleHide();
  }

  function onFocusIn(ev) {
    var t = find(ev.target);
    if (!t) return;
    // マウスでクリックしただけのときは出さない（キーボード操作時のみ）
    if (t.matches && !t.matches(':focus-visible')) return;
    show(t);
  }

  function onFocusOut() {
    scheduleHide();
  }

  function onScroll() {
    if (current) place();
  }

  function init() {
    if (box) return;
    ensure();
    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('click', hide, true);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') hide();
    }, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
  }

  /** 再描画後に呼ぶ：対象が DOM から消えていれば隠す */
  function refresh() {
    if (!current) return;
    if (current.isConnected === false) { hide(); return; }
    place();
  }

  return {
    init: init,
    show: show,
    hide: hide,
    refresh: refresh,
    contentOf: contentOf
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = JCTooltip; }
