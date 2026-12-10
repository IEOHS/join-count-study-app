#!/usr/bin/env python3
"""
md_math_qiita.py — Markdown の数式を Qiita 互換の記法へ変換する

Qiita では数式を次のように書く必要がある:
  インライン:  $`x^2`$
  ブロック  :  ```math
               x^2
               ```

本スクリプトは
  $...$      ->  $`...`$
  $$ ... $$  ->  ```math ... ```
へ変換する。コードフェンス（```）の内部は一切変更しない。

使い方:
  python3 tools/md_math_qiita.py README.md reports/*.md docs/*.md
  python3 tools/md_math_qiita.py --check README.md   # 変換漏れの検査のみ
"""
import re
import sys

DISPLAY_OPEN = re.compile(r'^\s*\$\$\s*$')
# 変換済みスパン（$`...`$）を表す
CONVERTED = re.compile(r'\$`[^`\n]*`\$')
# 未変換のインライン数式（変換済みを除去したうえで探す）
LEGACY_INLINE = re.compile(r'\$(?!\$)([^\n$]+?)\$(?!\$)')
# インラインコードスパン（`...`）— 中の $ は数式ではない
CODE_SPAN = re.compile(r'`[^`\n]*`')


def convert_inline(line):
    """インライン数式 $...$ を $`...`$ に変換する（冪等）。"""
    out = []
    i, n = 0, len(line)
    while i < n:
        # すでに変換済みの $`...`$ はそのままコピー
        if line.startswith('$`', i):
            j = line.find('`$', i + 2)
            if j == -1:
                out.append(line[i:])
                break
            out.append(line[i:j + 2])
            i = j + 2
            continue
        # インラインコードスパンはそのままコピー
        if line[i] == '`':
            j = line.find('`', i + 1)
            if j != -1:
                out.append(line[i:j + 1])
                i = j + 1
                continue
        # 未変換の $...$ を変換
        if line[i] == '$' and not line.startswith('$$', i):
            j = line.find('$', i + 1)
            if j > i + 1:
                seg = line[i + 1:j]
                if '`' not in seg:
                    out.append('$`' + seg + '`$')
                    i = j + 1
                    continue
        out.append(line[i])
        i += 1
    return ''.join(out)


def find_unconverted(line):
    """未変換の $...$ を返す（変換済みの $`...`$ は取り除いてから探す）。"""
    rest = CODE_SPAN.sub('', CONVERTED.sub('', line))
    return LEGACY_INLINE.search(rest)


def convert(text):
    """テキスト全体を変換し、(変換後テキスト, 統計) を返す。"""
    lines = text.split('\n')
    out = []
    in_fence = False
    in_display = False
    buf = []
    stats = {'blocks': 0, 'inline': 0}

    for line in lines:
        # コードフェンスの開閉（数式ブロックの外にいるときだけ意味を持つ）
        if not in_display and line.lstrip().startswith('```'):
            if in_fence:
                in_fence = False
            else:
                in_fence = True
            out.append(line)
            continue

        if in_fence:
            out.append(line)
            continue

        if not in_display and DISPLAY_OPEN.match(line):
            in_display = True
            buf = []
            continue

        if in_display:
            if DISPLAY_OPEN.match(line):
                # ブロック終了
                content = [b.rstrip() for b in buf]
                while content and not content[0]:
                    content.pop(0)
                while content and not content[-1]:
                    content.pop()
                out.append('```math')
                out.extend(content)
                out.append('```')
                stats['blocks'] += 1
                in_display = False
                buf = []
            else:
                buf.append(line)
            continue

        new_line = convert_inline(line)
        if new_line != line:
            stats['inline'] += len(LEGACY_INLINE.findall(CONVERTED.sub('', line)))
        out.append(new_line)

    if in_display:
        raise ValueError('閉じられていない数式ブロック（$$）があります')
    if in_fence:
        raise ValueError('閉じられていないコードフェンスがあります')

    return '\n'.join(out), stats


def check(text):
    """変換漏れ・不整合を検査して問題のリストを返す。"""
    issues = []
    lines = text.split('\n')
    in_fence = False
    in_display = False

    for i, line in enumerate(lines, 1):
        if not in_display and line.lstrip().startswith('```'):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        if DISPLAY_OPEN.match(line):
            issues.append(f'L{i}: 未変換の $$ ブロック')
            in_display = not in_display
            continue
        if in_display:
            continue
        m = find_unconverted(line)
        if m:
            issues.append(f'L{i}: 未変換のインライン数式: {line.strip()[:60]}')

    if in_fence:
        issues.append('コードフェンスが閉じられていません')
    return issues


def main(argv):
    only_check = '--check' in argv
    files = [a for a in argv if not a.startswith('--')]
    if not files:
        print(__doc__)
        return 2

    total_b = total_i = 0
    failed = 0
    for path in files:
        with open(path, encoding='utf-8') as f:
            text = f.read()

        if only_check:
            issues = check(text)
            status = 'OK' if not issues else f'{len(issues)} 件の未変換'
            print(f'{path}: {status}')
            for s in issues[:10]:
                print('   ', s)
            failed += 1 if issues else 0
            continue

        new_text, stats = convert(text)
        if new_text != text:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new_text)
        issues = check(new_text)
        print(f'{path}: ブロック {stats["blocks"]} 件 / インライン {stats["inline"]} 件'
              + (f'  ※ 残存 {len(issues)}' if issues else ''))
        for s in issues[:5]:
            print('   ', s)
        total_b += stats['blocks']
        total_i += stats['inline']
        failed += 1 if issues else 0

    if not only_check:
        print(f'合計: ブロック {total_b} 件 / インライン {total_i} 件を変換')
    return 1 if failed else 0


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
