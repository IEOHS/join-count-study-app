#!/usr/bin/env bash
#
# org_to_html.sh — .org を「数式が正しく表示される」HTML に変換する
#
# なぜ専用スクリプトが必要か:
#   pandoc の既定の HTML 出力では、\frac や \binom などを含む数式の
#   変換に失敗し、生の TeX（\[ ... \]）がそのまま本文に出てしまう。
#   --mathjax か --mathml を明示すると正しく出力される。
#
#   --mathjax : TeX をそのまま残し MathJax(CDN) で描画（高品質・要ネット接続）
#   --mathml  : MathML を埋め込む（オフラインでも表示可能）
#   --katex   : KaTeX(CDN) で描画
#
# 使い方:
#   tools/org_to_html.sh                    # 全 .org を html/ に変換（mathjax）
#   tools/org_to_html.sh --mathml           # オフライン向け
#   tools/org_to_html.sh README.org -o out  # 個別ファイル
#
set -euo pipefail

METHOD="--mathjax"
OUTDIR="html"
FILES=()

usage() {
  sed -n '3,20p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --mathjax) METHOD="--mathjax"; shift ;;
    --mathml)  METHOD="--mathml";  shift ;;
    --katex)   METHOD="--katex";   shift ;;
    -o|--outdir) OUTDIR="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    --) shift; while [ $# -gt 0 ]; do FILES+=("$1"); shift; done ;;
    -*) echo "不明なオプション: $1" >&2; exit 2 ;;
    *) FILES+=("$1"); shift ;;
  esac
done

if ! command -v pandoc >/dev/null 2>&1; then
  echo "エラー: pandoc が見つかりません" >&2
  exit 1
fi

if [ ${#FILES[@]} -eq 0 ]; then
  while IFS= read -r f; do FILES+=("$f"); done < <(find . -name '*.org' -not -path './.git/*' -not -path "./${OUTDIR}/*" | sort)
fi

mkdir -p "$OUTDIR"

fail=0
for f in "${FILES[@]}"; do
  if [ ! -f "$f" ]; then
    echo "スキップ（無い）: $f" >&2
    continue
  fi
  base=$(basename "$f" .org)
  out="$OUTDIR/$base.html"

  # 数式を含むため、必ず METHOD を付けて変換する
  if err=$(pandoc -s "$METHOD" -f org -t html "$f" -o "$out" 2>&1); then
    if [ -n "$err" ]; then
      echo "  警告あり: $f"
      echo "$err" | sed 's/^/    /'
    fi
    echo "生成: $out ($(wc -c < "$out") bytes)"
  else
    echo "失敗: $f" >&2
    echo "$err" | sed 's/^/    /' >&2
    fail=1
  fi
done

echo "完了（方式: ${METHOD#--}, 出力先: $OUTDIR/）"
exit $fail
