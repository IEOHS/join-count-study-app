#!/usr/bin/env python3
r"""
convert_to_org.py — Markdown ファイルを Emacs org-mode 形式 (.org) に変換・整形する

特長:
  * pandoc --wrap=none -f markdown -t org を使用
  * Emacs org-mode 用の標準メタデータ (#+title, #+subtitle, #+options 等) を付与
  * 見出し階層を適切にシフト（文書タイトルを #+title に移動し、第1章を * 見出しに）
  * 数式: インライン \( ... \), ディスプレイ \[ ... \] で Emacs の LaTeX プレビュー (C-c C-x C-l) に完全対応
  * 強調記法の境界を自動補正（日本語に隣接する *強調* / =code= が
    Org で認識されない問題への対処。半角スペースを補う）
  * ソースコードブロック (#+begin_src) とテーブルの整形
r"""
import os
import re
import subprocess
import sys

DOCS_CONFIG = {
    'reports/detailed_report.md': {
        'title': 'Join-Count 検定 詳細技術レポート',
        'subtitle': '空間カテゴリカルデータの自己相関検定：理論・導出・多値拡張・実装',
        'dest': 'reports/detailed_report.org',
    },
    'reports/beginner_guide.md': {
        'title': 'はじめての Join-Count 検定',
        'subtitle': '「地図の模様」から空間の偏りを読み解く',
        'dest': 'reports/beginner_guide.org',
    },
    'docs/app_manual.md': {
        'title': 'Join-Count 検定 学習シミュレータ 操作説明書',
        'subtitle': 'ブラウザで動く空間統計シミュレータの全機能・用語・FAQ',
        'dest': 'docs/app_manual.org',
    },
    'SPECIFICATION.md': {
        'title': 'Join-Count 検定 プロジェクト仕様書',
        'subtitle': '調査レポート・初心者向け解説・インタラクティブWebアプリ構築',
        'dest': 'SPECIFICATION.org',
    },
    'README.md': {
        'title': 'Join-Count 検定 学習プロジェクト',
        'subtitle': '技術レポート・入門解説・インタラクティブな学習用Webアプリ',
        'dest': 'README.org',
    },
}


# ---------------------------------------------------------------------------
# 強調記法の境界補正
#
# Org の強調（*bold* / =verbatim= / /italic/ / ~code~ / +strike+）は、
# 開きマーカーの直前と閉じマーカーの直後が「空白か ASCII の約物」でないと
# 認識されない。日本語が直接隣接すると、*強調* がそのまま本文に出てしまう。
#
#   *全ジョイン数*の   -> 認識されない（の が後続）
#   （*強調*）         -> 認識されない（（ が先行）
#
# そこで、日本語・全角記号に隣接する場合だけ ASCII 空白を補う。
# ---------------------------------------------------------------------------

MARKERS = set('*=~/+')
# Org が境界として認める文字
PRE_OK = set(" \t-('\"{")
POST_OK = set(" \t-.,:!?;'\")}[]\\")
MATH_RE = re.compile(r'\\\(.*?\\\)|\\\[.*?\\\]')
WIDE_RE = re.compile(r'[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]')


def _is_wide(ch):
    return bool(WIDE_RE.match(ch))


def _find_spans(s):
    """強調スパン (開始idx, 終了idx, マーカー) を返す。入れ子は外側のみ拾う。"""
    spans = []
    i, n = 0, len(s)
    while i < n:
        c = s[i]
        if c in MARKERS and i + 1 < n and not s[i + 1].isspace() and s[i + 1] != c:
            j = i + 1
            while j < n:
                if s[j] == c and j > i + 1 and not s[j - 1].isspace() and s[j - 1] != c:
                    spans.append((i, j, c))
                    i = j + 1
                    break
                j += 1
            else:
                i += 1
            continue
        i += 1
    return spans


def fix_emphasis(text):
    """日本語に隣接する強調マーカーの境界を空白で補正する。"""
    if not text or not any(c in MARKERS for c in text):
        return text

    spans = _find_spans(text)
    if not spans:
        return text

    out = []
    last = 0
    for (i, j, _c) in spans:
        out.append(text[last:i])
        if i > 0 and not (text[i - 1] in PRE_OK or text[i - 1].isspace()) and _is_wide(text[i - 1]):
            out.append(' ')
        out.append(text[i:j + 1])
        if j + 1 < len(text) and not (text[j + 1] in POST_OK or text[j + 1].isspace()) and _is_wide(text[j + 1]):
            out.append(' ')
        last = j + 1
    out.append(text[last:])
    return ''.join(out)


def fix_line(line):
    """数式を一時マスクしつつ 1 行の強調境界を補正する。"""
    if not line or line.lstrip().startswith(('#+', ':PROPERTIES', ':END')):
        return line
    # テーブルの区切り行は触らない
    if re.fullmatch(r'[\s|+:-]+', line):
        return line

    # 全角スペースは Org の境界文字として扱われないので ASCII 空白に正規化する
    line = line.replace('\u3000', ' ')

    store = []

    def stash(m):
        store.append(m.group(0))
        return '\x01'

    masked = MATH_RE.sub(stash, line)
    if not store:
        return fix_emphasis(line)

    fixed = fix_emphasis(masked)

    # マスクを元の数式へ順に戻す
    parts = fixed.split('\x01')
    out = [parts[0]]
    for idx, chunk in enumerate(parts[1:]):
        if idx < len(store):
            out.append(store[idx])
        out.append(chunk)
    return ''.join(out)


def run_pandoc(src_path):
    cmd = ['pandoc', '--wrap=none', '-f', 'markdown', '-t', 'org', src_path]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return res.stdout


def polish_org(org_text, cfg):
    lines = org_text.split('\n')
    out = []

    # 先頭メタデータ
    out.append(f"#+title: {cfg['title']}")
    if cfg.get('subtitle'):
        out.append(f"#+subtitle: {cfg['subtitle']}")
    out.append("#+author: sakanacode")
    out.append("#+options: toc:nil num:nil ^:{}")
    out.append("#+startup: showall")
    # 数式を含むため、HTML 化の際は --mathjax / --mathml が必要（Org コメント行）
    out.append("# HTML 化: tools/org_to_html.sh を使う（pandoc 直なら --mathjax か --mathml を付ける）")
    out.append("")

    # 見出しレベルの調整用: 文書タイトルが * 見出しになっていればスキップ
    i = 0
    n = len(lines)

    # 最初の * 見出しがタイトルと一致すればスキップ
    while i < n:
        line = lines[i]
        # タイトル行スキップ
        if line.startswith('* ') and cfg['title'] in line:
            i += 1
            # PROPERTIES ブロックをスキップ
            if i < n and lines[i].strip() == ':PROPERTIES:':
                while i < n and lines[i].strip() != ':END:':
                    i += 1
                i += 1
            # サブタイトル行（*** --- ...）もスキップ
            if i < n and (lines[i].startswith('** ') or lines[i].startswith('*** ')) and (
                cfg.get('subtitle', '___')[:10] in lines[i] or '---' in lines[i]
            ):
                i += 1
                if i < n and lines[i].strip() == ':PROPERTIES:':
                    while i < n and lines[i].strip() != ':END:':
                        i += 1
                    i += 1
            continue
        break

    # 残りの行を処理。見出しレベルを1段階上げる（** -> *, *** -> **）
    while i < n:
        line = lines[i]
        # 見出しレベルをシフト（** 以上の見出しがあれば1つ減らす）
        if line.startswith('** '):
            out.append('* ' + line[3:])
        elif line.startswith('*** '):
            out.append('** ' + line[4:])
        elif line.startswith('**** '):
            out.append('*** ' + line[5:])
        elif line.startswith('***** '):
            out.append('**** ' + line[6:])
        else:
            out.append(fix_line(line))
        i += 1

    result = '\n'.join(out)

    # 目次の内部リンクを調整（見出しレベル変更に伴う微修正）
    # 連続する空行を圧縮
    result = re.sub(r'\n{3,}', '\n\n', result)
    return result.strip() + '\n'


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    print("=" * 60)
    print("Markdown -> Org-mode 一括変換")
    print("=" * 60)

    for src_rel, cfg in DOCS_CONFIG.items():
        src_path = os.path.join(root, src_rel)
        dest_path = os.path.join(root, cfg['dest'])

        if not os.path.exists(src_path):
            print(f"スキップ（ファイルなし）: {src_rel}")
            continue

        raw_org = run_pandoc(src_path)
        polished = polish_org(raw_org, cfg)

        with open(dest_path, 'w', encoding='utf-8') as f:
            f.write(polished)

        size = os.path.getsize(dest_path)
        headings = len(re.findall(r'^\*+\s', polished, flags=re.M))
        math_disp = len(re.findall(r'^\\\[', polished, flags=re.M))
        print(f"生成: {cfg['dest']:30s} ({size:6d} bytes, 見出し {headings:2d}, ディスプレイ数式 {math_disp:2d})")

    print("\n変換完了")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
