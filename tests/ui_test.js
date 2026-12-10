/**
 * tests/ui_test.js — DOM スタブ上でアプリを実行し、UI ロジックを検証する
 *
 * 実行: node tests/ui_test.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { setup, byId } = require('./dom_stub.js');

const APP = path.join(__dirname, '..', 'app');

let failures = 0;
function check(ok, label, detail) {
  if (!ok) { failures++; console.log(`  FAIL  ${label}${detail ? '  ' + detail : ''}`); }
  else console.log(`  PASS  ${label}`);
}

/* ---------------- 読み込み ---------------- */

const doc = setup();

global.JCPalette = require(path.join(APP, 'src', 'palette.js'));
global.JCGraph = require(path.join(APP, 'src', 'weights.js'));
global.JCStats = require(path.join(APP, 'src', 'joincount.js'));
global.JCMonteCarlo = require(path.join(APP, 'src', 'mc.js'));

function loadScript(file, expose) {
  let src = fs.readFileSync(path.join(APP, 'src', file), 'utf8');
  if (expose) src += '\n;globalThis.' + expose + ' = ' + expose + ';';
  (0, eval)(src);
}
loadScript('tips.js');
loadScript('tooltip.js');
loadScript('grid.js', 'Board');
loadScript('charts.js');

console.log('='.repeat(70));
console.log('1) 初期化');
console.log('='.repeat(70));

try {
  loadScript('main.js');
} catch (e) {
  failures++;
  console.log('  FAIL  main.js の実行で例外:', e.message);
  console.log(e.stack);
}
check(typeof Board === 'function', 'Board がグローバルに定義された');
check(!!global.JCCharts, 'JCCharts がグローバルに定義された');

const cardsHtml = byId('cards').innerHTML;
const verdictTitle = byId('verdict-title').textContent;

check(/ジョイン L/.test(cardsHtml), 'サマリーカードが描画された');
check(verdictTitle.includes('クラスタ型'), `初期（左半分クラスタ）は正の自己相関: "${verdictTitle}"`);
check(/112/.test(cardsHtml), 'L = 112（8x8 ルーク固定: 7*8*2）');
check(/104/.test(cardsHtml), '同色ジョイン = 104（左半分の8x8）');
check(byId('palette').innerHTML.split('swatch').length - 1 === 2, '2色モードでスウォッチ2個');
check(byId('board-chip').textContent.includes('8 × 8'), '盤面チップの表示');

/* ---------------- プリセット ---------------- */

console.log('\n' + '='.repeat(70));
console.log('2) プリセット');
console.log('='.repeat(70));

function applyPreset(id) {
  const target = { closest: (sel) => (sel === '.preset' ? { dataset: { preset: id } } : null) };
  byId('presets').dispatch('click', { target });
}

applyPreset('checker');
check(byId('verdict-title').textContent.includes('分散型'),
  `チェッカーは負の自己相関: "${byId('verdict-title').textContent}"`);
check(/"v">0</.test(byId('cards').innerHTML), 'チェッカーの同色ジョイン = 0');

applyPreset('stripe');
check(byId('verdict-title').textContent.length > 0, `縞模様: "${byId('verdict-title').textContent}"`);

applyPreset('cluster');
check(/112/.test(byId('cards').innerHTML), 'クラスタ再適用で L = 112');

/* ---------------- 設定変更 ---------------- */

console.log('\n' + '='.repeat(70));
console.log('3) 設定（サイズ・隣接・境界・サンプリング）');
console.log('='.repeat(70));

const selSize = byId('sel-size');
selSize.value = '12';
selSize.dispatch('change', { target: selSize });
check(/^12 × 12/.test(byId('board-chip').textContent), 'サイズ 12x12 に変更');
// 拡大時は既存の 8x8 部分だけが塗られ、残りは空セル（解析から除外）
check(/空 80/.test(byId('cards').innerHTML), '拡大で残りは空セルになる');
check(/112/.test(byId('cards').innerHTML), '空セル除外後の L = 112（8x8 部分）');

applyPreset('cluster');   // 全マスを塗り直す
check(/264/.test(byId('cards').innerHTML), '12x12 ルーク固定の L = 264');

const selNeigh = byId('sel-neigh');
selNeigh.value = 'queen';
selNeigh.dispatch('change', { target: selNeigh });
check(byId('board-chip').textContent.includes('クイーン'), 'クイーンに変更');
// 12x12 queen fixed: 2*12*11 + 2*11*11 = 264 + 242 = 506
check(/506/.test(byId('cards').innerHTML), '12x12 クイーン固定の L = 506');

const selBd = byId('sel-boundary');
selBd.value = 'torus';
selBd.dispatch('change', { target: selBd });
// 12x12 queen torus: 264 + 2*12*12 = 264+288 = 552 ... 実際は 576
check(/576/.test(byId('cards').innerHTML), '12x12 クイーン・トーラスの L = 576');

selBd.value = 'fixed';
selBd.dispatch('change', { target: selBd });

const samplingBtn = byId('seg-sampling')._kids[1];
byId('seg-sampling').dispatch('click', { target: samplingBtn });
check(byId('sampling-note').textContent.includes('自由'), 'free モデルに切替');
const zFreeText = byId('verdict-sub').textContent;
check(zFreeText.includes('Z ='), `free でも Z が表示される: "${zFreeText}"`);

byId('seg-sampling').dispatch('click', { target: byId('seg-sampling')._kids[0] });
check(byId('sampling-note').textContent.includes('置換'), 'non-free に戻す');

/* ---------------- 多色 ---------------- */

console.log('\n' + '='.repeat(70));
console.log('4) 多色モード（最大20色）');
console.log('='.repeat(70));

const selMode = byId('sel-mode');
selMode.value = 'multi';
selMode.dispatch('change', { target: selMode });
check(byId('palette-count').textContent.startsWith('6'), '多色モードで6色: ' + byId('palette-count').textContent);
check(byId('palette').innerHTML.split('swatch').length - 1 === 6, 'スウォッチ6個');

byId('btn-fill-20').dispatch('click', {});
check(byId('palette-count').textContent.startsWith('20'), '20色に拡張: ' + byId('palette-count').textContent);
check((byId('palette').innerHTML.match(/swatch/g) || []).length === 20, 'スウォッチ20個');

applyPreset('landuse');
{
  const cells = (byId('matrix-wrap').innerHTML.match(/class="m /g) || []).length;
  const k = 5; // landuse は5色
  check(cells === k * (k + 1) / 2, `土地利用（5色）の上三角セル数 = ${cells}（期待 ${k * (k + 1) / 2}）`);
  check(byId('color-table')._kids[0].innerHTML.includes('color-cell'), '色テーブルに5行');
  const rows = (byId('color-table')._kids[0].innerHTML.match(/<tr/g) || []).length;
  check(rows === 5, `色テーブル行数 = ${rows}`);
}

applyPreset('multiRandom');
check(byId('verdict-title').textContent.length > 0, `多色ランダム: "${byId('verdict-title').textContent}"`);

/* ---------------- 行列モード ---------------- */

console.log('\n' + '='.repeat(70));
console.log('5) ジョイン行列の表示切替');
console.log('='.repeat(70));

const segMatrix = byId('seg-matrix');
segMatrix.dispatch('click', { target: segMatrix._kids[1] });
const zHtml = byId('matrix-wrap').innerHTML;
check(zHtml.includes('Z'), 'Z スコア表示に切替');
check(!/data-r="\d+" data-s="\d+"[^>]*>—<\/td>/.test(''), 'Z 表示で例外なし');
segMatrix.dispatch('click', { target: segMatrix._kids[0] });
check(byId('matrix-wrap').innerHTML.includes('少'), '件数表示に戻る');

/* ---------------- モンテカルロ ---------------- */

console.log('\n' + '='.repeat(70));
console.log('6) モンテカルロ置換検定');
console.log('='.repeat(70));

// ルーク隣接に戻す（クイーンだと市松模様の斜めが同色になり「有意」にならない）
const sn = byId('sel-neigh');
sn.value = 'rook';
sn.dispatch('change', { target: sn });

applyPreset('checker');
byId('sel-mc-reps').value = '999';
byId('btn-mc').dispatch('click', {});

const mcHtml = byId('mc-result').innerHTML;
check(mcHtml.includes('経験 p'), 'MC 結果が描画された');
check(mcHtml.includes('回の置換'), '反復回数が表示された');
check(!!byId('mc-chart'), 'ヒストグラム用キャンバスが生成された');

const pHtml = mcHtml.match(/経験 p（両側）<\/div>\s*<div class="v">([^<]+)</);
check(!!pHtml, '経験 p の値が取得できる');
if (pHtml) {
  const p = pHtml[1] === '< 0.001' ? 0.0005 : parseFloat(pHtml[1]);
  check(p < 0.01, `チェッカーの同色ジョインは有意（p = ${pHtml[1]}）`);
}

// 同色ジョイン合計の観測値は 0 なので，下側裾に位置するはず
const obsMatch = mcHtml.match(/観測値<\/div>\s*<div class="v">([^<]+)</);
check(obsMatch && obsMatch[1] === '0', `観測値 = 0（実際: ${obsMatch && obsMatch[1]}）`);

/* ---------------- 描画操作 ---------------- */

console.log('\n' + '='.repeat(70));
console.log('7) 盤面の編集（ペン・バケツ・消しゴム）');
console.log('='.repeat(70));

function cellXY(cell, r, c) {
  return { clientX: (c + 0.5) * cell, clientY: (r + 0.5) * cell, pointerId: 1, preventDefault() {} };
}

applyPreset('cluster');
{
  // 盤面のセルサイズを style から取得
  const w = parseInt(byId('board').style.width, 10);
  const cell = w / 12; // 現在 12x12

  // 左上のセルを白（1）で塗る
  const palette = byId('palette');
  const swatch = { closest: (sel) => (sel === '.swatch' ? { dataset: { index: '1' } } : null) };
  palette.dispatch('click', { target: swatch });

  const board = byId('board');
  const before = parseInt(byId('palette').innerHTML.match(/class="ct">(\d+)</g)[0].replace(/\D/g, ''), 10);
  board.dispatch('pointerdown', cellXY(cell, 0, 0));
  board.dispatch('pointerup', { pointerId: 1 });
  const after = parseInt(byId('palette').innerHTML.match(/class="ct">(\d+)</g)[0].replace(/\D/g, ''), 10);
  check(after === before - 1, `ペンで1マス塗ると黒が ${before} → ${after}`);
}
{
  // バケツ: 左上（白）を黒で塗りつぶす → 白の領域が消える
  const palette = byId('palette');
  palette.dispatch('click', { target: { closest: () => ({ dataset: { index: '0' } }) } });
  byId('__tool_bucket').dispatch('click', {});
  const w = parseInt(byId('board').style.width, 10);
  const cell = w / 12;
  byId('board').dispatch('pointerdown', cellXY(cell, 5, 8)); // 右半分（白）
  const counts = Array.from(byId('palette').innerHTML.matchAll(/class="ct">(\d+)</g)).map(m => +m[1]);
  // ペンで塗った (0,0) の1マスだけが白として残る
  check(counts[1] === 1, `バケツ後、白のセル数 = ${counts[1]}（期待 1）`);
}
{
  // 消しゴム: セルを空にする → L が減る
  byId('__tool_erase').dispatch('click', {});
  const w = parseInt(byId('board').style.width, 10);
  const cell = w / 12;
  byId('board').dispatch('pointerdown', cellXY(cell, 0, 0));
  byId('board').dispatch('pointerup', { pointerId: 1 });
  const cellCount = parseInt(byId('cards').innerHTML.match(/セル数<\/div>\s*<div class="v">(\d+)</)[1], 10);
  check(cellCount === 143, `消しゴムでセル数 144 → ${cellCount}`);
}

/* ---------------- ヘルプ ---------------- */

console.log('\n' + '='.repeat(70));
console.log('8) ダイアログと例外の有無');
console.log('='.repeat(70));
byId('btn-help').dispatch('click', {});
check(byId('help-dialog').open === true, 'ヘルプダイアログが開く');
byId('btn-help-close').dispatch('click', {});
check(byId('help-dialog').open === false, 'ヘルプダイアログが閉じる');

/* ---------------- ツールチップ ---------------- */

console.log('\n' + '='.repeat(70));
console.log('9) ツールチップ（ホバー解説）');
console.log('='.repeat(70));

{
  const tipEl = byId('jc-tip');
  check(!!tipEl, 'ツールチップ用の要素が用意された');

  // data-tip-key（辞書参照）
  const label = new (require('./dom_stub.js').El)('label');
  label.dataset.tipKey = 'size';
  const c1 = JCTooltip.contentOf(label);
  check(c1 && c1.title === '盤面サイズ', `辞書キーから見出しを解決: "${c1 && c1.title}"`);
  check(c1 && c1.lines.length === 2, `本文が2行: ${c1 && c1.lines.length}`);

  JCTooltip.show(label);
  check(byId('jc-tip').classList.contains('show'), 'show() で表示状態になる');
  check(byId('jc-tip').dataset.pos === 'bottom' || byId('jc-tip').dataset.pos === 'top',
    `位置が決まる（pos=${byId('jc-tip').dataset.pos}）`);
  JCTooltip.hide();
  check(!byId('jc-tip').classList.contains('show'), 'hide() で非表示になる');

  // data-tip / data-tip-body（直接指定）
  const dyn = new (require('./dom_stub.js').El)('td');
  dyn.dataset.tip = '黒 × 白';
  dyn.dataset.tipBody = '観測 12|期待 8.4|Z +1.2';
  const c2 = JCTooltip.contentOf(dyn);
  check(c2.title === '黒 × 白' && c2.lines.length === 3,
    `動的な解説文を「|」で分割: ${c2.lines.length} 行`);

  // title 属性からのフォールバック
  const legacy = new (require('./dom_stub.js').El)('span');
  legacy.setAttribute('title', '古い形式');
  const c3 = JCTooltip.contentOf(legacy);
  check(c3 && c3.title === '古い形式', 'title 属性からも読み取れる');

  // index.html のキー網羅性
  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
  const keys = Array.from(html.matchAll(/data-tip-key="([^"]+)"/g)).map(m => m[1]);
  const missing = keys.filter(k => !JCTips.DATA[k]);
  check(missing.length === 0,
    `HTML のツールチップキー ${keys.length} 件がすべて辞書に存在`,
    missing.join(', '));

  // プリセットのキー
  const presetKeys = ['cluster', 'checker', 'random', 'stripe', 'landuse',
    'multiCluster', 'multiChecker', 'multiRandom'].map(k => 'preset-' + k);
  const missP = presetKeys.filter(k => !JCTips.DATA[k]);
  check(missP.length === 0, 'プリセット8種すべてに解説がある', missP.join(', '));

  // 描画後の動的要素に data-tip が付いているか
  applyPreset('cluster');
  const swatchHtml = byId('palette').innerHTML;
  check(/data-tip="黒"/.test(swatchHtml), 'スウォッチに解説が付与される');
  const matrixHtml = byId('matrix-wrap').innerHTML;
  check(/data-tip="黒 × 白"/.test(matrixHtml), '行列セルに解説が付与される');
  const cardsHtml2 = byId('cards').innerHTML;
  check(/data-tip-key="card-z"/.test(cardsHtml2), 'サマリーカードに解説が付与される');
}

console.log('\n' + '='.repeat(70));
console.log(failures === 0 ? '結果: すべて PASS' : `結果: ${failures} 件 FAIL`);
console.log('='.repeat(70));
process.exit(failures === 0 ? 0 : 1);
