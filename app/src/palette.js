/**
 * palette.js — カラーパレット定義（最大20色）
 * ブラウザではグローバル JCPalette、Node では require() で利用。
 */
var JCPalette = (function () {
  'use strict';

  // 先頭2色は「黒・白」＝古典的な2値 Join-Count をそのまま再現できる。
  // 3色目以降は視認性の高いカテゴリカルカラー（Tableau 系を基調）。
  var DEFAULTS = [
    { name: '黒',     hex: '#111827' },
    { name: '白',     hex: '#f8fafc' },
    { name: '赤',     hex: '#e15759' },
    { name: '青',     hex: '#4e79a7' },
    { name: '緑',     hex: '#59a14f' },
    { name: '黄',     hex: '#edc948' },
    { name: '紫',     hex: '#b07aa1' },
    { name: '橙',     hex: '#f28e2b' },
    { name: '青緑',   hex: '#76b7b2' },
    { name: '桃',     hex: '#ff9da7' },
    { name: '茶',     hex: '#9c755f' },
    { name: '灰',     hex: '#bab0ac' },
    { name: '水色',   hex: '#a0cbe8' },
    { name: '薄橙',   hex: '#ffbe7d' },
    { name: '珊瑚',   hex: '#ff9d9a' },
    { name: '浅青緑', hex: '#86bcb6' },
    { name: '若草',   hex: '#8cd17d' },
    { name: '淡黄',   hex: '#f1ce63' },
    { name: '薄紫',   hex: '#d4a6c8' },
    { name: '桜',     hex: '#fabfd2' }
  ];

  var MAX = 20;

  /** #rrggbb の相対輝度から、その色の上に置く文字色を決める */
  function textColor(hex) {
    var h = hex.replace('#', '');
    var r = parseInt(h.substr(0, 2), 16) / 255;
    var g = parseInt(h.substr(2, 2), 16) / 255;
    var b = parseInt(h.substr(4, 2), 16) / 255;
    function lin(c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    var L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return L > 0.45 ? '#111827' : '#ffffff';
  }

  function copy(entry) { return { name: entry.name, hex: entry.hex }; }

  return {
    DEFAULTS: DEFAULTS,
    MAX: MAX,
    textColor: textColor,
    copy: copy,
    /** 未使用の既定色を1つ返す（なければ null） */
    nextUnused: function (palette) {
      var used = {};
      palette.forEach(function (p) { used[p.hex.toLowerCase()] = true; });
      for (var i = 0; i < DEFAULTS.length; i++) {
        if (!used[DEFAULTS[i].hex.toLowerCase()]) return copy(DEFAULTS[i]);
      }
      return null;
    }
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = JCPalette; }
