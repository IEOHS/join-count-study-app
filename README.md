# Join-Count 検定 学習プロジェクト

空間統計解析における **Join-Count 検定（ジョイン・カウント検定）** の
技術レポート・入門解説・インタラクティブな学習用 Web アプリをまとめたリポジトリです。

```
.
├── SPECIFICATION.md              # プロジェクト仕様書
├── reports/
│   ├── detailed_report.md        # 詳細技術レポート（数理・導出・実装）
│   ├── detailed_report.org       # Emacs org-mode 形式
│   ├── beginner_guide.md         # 初心者向け解説
│   └── beginner_guide.org        # Emacs org-mode 形式
├── docs/
│   ├── app_manual.md             # アプリの操作説明書（画面・操作・読み方・FAQ）
│   └── app_manual.org            # Emacs org-mode 形式
├── app/                          # インタラクティブ学習アプリ（依存なし・オフライン動作）
│   ├── index.html
│   ├── assets/styles.css
│   └── src/
│       ├── palette.js            # 20色パレット
│       ├── weights.js            # 隣接グラフ（rook/queen, fixed/torus）
│       ├── joincount.js          # 統計量・理論モーメント・検定
│       ├── mc.js                 # モンテカルロ置換検定
│       ├── grid.js               # 盤面描画・ポインタ操作
│       ├── charts.js             # ヒストグラム描画
│       └── main.js               # UI とイベント
├── tools/
│   ├── verify_joincount.py       # 理論式の完全列挙検証（純 Python）
│   ├── convert_to_org.py         # Markdown -> Emacs org 変換ツール
│   └── org_to_html.sh            # org -> HTML（数式オプション付き）
└── tests/
    ├── test_core.js              # 計算コアの検証（Node）
    ├── dom_stub.js               # 最小 DOM スタブ
    └── ui_test.js                # UI ロジックの検証（Node）
```

## アプリの起動

ビルド不要・外部依存なしです。

```bash
# そのまま開く
xdg-open app/index.html        # macOS: open app/index.html

# もしくはローカルサーバ経由
python3 -m http.server 8000 --directory app
# → http://localhost:8000/
```

> 画面の見方・全機能の使い方・用語・トラブルシューティングは
> **[`docs/app_manual.md`](docs/app_manual.md)（操作説明書）** にまとめています。
> アプリ上部の「使い方」ボタンからも簡易ヘルプを開けます。

### できること

- **最大 20 色**のカテゴリでセルを塗り分け（ペン / バケツ / スポイト / 消しゴム）
- 盤面サイズ 6〜20、**ルーク / クイーン**隣接、**固定 / トーラス**境界
- クラスタ・チェッカー・ランダム・縞・土地利用風・多色クラスタなどの**プリセット**
- リアルタイムで **J_rr / J_rs / Z / p / 効果量** を表示
- **ジョイン行列**（件数 / Z スコアのヒートマップ、ペアをクリックで境界をハイライト）
- **モンテカルロ置換検定**（帰無分布ヒストグラム＋正規近似曲線＋観測値）
- **free / non-free** サンプリングモデルの切替
- 空セル（消しゴム）は解析から除外（穴あき領域に対応）
- ボタン・見出しにマウスを乗せると**解説がポップアップ表示**（キーボードフォーカスにも対応）

## Emacs Org-mode ファイルについて

本リポジトリ内の主要ドキュメント（レポート 2 本、操作説明書、仕様書、README）は、
Markdown 形式に加えて **Emacs で快適に閲覧・折りたたみができる Org-mode 形式（`.org`）** も同梱しています。

- 数式は LaTeX の標準記法（インライン用・ディスプレイ用の各デリミタ）で記述しており、Emacs 上で `C-c C-x C-l`（org-latex-preview）を実行すると数式プレビューが機能します。
- Org の強調記法は日本語と直接隣接すると認識されないため、変換時に **半角スペースを自動補正** しています（強調の記号がそのまま本文に出てしまうのを防ぐため）。
- `tools/convert_to_org.py` により、Markdown からいつでも再生成・同期が可能です（pandoc 使用）。

```bash
python3 tools/convert_to_org.py
```

### HTML に変換する（数式を正しく表示するために）

`.org` を HTML にするときは、**数式オプションを必ず指定**してください。
専用スクリプトを用意しています。

```bash
tools/org_to_html.sh            # 既定: --mathjax（高品質・要ネット接続）
tools/org_to_html.sh --mathml   # オフラインでも表示できる MathML で埋め込み
tools/org_to_html.sh README.org -o out   # 個別ファイル・出力先指定
```

> **注意**：`pandoc README.org -o README.html` のようにオプションなしで変換すると、
> `\frac` や `\binom` などを pandoc 内蔵の TeX パーサが解釈できず、
> **数式が生の TeX のまま本文に表示されます**（`--mathjax` / `--mathml` / `--katex` を付ければ解決）。

Emacs から変換する場合は `C-c C-e h o`（`org-html-export-to-html`）で、
MathJax を読み込んだ HTML が出力されます。

## 検証

```bash
python3 tools/verify_joincount.py   # 理論式 vs 完全列挙（free/non-free, 2〜4色）
node tests/test_core.js             # アプリの計算コア vs 完全列挙・ゴールデン値
node tests/ui_test.js               # DOM スタブ上で UI を実行して検証
```

すべて PASS することを確認済みです。

- `verify_joincount.py`：free 7 ケース + non-free 8 ケースを全配置列挙で照合（誤差 < 1e-11）、
  大規模格子ではモンテカルロで近似照合。
- `test_core.js`：JS 実装について同様の全列挙照合、8×8 の MC 照合、
  6×6 のゴールデン値、穴あきグラフ、縮退ケース。
- `ui_test.js`：初期化・プリセット・設定変更・多色・行列・MC・描画操作・ダイアログ。

## 実装メモ（式と規約）

詳細は `reports/detailed_report.md` を参照。要点のみ:

グラフの不変量（$L$＝エッジ数、$k_i$＝次数）:

$$
A_1=\sum_i\binom{k_i}{2},\qquad A_2=\binom{L}{2}-A_1
$$

統計量:

$$
J_{rr}=\tfrac12\sum_i\sum_j w_{ij}I_{ir}I_{jr},\qquad
J_{rs}=\sum_i\sum_j w_{ij}I_{ir}I_{js}\ (r<s),\qquad
L=\sum_r J_{rr}+\sum_{r<s}J_{rs}
$$

分散の一般形（$\mu$＝1 エッジが条件を満たす確率、$p_\parallel,p_\perp$＝共有／独立なエッジ対の同時確率）:

$$
\operatorname{Var}(J)=L(\mu-\mu^2)+2A_1(p_\parallel-\mu^2)+2A_2(p_\perp-\mu^2)
$$

non-free（置換）モデルでは、**互いに素なエッジ対も独立ではない**点に注意
（同色合計 $S$ の分散で $p_\perp\ne(\sum_r\pi_r^2)^2$）。

## 注意

- 本アプリの $p$ 値は漸近正規近似およびモンテカルロによるもので、実務では
  多重比較（色数が多い場合）や効果量の併記を推奨します。
- 統計的有意は因果や機序の証明ではありません。
