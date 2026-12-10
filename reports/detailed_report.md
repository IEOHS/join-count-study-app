# Join-Count 検定 詳細技術レポート
### — 空間カテゴリカルデータの自己相関検定：理論・導出・多値拡張・実装 —

> 対象読者：空間統計を扱うデータサイエンティスト、GIS エンジニア、大学院生・研究者
> 本レポートの数式はすべて `tools/verify_joincount.py` により、小規模格子の**完全列挙**（free / non-free、2〜4 色、rook / queen、fixed / torus）で数値的に検証済みです（第 8 章）。

---

## 目次

1. [Join-Count 検定とは](#1-join-count-検定とは)
2. [記号と定式化](#2-記号と定式化)
3. [サンプリングモデルと帰無仮説](#3-サンプリングモデルと帰無仮説)
4. [モーメントの導出](#4-モーメントの導出)
5. [検定の構成](#5-検定の構成)
6. [多値（k 色）への拡張](#6-多値k-色への拡張)
7. [実装](#7-実装)
8. [数値検証](#8-数値検証)
9. [限界・注意点・拡張](#9-限界注意点拡張)
10. [参考文献](#10-参考文献)

---

## 1. Join-Count 検定とは

### 1.1 位置づけ

空間的自己相関（spatial autocorrelation）の検定は、データの尺度水準によって使い分けられます。

| データ | 代表手法 | 統計量の考え方 |
|---|---|---|
| 連続値（間隔・比率） | Moran's $`I`$、Geary's $`C`$ | 近傍との値の類似度（積・差の二乗） |
| 順序尺度 | 順位相関型の $`I`$ | ランクの類似度 |
| **名義尺度（カテゴリ）** | **Join-Count 検定** | **隣接ペアの「同カテゴリ／異カテゴリ」の度数** |

Join-Count 検定は、Moran's $`I`$ の「積」の考え方をカテゴリデータに特化させたものと見ることもできます。実際、2 値データに 0/1 を代入した Moran's $`I`$ と Join-Count は漸近的に同等な情報を持ちますが、Join-Count は

- 度数（カウント）に基づくため**解釈が直接的**（「同色の隣接が何本」）
- カテゴリ数 $`k\ge 3`$ でも**ペアごとの内訳**が得られる
- **超幾何（置換）モデル**に基づく厳密な検定が可能

という利点があります。

### 1.2 直感的な意味

格子状の地図を考え、各セルにカテゴリ（色）が塗られているとします。隣接するセルの組（＝**ジョイン**）をすべて数え上げると、

- **同色ジョイン**（BB, WW, …）が多い → 同じカテゴリが**固まっている**（正の空間自己相関・クラスタ型）
- **異色ジョイン**（BW, …）が多い → カテゴリが**互い違いに分散**している（負の空間自己相関・チェッカー型）
- どちらでもない → **空間的ランダム**

Join-Count 検定は「この偏りは偶然の範囲か」を、帰無モデルの下での期待値・分散と比較して判定します。

### 1.3 歴史

2 値の join count は Moran (1948) の spatial concordance に源流を持ち、Krishna Iyer (1949)、Cliff & Ord (1973, 1981) によって検定理論が整備されました。その後、Upton & Fingleton (1985) がカテゴリ一般化と小標本問題を整理し、現在は R の **spdep**、Python の **PySAL (esda)** に実装されています。局所版（Local Join Count）は Anselin & Li (2019) が提案しています。

---

## 2. 記号と定式化

### 2.1 空間重み（隣接）構造

$`n`$ 個の領域（セル）$`V=\{1,\dots,n\}`$ に対し、隣接関係を重み行列

```math
W=(w_{ij}),\qquad w_{ij}=w_{ji}\ge 0,\quad w_{ii}=0
```

で表します。本レポートの主対象は**二値隣接行列**

```math
w_{ij}=\begin{cases}1 & i \text{ と } j \text{ が隣接}\\ 0 & \text{otherwise}\end{cases}
```

です（距離減衰重みへの拡張は §9.3）。

格子の場合、隣接の定義は 2 種類が標準的です。

| 名称 | 隣接方向 | 次数（内部セル） |
|---|---|---|
| **Rook（ルーク）** | 上下左右の 4 方向 | 4 |
| **Queen（クイーン）** | 上下左右＋斜め 4 方向 | 8 |

境界条件も 2 種類あります。

- **固定境界（fixed / non-toroidal）**：端のセルは隣接数が減る（実データ的。地図の縁）
- **トーラス境界（toroidal / periodic）**：上下・左右がつながる（縁の効果を除いた理論的設定）

### 2.2 グラフの不変量

隣接関係を単純無向グラフ $`G=(V,E)`$ とみなします。以下が本レポートの中心的役割を果たします。

```math
L=|E|,\qquad k_i=\sum_{j}w_{ij}\ (\text{次数}),\qquad
A_1=\sum_{i}\binom{k_i}{2},\qquad
A_2=\binom{L}{2}-A_1 .
```

- $`L`$：エッジ数＝**全ジョイン数**
- $`A_1`$：**頂点を共有するエッジ対**の個数（$`i`$ を中心とする 2 本の選び方の総和）
- $`A_2`$：**互いに素な（頂点を共有しない）エッジ対**の個数

単純グラフなので「2 本のエッジの関係」は「頂点を 1 つ共有」か「素」かのいずれかであり、
$`\binom{L}{2}=A_1+A_2`$ が常に成り立ちます。**この 3 つの量だけで、任意の格子・任意の穴あき形状・任意の隣接定義に対して厳密な分散が書ける**のが本稿の定式化の利点です。

例：$`6\times6`$ 格子・rook・固定境界では $`n=36,\ L=60,\ A_1=148,\ A_2=1622`$。

なお $`A_1`$ は次数の平方和と

```math
A_1=\frac{1}{2}\Big(\sum_i k_i^2-S_0\Big),\qquad S_0=\sum_i\sum_j w_{ij}=2L
```

の関係にあります。したがって以下の式は、教科書的な $`S_0,S_1,S_2`$ 表記にも翻訳可能です。

### 2.3 統計量

セル $`i`$ のカテゴリを $`c_i\in\{1,\dots,k\}`$、指示変数 $`I_{ir}=\mathbb{1}(c_i=r)`$ とします。2 色（$`B,W`$）の場合の古典的定義は

```math
BB=\tfrac12\sum_i\sum_j w_{ij}\,x_ix_j,\qquad
WW=\tfrac12\sum_i\sum_j w_{ij}\,(1-x_i)(1-x_j),\qquad
BW=L-BB-WW
```

です（$`x_i=\mathbb{1}(c_i=B)`$）。$`k`$ 色への自然な一般化は、ペアを**順序なしで一度だけ**数える規約

```math
\boxed{\;
J_{rr}=\frac12\sum_i\sum_j w_{ij}I_{ir}I_{jr},
\qquad
J_{rs}=\sum_i\sum_j w_{ij}I_{ir}I_{js}\quad(r<s)
\;}
```

で、このとき

```math
L=\sum_{r}J_{rr}+\sum_{r<s}J_{rs}
```

が成立します（各エッジがちょうど 1 回数えられる）。$`k=2`$ では $`J_{BB}=BB,\ J_{WW}=WW,\ J_{BW}=BW`$ です。この規約は R `spdep::joincount.multi` の出力と同じ解釈になります。

> **注（数え方の流儀）**：ソフトウェアによっては $`BB=\sum_i\sum_j w_{ij}x_ix_j`$ と「半分にしない」定義を用います。期待値・分散も同率でスケールするため **$`Z`$ スコアと $`p`$ 値は不変**ですが、生のカウント値は 2 倍異なります。比較時は注意してください。

---

## 3. サンプリングモデルと帰無仮説

Join-Count 検定の帰無仮説は「**空間的ランダム**」、すなわち「セルの位置とカテゴリが無関係」です。これを実現する確率モデルとして 2 つが標準的です。

### 3.1 Free sampling（自由サンプリング／二項・多項モデル）

各セルが**独立に**確率 $`\pi_r`$ でカテゴリ $`r`$ をとる：

```math
P(c_i=r)=\pi_r,\qquad \sum_r \pi_r=1,\qquad c_i \perp c_j .
```

- 各カテゴリのセル数 $`N_r`$ は**確率的に変動**する（多項分布）。
- 生物の存在/不在、疾病の発生、地質ユニットなど「母集団から独立に生成される」状況のモデル。
- 対応する検定は **free sampling test**（独立二項検定）。

### 3.2 Non-free sampling（非自由サンプリング／置換モデル）

各カテゴリのセル数 $`N_r`$ を**固定**し、$`n`$ 個のラベルをランダムに並べ替える：

```math
P(\text{配置})=\frac{1}{\binom{n}{N_1,\dots,N_k}},\qquad \sum_r N_r=n .
```

- $`N_r`$ は観測値に固定（条件付き推論）。
- 「与えられた色の構成比の下で、配置がランダムか」を問う。**土地利用図・選挙区の党派分布など、構成比が意味を持つ場合**に適切。
- 対応する検定は **non-free sampling test**（randomization / permutation test）。

### 3.3 どちらを選ぶか

| 観点 | Free | Non-free |
|---|---|---|
| 構成比 $`\pi`$ | パラメータ（仮定） | 観測値で固定 |
| セル数の変動 | あり | なし |
| 漸近分散 | 大きい（$`N_r`$ の変動を含む） | 小さい（条件付けの効果） |
| 用途 | 発生過程のモデル化 | 地図の配置パターンの検定 |
| 実装 | `sampling="free"` | `sampling="nonfree"` |

実務では **non-free（置換）が既定**の選択肢として推奨されることが多いです。理由は、(1) 観測された構成比を所与として「配置だけ」を問える、(2) 有限母集団に対する厳密な条件付き推論になる、(3) モンテカルロ置換と自然に一致する、ためです。

> **重要**：$`N_r`$ を固定する non-free では、$`J_{rr}`$ は**超幾何分布的**な振る舞いをしますが、エッジ同士が頂点を共有するため**独立ではなく**、単純な超幾何分布には従いません。分散には必ず $`A_1, A_2`$ の補正が必要です（§4.3）。ここを誤ると分散を過小評価し、$`p`$ 値が小さくなりすぎます。

---

## 4. モーメントの導出

### 4.1 基本レンマ（エッジ指示変数分解）

統計量を**エッジごとの指示変数の和**として書くのが見通しの良い方法です。

```math
J=\sum_{e\in E}Z_e,\qquad Z_e=\mathbb{1}(\text{エッジ }e\text{ が条件 }C\text{ を満たす}).
```

$`\mu=\mathbb{E}[Z_e]`$（全エッジで共通、位置に依存しない）、
$`p_{\parallel}=\mathbb{E}[Z_eZ_f]`$（$`e,f`$ が頂点を共有）、
$`p_{\perp}=\mathbb{E}[Z_eZ_f]`$（$`e,f`$ が素）とおくと、

```math
\boxed{\;
\operatorname{Var}(J)=L(\mu-\mu^2)+2A_1(p_{\parallel}-\mu^2)+2A_2(p_{\perp}-\mu^2)
\;}
```

が成り立ちます。導出は

```math
\operatorname{Var}\Big(\sum_e Z_e\Big)=\sum_e\operatorname{Var}(Z_e)+2\sum_{e<f}\operatorname{Cov}(Z_e,Z_f)
```

で、$`\operatorname{Cov}(Z_e,Z_f)=p_{\bullet}-\mu^2`$、$`e<f`$ の組が $`A_1`$ 個（共有）と $`A_2`$ 個（素）に分かれることから直ちに得られます。$`Z_e\in\{0,1\}`$ より $`\operatorname{Var}(Z_e)=\mu-\mu^2`$ です。

**以後、各統計量について $`\mu,p_{\parallel},p_{\perp}`$ を求めれば分散が確定します。** これが本稿の計算の骨格です。

### 4.2 Free sampling の場合

#### (a) 同色ジョイン $`J_{rr}`$

$`Z_e=\mathbb{1}(c_i=c_j=r)`$ について、独立性から

```math
\mu=\pi_r^2,\qquad p_{\parallel}=\pi_r^3,\qquad p_{\perp}=\pi_r^4 .
```

（共有エッジは 3 頂点すべてが $`r`$、素なエッジは 4 頂点が独立に $`r`$。）

```math
\boxed{
\mathbb{E}[J_{rr}]=L\pi_r^2,\qquad
\operatorname{Var}(J_{rr})=L(\pi_r^2-\pi_r^4)+2A_1(\pi_r^3-\pi_r^4)
}
```

2 値の古典式（$`p=\pi_B`$）と一致することを確認します。$`A_1=(\sum_i k_i^2-2L)/2`$ を代入すると

```math
\operatorname{Var}(BB)=Lp^2q^2+p^3q\sum_i k_i^2,\qquad q=1-p
```

となり、Cliff & Ord の free sampling 分散の標準形になります。

#### (b) 異色ジョイン $`J_{rs}`$（$`r\ne s`$）

$`Z_e=\mathbb{1}(\{c_i,c_j\}=\{r,s\})=\mathbb{1}(c_i=r)I_{jr}+\mathbb{1}(c_i=s)I_{jr}`$ について

```math
\mu=2\pi_r\pi_s .
```

共有エッジ（$`i`$ 共有、$`j,k`$ が他端）では、$`i`$ が $`r`$ で $`j,k`$ が $`s`$、または $`i`$ が $`s`$ で $`j,k`$ が $`r`$ の 2 通りだけが積を 1 にするので

```math
p_{\parallel}=\pi_r\pi_s^2+\pi_s\pi_r^2=\pi_r\pi_s(\pi_r+\pi_s),
```

素なエッジでは独立に $`\mu^2=4\pi_r^2\pi_s^2`$ ですが、これは $`p_\perp`$ の定義上そのまま用います。したがって

```math
\boxed{
\mathbb{E}[J_{rs}]=2L\pi_r\pi_s,\qquad
\operatorname{Var}(J_{rs})=L(2\pi_r\pi_s-4\pi_r^2\pi_s^2)+2A_1\big(\pi_r\pi_s(\pi_r+\pi_s)-4\pi_r^2\pi_s^2\big)
}
```

#### (c) 同色ジョイン合計 $`S=\sum_r J_{rr}`$

クラスタリングの**全体指標**です。$`S=L-\sum_{r<s}J_{rs}`$ でもあります。
$`s_2=\sum_r\pi_r^2,\ s_3=\sum_r\pi_r^3`$ とおくと

```math
\mathbb{E}[S]=Ls_2,\qquad
\operatorname{Var}(S)=L(s_2-s_2^2)+2A_1(s_3-s_2^2).
```

（素なエッジ対では独立なので $`p_\perp=s_2^2`$、寄与 0。）

### 4.3 Non-free sampling の場合

下降階乗 $`(x)_j=x(x-1)\cdots(x-j+1)`$ を用います。$`n`$ 個から $`j`$ 個を順に選ぶ確率の形が基本です。

#### (a) 同色ジョイン $`J_{rr}`$

```math
\mu=\frac{(N_r)_2}{(n)_2}=:m_2,\qquad
p_{\parallel}=\frac{(N_r)_3}{(n)_3}=:m_3,\qquad
p_{\perp}=\frac{(N_r)_4}{(n)_4}=:m_4 .
```

```math
\boxed{
\mathbb{E}[J_{rr}]=L\,m_2,\qquad
\operatorname{Var}(J_{rr})=L(m_2-m_2^2)+2A_1(m_3-m_2^2)+2A_2(m_4-m_2^2)
}
```

$`m_2`$ は「2 点がともに $`r`$ である確率」で、$`\pi_r^2`$ の有限母集団版（$`1/n`$ 補正つき）です。

#### (b) 異色ジョイン $`J_{rs}`$

```math
\nu=\frac{N_rN_s}{(n)_2},\qquad \mu=2\nu,
```
```math
p_{\parallel}=\frac{N_rN_s(N_s-1)+N_sN_r(N_r-1)}{(n)_3}=\nu\cdot\frac{N_r+N_s-2}{n-2},
```
```math
p_{\perp}=\frac{4\,(N_r)_2(N_s)_2}{(n)_4}
```

（素な 2 エッジの向きの自由度が $`2\times2=4`$）。したがって

```math
\boxed{
\mathbb{E}[J_{rs}]=2L\nu,\qquad
\operatorname{Var}(J_{rs})=L(2\nu-4\nu^2)+2A_1(p_\parallel-4\nu^2)+2A_2(p_\perp-4\nu^2)
}
```

#### (c) 同色ジョイン合計 $`S`$

ここが最も間違えやすい箇所です。free sampling と異なり、**素なエッジ対は独立ではありません**。すなわち $`p_\perp\ne s_2^2`$ です。正しくは

```math
p_\perp^{S}=\frac{\sum_r (N_r)_4+\sum_{r\ne s}(N_r)_2(N_s)_2}{(n)_4}
```

（4 頂点がすべて同色、または 2 色に 2 個ずつ分かれる場合の総和）。これを用いて

```math
\mathbb{E}[S]=L\,s_2',\quad
\operatorname{Var}(S)=L(s_2'-s_2'^2)+2A_1(s_3'-s_2'^2)+2A_2(p_\perp^{S}-s_2'^2),
```

```math
s_2'=\sum_r m_2^{(r)},\qquad s_3'=\sum_r m_3^{(r)} .
```

$`s_2^2`$ をそのまま使うと分散が負になることすらあります（実際、検証スクリプトの初期実装で負値を観測し、この補正で解決しました）。直感的には「$`N_r`$ を固定すると、4 頂点がすべて同色になる事象は独立の場合より起こりにくい（色の在庫が有限だから）」という負の相関です。

### 4.4 期待値の意味（効果量）

期待値は「完全ランダムなら何本のジョインが期待されるか」を与えます。比率

```math
R_{rr}=\frac{J_{rr}}{\mathbb{E}[J_{rr}]},\qquad R_{rs}=\frac{J_{rs}}{\mathbb{E}[J_{rs}]}
```

は**効果量**として有用です。$`R>1`$ は「期待より多い」ことを意味し、$`Z`$ スコアが有意でも $`R\approx1.02`$ なら実質的意味は小さい、といった判断ができます。

---

## 5. 検定の構成

### 5.1 漸近正規検定（Z スコア）

```math
Z=\frac{J_{\text{obs}}-\mathbb{E}[J]}{\sqrt{\operatorname{Var}(J)}}\ \xrightarrow{d}\ \mathcal{N}(0,1)
```

両側 $`p=2\,(1-\Phi(\lvert Z\rvert))`$、上側 $`p=1-\Phi(Z)`$。

**解釈**（$`J_{rr}`$ について）

| $`Z`$ | 解釈 |
|---|---|
| $`Z\gg 1`$（例 $`>1.96`$） | 同色ジョインが期待より多い → **正の空間自己相関（クラスタ型）** |
| $`Z\approx 0`$ | 空間的ランダム |
| $`Z\ll -1`$（例 $`<-1.96`$） | 同色ジョインが期待より少ない → **負の空間自己相関（分散・チェッカー型）** |

$`J_{rs}`$ については、$`Z>0`$ が「2 色が**接触しやすい**（親和的）」、$`Z<0`$ が「**接触しにくい**（排他的・棲み分け）」に対応します。

### 5.2 漸近近似の限界

正規近似が破綻しやすいのは

- $`L`$ が小さい、または $`\mathbb{E}[J]`$ が小さい（$`\lesssim 5`$）
- $`\pi_r`$ が 0 または 1 に近い（**退化**：$`N_r<2`$ なら $`J_{rr}\equiv0`$ で分散 0）
- 色数が多く 1 色あたりのセルが少ない（20 色など）
- エッジの依存が強い（次数の大きい queen 隣接、密な重み）

の場合です。分散が 0 に近いときは $`Z`$ が爆発するので、**分散が 0 なら検定を実施しない**（＝判定不能）というガードが必要です。

### 5.3 モンテカルロ置換検定（推奨）

分布の形を仮定せず、**厳密（条件付き）検定**を行う方法です。non-free モデルに自然に対応します。

1. 観測された色ラベルを $`c=(c_1,\dots,c_n)`$ とする（セル数 $`N_r`$ は固定）。
2. ラベルを一様ランダムに並べ替えて $`c^{(m)}`$ を作る。
3. 各 $`m`$ で $`J^{(m)}`$ を計算。これを $`M`$ 回（例 999, 4999 回）繰り返す。
4. 経験的 $`p`$ 値：

```math
\hat p=\frac{1+\#\{m: J^{(m)}\ge J_{\text{obs}}\}}{M+1}
```

（分子の $`+1`$ は観測値自身を含めるため。$`p`$ 値が 0 にならないための慣例。）

片側・両側は、$`\lvert J^{(m)}-\mathbb{E}[H_0]\rvert\ge\lvert J_{\text{obs}}-\mathbb{E}[H_0]\rvert`$ の割合としても計算できます。

**利点**：正規近似不要、分散 0 の縮退にも対応（その場合 $`p=1`$ になり「判定不能」と整合）。**欠点**：計算コスト、乱数による揺らぎ（$`M+1`$ の粒度）。

### 5.4 検出力とサンプルサイズ

検出力は「シグナルの大きさ $`\times\sqrt{L}`$」で効いてきます。$`n`$ が小さい（$`6\times6`$ 程度）と、完全クラスタとランダムの差でも $`Z\sim3`$ 程度にしかならず、逆に大きな格子では僅かな偏りでも有意になります。**$`p`$ 値だけでなく $`R`$（効果量）と可視化を併用**すべき理由です。

---

## 6. 多値（k 色）への拡張

### 6.1 統計量の全体像

$`k`$ 色（$`k\le 20`$ を想定）では、結果は $`k\times k`$ の**ジョイン行列** $`J=(J_{rs})`$ にまとまります。対称行列で、対角成分が同色、非対角が異色です。

- **対角（$`J_{rr}`$）**：色 $`r`$ の凝集度。$`k`$ 個の独立な検定として扱えるが、**互いに負の相関**を持つ（$`S=\sum_r J_{rr}\le L`$ の制約）。
- **非対角（$`J_{rs}`$）**：2 色の隣接選好。$`\binom{k}{2}`$ 個。合計 $`\sum_{r<s}J_{rs}=L-S`$。
- **全体（$`S`$）**：地図全体のカテゴリ混在度。$`S`$ が大きい＝境界が少ない＝大きなパッチからなる。

### 6.2 期待値・分散の一般式

§4 の結果を整理すると（$`\pi_r`$ は free、$`N_r`$ は non-free）：

| 統計量 | Free: $`\mathbb{E}`$ | Non-free: $`\mathbb{E}`$ |
|---|---|---|
| $`J_{rr}`$ | $`L\pi_r^2`$ | $`L\,(N_r)_2/(n)_2`$ |
| $`J_{rs}`$ | $`2L\pi_r\pi_s`$ | $`2L\,N_rN_s/(n)_2`$ |
| $`S`$ | $`L\sum_r\pi_r^2`$ | $`L\sum_r (N_r)_2/(n)_2`$ |

分散は §4.1 のレンマに $`(\mu,p_\parallel,p_\perp)`$ を代入して得られます（§4.2, §4.3 の表）。

### 6.3 多重比較

$`k=20`$ なら $`\binom{20}{2}=190`$ 個のペア検定になります。何も補正しなければ、有意水準 5% で約 9.5 個が偶然「有意」になります。

- **Bonferroni**：$`\alpha'=\alpha/m`$（$`m`$ は検定数）。保守的だが単純。
- **Benjamini–Hochberg (FDR)**：探索的分析ではこちらが実用的。
- **全体検定を先に行う**：$`S`$（同色合計）や、後述の多項型統計量で「全体としてランダムか」を検定し、棄却された場合にのみ個別ペアを解釈する**階層的アプローチ**が推奨されます。

### 6.4 全体検定の候補

1. **$`S`$ の Z 検定**：同色ジョインの過多／過少。直感的で頑健。
2. **多項型（ピアソン型）統計量**：

```math
X^2=\sum_{r\le s}\frac{(J_{rs}-\mathbb{E}[J_{rs}])^2}{\mathbb{E}[J_{rs}]}
```

を計算し、置換分布（または $`\chi^2`$ 近似）で評価。ただし $`J_{rs}`$ 間の相関が強いため、自由度の決め方は自明でなく、**置換分布を使うのが安全**です。

3. **モンテカルロ**：$`S`$ または $`X^2`$ の置換分布を直接使う。

### 6.5 局所版（Local Join Count）

全体統計量は「どこで」クラスタがあるかを教えません。局所統計量（Anselin & Li 2019）は各セル $`i`$ について

```math
\mathrm{LJC}_i=\sum_j w_{ij}\,I_{ir}I_{jr}
```

を計算し、条件付き置換（$`i`$ の色を固定し他をシャッフル）で各セルの有意性を評価します。20 色の場合も「色 $`r`$ のホットスポット」を地図上に描けます。本アプリでは全体統計量に絞りますが、拡張の第一候補です。

---

## 7. 実装

### 7.1 アルゴリズム（擬似コード）

```
build_graph(w, h, neigh, boundary):
    E = {}
    for each cell (r,c):
        for each direction d in DIRS[neigh]:
            (r', c') = step(r, c, d, boundary)
            if valid and (r,c) != (r',c'):
                E.add(sorted_pair(id(r,c), id(r',c')))
    return E

invariants(n, E):
    L = |E|
    k_i = degree
    A1 = sum C(k_i, 2)
    A2 = C(L,2) - A1

count_joins(colors, E, k):
    J = zeros(k,k)
    for (a,b) in E:
        if colors[a] == colors[b]: J[ca,ca] += 1
        else:                      J[min,max] += 1
    return J

z_test(J_obs, mu, var):
    if var <= eps: return None          # 判定不能
    z = (J_obs - mu) / sqrt(var)
    p_two = 2 * (1 - Phi(|z|))
```

計算量は $`O(n + L)`$。$`20\times20`$ 格子（$`L\approx760`$、queen）でも即時です。置換検定は 1 回あたり $`O(n+L)`$、$`M=999`$ で $`10^6`$ 程度の演算なので、ブラウザでも 1 秒未満です。

### 7.2 Python（PySAL）

```python
import numpy as np
from libpysal.weights import lat2W
from esda.join_counts import Join_Counts

w = lat2W(6, 6, rook=True)          # 6x6 格子・rook
y = np.array([0, 1] * 18)            # 0/1 の2値

jc = Join_Counts(y, w)
print(jc.bb, jc.ww, jc.bw)           # 観測カウント
print(jc.p_sim)                      # 置換検定の p 値
```

`Join_Counts` は 2 値のみを想定しています。多値は、各色について指示変数を作り 2 値の join count を適用する（対角成分）、または自前実装（本レポートの式）が必要です。

### 7.3 R（spdep）

```r
library(spdep)
nb <- cell2nb(6, 6, type = "rook")
lw <- nb2listw(nb, style = "B")       # 二値重み

x <- rep(c(0, 1), 18)
joincount.test(factor(x), lw, sampling = "nonfree")
joincount.multi(factor(x), lw)         # BB, BW, WW をまとめて

# 多値（3色以上）
y <- factor(sample(1:3, 36, replace = TRUE))
joincount.multi(y, lw)                 # 全ペアのジョイン行列
```

`joincount.multi` は §2.3 の規約で全ペアを出力します。`sampling` 引数（`"free"` / `"nonfree"`）は `joincount.test` / `joincount.multi` で指定できます。

### 7.4 実装上の落とし穴

| 落とし穴 | 症状 | 対策 |
|---|---|---|
| エッジの二重カウント | 期待値が 2 倍 | 対称行列は $`i<j`$ のみ、または $`w`$ の半分規約を統一 |
| 対角 $`w_{ii}`$ の混入 | 同色カウントが水増し | $`w_{ii}=0`$ を保証 |
| 穴あき領域 | 次数が変わり分散がずれる | 空セルを除外して $`E`$ を再構成（本アプリは対応） |
| 分散 0 | $`Z=\infty`$ | 検定スキップ |
| 非対称 $`W`$ | 期待値の対称性が崩れる | 本稿の式は対称を仮定。非対称なら $`W+W^\top`$ を 2 で割る |
| 行標準化 $`W`$ | カウントが非整数に | Join-Count では**二値重み**が原則 |

---

## 8. 数値検証

`tools/verify_joincount.py` は、小規模格子について**全配置を列挙**し、理論式（§4）と実測の平均・分散を比較します（`python3 tools/verify_joincount.py`）。

### 8.1 検証結果（実行ログ要約）

```
[1] free sampling（二項/多項モデル）: 全列挙との一致
  2x2 rook  fixed k=2 pi=[0.3, 0.7]          PASS (max|err|=2.44e-15)
  3x2 rook  fixed k=2 pi=[0.5, 0.5]          PASS (max|err|=0.00e+00)
  3x2 queen torus k=2 pi=[0.2, 0.8]          PASS (max|err|=2.13e-14)
  3x3 rook  fixed k=3 pi=[0.2, 0.3, 0.5]     PASS (max|err|=1.62e-12)
  3x3 queen fixed k=3 pi=[1/3, 1/3, 1/3]     PASS (max|err|=1.87e-11)
  2x3 rook  torus k=4 pi=[0.1,...,0.4]       PASS (max|err|=2.84e-14)
  1x4 rook  fixed k=2 pi=[0.6, 0.4]          PASS (max|err|=6.66e-16)

[2] non-free sampling（置換モデル）: 全列挙との一致
  2x2 rook  fixed k=2 N=[2, 2]       (6 configs)     PASS (max|err|=1.11e-16)
  3x2 rook  fixed k=2 N=[3, 3]       (20 configs)    PASS (max|err|=8.88e-16)
  2x2 queen fixed k=3 N=[2, 1, 1]    (12 configs)    PASS (max|err|=8.33e-17)
  3x3 rook  fixed k=2 N=[4, 5]       (126 configs)   PASS (max|err|=6.22e-15)
  3x3 queen fixed k=3 N=[3, 3, 3]    (1680 configs)  PASS (max|err|=1.55e-15)
  2x3 rook  torus k=2 N=[2, 4]       (15 configs)    PASS (max|err|=1.53e-15)
  1x5 rook  fixed k=3 N=[2, 2, 1]    (30 configs)    PASS (max|err|=3.33e-16)
  4x2 rook  fixed k=4 N=[2,2,2,2]    (2520 configs)  PASS (max|err|=3.33e-16)

[3] モンテカルロ近似（8x8, 5〜6色, 5万回）
  free / non-free ともに PASS（|Z| < 5）
```

### 8.2 ゴールデン値

$`6\times6`$・rook・固定境界（$`n=36,\ L=60,\ A_1=148,\ A_2=1622`$）、$`N_B=N_W=18`$（non-free）：

| 統計量 | 期待値 | 分散 |
|---|---|---|
| $`J_{BB}`$ | 14.5714285714 | 4.5929499072 |
| $`J_{BW}`$ | 30.8571428571 | 14.2575139147 |
| $`S`$（同色合計） | 29.1428571429 | 14.2575139147 |

整合性チェック：$`\mathbb{E}[J_{BW}]+\mathbb{E}[S]=30.857+29.143=60=L`$ ✓

### 8.3 検証で見つかった誤りの記録

1. **置換モデルでの $`p_\perp=s_2^2`$ の誤用**：素なエッジ対の独立を仮定すると分散が負になる。
2. **列挙の順列漏れ**：色の割当を「個数の組」だけで列挙していた（初期実装のバグ）。
→ いずれも修正済みで、現在は全ケースで厳密一致（誤差 $`10^{-11}`$ 以下）。

---

## 9. 限界・注意点・拡張

### 9.1 統計的限界

- **帰無モデルの選択が結論を変える**：free と non-free で分散が異なり、$`Z`$ が変わる。事前に決め、報告する。
- **正規近似の破綻**：小標本・低頻度色では必ずモンテカルロを併用。
- **多重比較**：$`k`$ 色では必ず問題になる。FDR か階層的検定。
- **MAUP（可変面域単位問題）**：格子の区切り方で結果が変わる。感度分析を。
- **境界効果**：固定境界では縁のセルの次数が小さく、分散に影響。トーラスとの比較で確認できる。
- **因果ではない**：空間的自己相関は「配置の偏り」であって、拡散や相互作用の証明ではない。

### 9.2 検出力の直感

同色ジョインの検出力は、パッチの境界長に依存します。大きなパッチ 1 個と小さなパッチ多数では、同色ジョイン数が同じでも意味が違います。**境界長（＝異色ジョイン数）と併記**すると解釈が安定します。

### 9.3 拡張

1. **距離減衰重み**：$`w_{ij}=f(d_{ij})`$（例 $`e^{-\alpha d}`$）にすると「カウント」ではなく「重み付きジョイン」になり、$`A_1,A_2`$ の代わりに $`W`$ の積和（$`S_1,S_2`$ 型）が必要。連続値版の導出は同様のレンマで可能。
2. **高次近傍**：$`W^2`$ などを使うと 2 次隣接のジョインを数えられる。
3. **時空間**：時間方向の隣接を加えた 3 次元格子。
4. **局所統計量**：§6.5。
5. **ベイズ／階層モデル**：小地域の不安定性を扱う（BYM など）。
6. **不確実性つきカテゴリ**：分類誤差を考慮した join count（誤分類行列を入れる）。

---

## 10. 参考文献

- Moran, P.A.P. (1948). The interpretation of statistical maps. *Journal of the Royal Statistical Society B*, 10, 243–251.
- Krishna Iyer, P.V. (1949). The first and second moments of some probability distributions arising from points on a lattice. *Biometrika*, 36, 135–141.
- Cliff, A.D. & Ord, J.K. (1973). *Spatial Autocorrelation*. Pion.
- **Cliff, A.D. & Ord, J.K. (1981). *Spatial Processes: Models and Applications*. Pion.** — Join-Count の標準的定式化（free / non-free のモーメント）。
- Upton, G.J.G. & Fingleton, B. (1985). *Spatial Data Analysis by Example, Vol. 1*. Wiley. — カテゴリ一般化、小標本。
- Anselin, L. (1995). Local indicators of spatial association—LISA. *Geographical Analysis*, 27, 93–115.
- Anselin, L. & Li, X. (2019). Operational local join count statistics for cluster detection. *Journal of Geographical Systems*, 21, 189–210.
- Bivand, R., Pebesma, E. & Gómez-Rubio, V. (2013). *Applied Spatial Data Analysis with R* (2nd ed.). Springer. — `spdep` の実装と解釈。
- Rey, S.J. & Anselin, L. (2010). PySAL: A Python library of spatial analytical methods. *Review of Regional Studies*, 37, 5–27.
- Cressie, N. (1993). *Statistics for Spatial Data* (rev. ed.). Wiley.

---

### 付録：本レポートの式と実装の対応

| 式 | 実装箇所 |
|---|---|
| グラフ不変量 $`L,A_1,A_2`$ | `tools/verify_joincount.py: invariants()` / `app/src/joincount.js` |
| free モーメント | `theory_free()` |
| non-free モーメント | `theory_nonfree()` |
| 置換検定 | `app/src/mc.js` |
| 全列挙検証 | `verify_joincount.py: exact_test_*()` |
