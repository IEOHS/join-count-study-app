#!/usr/bin/env python3
r"""
convert_to_org.py — Markdown ファイルを Emacs org-mode 形式 (.org) に変換・整形する

特長:
  * pandoc --wrap=none -f markdown -t org を使用
  * Emacs org-mode 用の標準メタデータ (#+title, #+subtitle, #+options 等) を付与
  * 見出し階層を適切にシフト（文書タイトルを #+title に移動し、第1章を * 見出しに）
  * 数式: インライン \( ... \), ディスプレイ \[ ... \] で Emacs の LaTeX プレビュー (C-c C-x C-l) に完全対応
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
            out.append(line)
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
