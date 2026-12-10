#!/usr/bin/env python3
"""
Join-Count 検定の理論式検証スクリプト（純 Python・外部依存なし）

目的:
  * レポートおよび Web アプリで実装する「多値 k-color Join-Count」の
    期待値・分散の閉形式（free / non-free sampling）を、
    小規模グリッドの完全列挙によって厳密に検証する。
  * あわせて大規模グリッドではモンテカルロで近似検証する。

規約（レポート・アプリと同一）:
  グラフ G=(V,E)。各セルは k 色のいずれか（空セルは除外して E を構成）。
    n     : 割当済みセル数
    L     : エッジ数（= 全ジョイン数）
    k_i   : 頂点 i の次数
    A1    : 頂点を共有する（unordered）エッジ対の数 = sum_i C(k_i,2)
    A2    : 互いに素な（unordered）エッジ対の数 = C(L,2) - A1

  統計量:
    J_rr = # 両端がともに色 r のエッジ          （同色ジョイン）
    J_rs = # 両端が色 r と色 s のエッジ (r<s)   （異色ジョイン）
    L = sum_r J_rr + sum_{r<s} J_rs

free sampling（各セル独立、P(color=r)=pi_r）:
    E[J_rr] = L pi_r^2
    V[J_rr] = L (pi_r^2 - pi_r^4) + 2 A1 (pi_r^3 - pi_r^4)
    E[J_rs] = 2 L pi_r pi_s
    V[J_rs] = L (2 pi_r pi_s - 4 pi_r^2 pi_s^2)
            + 2 A1 (pi_r pi_s (pi_r+pi_s) - 4 pi_r^2 pi_s^2)

non-free sampling（各色のセル数 N_r を固定した置換モデル）:
    m2 = (N_r)_2/(n)_2, m3 = (N_r)_3/(n)_3, m4 = (N_r)_4/(n)_4  （(x)_j は下降階乗）
    E[J_rr] = L m2
    V[J_rr] = L (m2 - m2^2) + 2 A1 (m3 - m2^2) + 2 A2 (m4 - m2^2)
    nu = N_r N_s / (n)_2
    E[J_rs] = 2 L nu
    V[J_rs] = L (2nu - 4nu^2) + 2 A1 (a2 - 4nu^2) + 2 A2 (d2 - 4nu^2)
      a2 = nu (N_r + N_s - 2)/(n-2)
      d2 = 4 (N_r)_2 (N_s)_2/(n)_4
"""
from itertools import combinations, product
from math import comb
import random

# ----------------------------------------------------------------------------
# グラフ構築
# ----------------------------------------------------------------------------

def build_graph(w, h, neigh="rook", boundary="fixed"):
    """グリッドから単純グラフ (n, edge list) を作る。w*h セル。"""
    n = w * h
    if neigh == "rook":
        dirs = [(1, 0), (0, 1)]
    elif neigh == "queen":
        dirs = [(1, 0), (0, 1), (1, 1), (1, -1)]
    else:
        raise ValueError(neigh)

    edges = set()
    for r in range(h):
        for c in range(w):
            for dr, dc in dirs:
                rr, cc = r + dr, c + dc
                if boundary == "torus":
                    rr %= h
                    cc %= w
                if 0 <= rr < h and 0 <= cc < w:
                    a, b = r * w + c, rr * w + cc
                    if a != b:
                        edges.add((min(a, b), max(a, b)))
    return n, sorted(edges)


def invariants(n, edges):
    L = len(edges)
    deg = [0] * n
    for a, b in edges:
        deg[a] += 1
        deg[b] += 1
    A1 = sum(comb(k, 2) for k in deg)
    A2 = comb(L, 2) - A1
    return L, deg, A1, A2

# ----------------------------------------------------------------------------
# 閉形式（理論値）
# ----------------------------------------------------------------------------

def ff(a, j):
    """下降階乗 a_(j) = a(a-1)...(a-j+1)。a<j なら 0。"""
    r = 1
    for i in range(j):
        r *= (a - i)
    return r


def theory_free(L, A1, pi):
    """free sampling における各 J の (期待値, 分散)。dict[(r,s)] = (m,v)。"""
    out = {}
    k = len(pi)
    for r in range(k):
        p = pi[r]
        m = L * p ** 2
        v = L * (p ** 2 - p ** 4) + 2 * A1 * (p ** 3 - p ** 4)
        out[(r, r)] = (m, v)
    for r in range(k):
        for s in range(r + 1, k):
            pr, ps = pi[r], pi[s]
            m = 2 * L * pr * ps
            v = (L * (2 * pr * ps - 4 * pr ** 2 * ps ** 2)
                 + 2 * A1 * (pr * ps * (pr + ps) - 4 * pr ** 2 * ps ** 2))
            out[(r, s)] = (m, v)
    # 同色ジョイン合計 S = sum_r J_rr
    s2 = sum(p ** 2 for p in pi)
    s3 = sum(p ** 3 for p in pi)
    out["same"] = (L * s2, L * (s2 - s2 ** 2) + 2 * A1 * (s3 - s2 ** 2))
    return out


def theory_nonfree(n, L, A1, A2, counts):
    """non-free（置換）サンプリングの (期待値, 分散)。"""
    out = {}
    k = len(counts)
    m2 = [ff(N, 2) / ff(n, 2) for N in counts]
    m3 = [ff(N, 3) / ff(n, 3) if n >= 3 else 0.0 for N in counts]
    m4 = [ff(N, 4) / ff(n, 4) if n >= 4 else 0.0 for N in counts]

    for r in range(k):
        m = L * m2[r]
        v = (L * (m2[r] - m2[r] ** 2)
             + 2 * A1 * (m3[r] - m2[r] ** 2)
             + 2 * A2 * (m4[r] - m2[r] ** 2))
        out[(r, r)] = (m, v)

    for r in range(k):
        for s in range(r + 1, k):
            Nr, Ns = counts[r], counts[s]
            nu = Nr * Ns / ff(n, 2)
            a2 = nu * (Nr + Ns - 2) / (n - 2) if n > 2 else 0.0
            d2 = 4 * ff(Nr, 2) * ff(Ns, 2) / ff(n, 4) if n >= 4 else 0.0
            m = 2 * L * nu
            v = (L * (2 * nu - 4 * nu ** 2)
                 + 2 * A1 * (a2 - 4 * nu ** 2)
                 + 2 * A2 * (d2 - 4 * nu ** 2))
            out[(r, s)] = (m, v)

    m_same = sum(m2)
    m3s = sum(m3)
    # 互いに素な 2 エッジがともに同色である確率（置換モデルでは独立でない）
    #   P = [ sum_r (N_r)_4 + sum_{r!=s} (N_r)_2 (N_s)_2 ] / (n)_4
    p4_same = 0.0
    if n >= 4:
        p4_same = (sum(m4) * ff(n, 4)
                   + sum(ff(counts[r], 2) * ff(counts[s], 2)
                         for r in range(k) for s in range(k) if r != s)) / ff(n, 4)
    out["same"] = (L * m_same,
                   L * (m_same - m_same ** 2)
                   + 2 * A1 * (m3s - m_same ** 2)
                   + 2 * A2 * (p4_same - m_same ** 2))
    return out


# ----------------------------------------------------------------------------
# 観測統計量
# ----------------------------------------------------------------------------

def join_counts(colors, edges, k):
    """colors[i] = 色 index (0..k-1)。J[(r,s)] と same 合計を返す。"""
    J = {}
    for r in range(k):
        for s in range(r, k):
            J[(r, s)] = 0
    for a, b in edges:
        ca, cb = colors[a], colors[b]
        if ca == cb:
            J[(ca, ca)] += 1
        else:
            J[(min(ca, cb), max(ca, cb))] += 1
    J["same"] = sum(J[(r, r)] for r in range(k))
    return J


def sum_stats(vals):
    """列挙した値の (平均, 分散[標本分散ではなく真の分散])。"""
    m = sum(vals) / len(vals)
    v = sum((x - m) ** 2 for x in vals) / len(vals)
    return m, v

# ----------------------------------------------------------------------------
# 全列挙による厳密検証
# ----------------------------------------------------------------------------

def exact_test_free(n, edges, k, pi):
    """free sampling: k^n 通りを確率重み付きで列挙。"""
    L, deg, A1, A2 = invariants(n, edges)
    th = theory_free(L, A1, pi)

    # 期待値・分散を重み付きで計算
    E = {}
    E2 = {}
    total = 0.0
    for assign in product(range(k), repeat=n):
        p = 1.0
        colors = list(assign)
        cnt = [0] * k
        for c in colors:
            p *= pi[c]
            cnt[c] += 1
        total += p
        J = join_counts(colors, edges, k)
        for key, val in J.items():
            E[key] = E.get(key, 0.0) + p * val
            E2[key] = E2.get(key, 0.0) + p * val * val
    ok = True
    worst = 0.0
    for key, (m, v) in th.items():
        em = E[key] / total
        ev = E2[key] / total - em ** 2
        err = max(abs(em - m), abs(ev - v))
        worst = max(worst, err)
        if err > 1e-8:
            ok = False
            print(f"  [FAIL free] {key}: theory=({m:.6f},{v:.6f}) exact=({em:.6f},{ev:.6f})")
    return ok, worst


def exact_test_nonfree(n, edges, k, counts):
    """non-free: 各色 count 固定で全配置を列挙。"""
    L, deg, A1, A2 = invariants(n, edges)
    th = theory_nonfree(n, L, A1, A2, counts)

    vals = {}
    cnt = 0
    for colors in product(range(k), repeat=n):
        tally = [0] * k
        for c in colors:
            tally[c] += 1
        if tally != list(counts):
            continue
        cnt += 1
        J = join_counts(colors, edges, k)
        for key, val in J.items():
            vals.setdefault(key, []).append(val)
    ok = True
    worst = 0.0
    for key, (m, v) in th.items():
        em, ev = sum_stats(vals[key])
        err = max(abs(em - m), abs(ev - v))
        worst = max(worst, err)
        if err > 1e-8:
            ok = False
            print(f"  [FAIL nonfree] {key}: theory=({m:.6f},{v:.6f}) exact=({em:.6f},{ev:.6f})")
    return ok, worst, cnt


def mc_test(free, n, edges, k, pi_or_counts, reps=200000, seed=42):
    rnd = random.Random(seed)
    L, deg, A1, A2 = invariants(n, edges)
    if free:
        th = theory_free(L, A1, pi_or_counts)
        pop = list(range(k))
        weights = pi_or_counts
        colors_pool = None
    else:
        th = theory_nonfree(n, L, A1, A2, pi_or_counts)
        pool = []
        for c, N in enumerate(pi_or_counts):
            pool += [c] * N
        colors_pool = pool

    acc = {}
    for _ in range(reps):
        if free:
            colors = rnd.choices(pop, weights=weights, k=n)
        else:
            colors = pool[:]
            rnd.shuffle(colors)
        J = join_counts(colors, edges, k)
        for key, val in J.items():
            acc.setdefault(key, []).append(val)
    ok = True
    for key, (m, v) in th.items():
        em, ev = sum_stats(acc[key])
        se = (v / reps) ** 0.5
        z = abs(em - m) / se if se > 0 else 0.0
        if z > 5:
            ok = False
            print(f"  [WARN mc] {key}: theory={m:.4f} mc={em:.4f} (z={z:.1f})")
    return ok


# ----------------------------------------------------------------------------
# main
# ----------------------------------------------------------------------------

def main():
    print("=" * 74)
    print("Join-Count 理論式の検証（完全列挙 + モンテカルロ）")
    print("=" * 74)
    fail = 0

    cases_free = [
        (2, 2, "rook", "fixed", 2, [0.3, 0.7]),
        (3, 2, "rook", "fixed", 2, [0.5, 0.5]),
        (3, 2, "queen", "torus", 2, [0.2, 0.8]),
        (3, 3, "rook", "fixed", 3, [0.2, 0.3, 0.5]),
        (3, 3, "queen", "fixed", 3, [1 / 3, 1 / 3, 1 / 3]),
        (2, 3, "rook", "torus", 4, [0.1, 0.2, 0.3, 0.4]),
        (1, 4, "rook", "fixed", 2, [0.6, 0.4]),
    ]
    print("\n[1] free sampling（二項/多項モデル）: 全列挙との一致")
    for w, h, nb, bd, k, pi in cases_free:
        n, edges = build_graph(w, h, nb, bd)
        ok, worst = exact_test_free(n, edges, k, pi)
        print(f"  {w}x{h} {nb:5s} {bd:5s} k={k} pi={pi} -> "
              f"{'PASS' if ok else 'FAIL'} (max|err|={worst:.2e})")
        fail += 0 if ok else 1

    cases_nf = [
        (2, 2, "rook", "fixed", 2, [2, 2]),
        (3, 2, "rook", "fixed", 2, [3, 3]),
        (2, 2, "queen", "fixed", 3, [2, 1, 1]),
        (3, 3, "rook", "fixed", 2, [4, 5]),
        (3, 3, "queen", "fixed", 3, [3, 3, 3]),
        (2, 3, "rook", "torus", 2, [2, 4]),
        (1, 5, "rook", "fixed", 3, [2, 2, 1]),
        (4, 2, "rook", "fixed", 4, [2, 2, 2, 2]),
    ]
    print("\n[2] non-free sampling（置換モデル）: 全列挙との一致")
    for w, h, nb, bd, k, cnts in cases_nf:
        n, edges = build_graph(w, h, nb, bd)
        ok, worst, ncfg = exact_test_nonfree(n, edges, k, cnts)
        print(f"  {w}x{h} {nb:5s} {bd:5s} k={k} N={cnts} ({ncfg} configs) -> "
              f"{'PASS' if ok else 'FAIL'} (max|err|={worst:.2e})")
        fail += 0 if ok else 1

    print("\n[3] モンテカルロ近似（大グリッド, 20万回）")
    n, edges = build_graph(8, 8, "rook", "fixed")
    ok = mc_test(True, n, edges, 5, [0.1, 0.15, 0.2, 0.25, 0.3], reps=50000)
    print(f"  8x8 rook fixed, free, k=5          -> {'PASS' if ok else 'FAIL'}")
    fail += 0 if ok else 1
    n, edges = build_graph(8, 8, "queen", "torus")
    ok = mc_test(False, n, edges, 6, [10, 12, 14, 10, 8, 10], reps=50000)
    print(f"  8x8 queen torus, non-free, k=6     -> {'PASS' if ok else 'FAIL'}")
    fail += 0 if ok else 1

    print("\n[4] 参考値（レポート・アプリのゴールデン値）")
    n, edges = build_graph(6, 6, "rook", "fixed")
    L, deg, A1, A2 = invariants(n, edges)
    th = theory_nonfree(n, L, A1, A2, [18, 18])
    print(f"  6x6 rook fixed: n={n} L={L} A1={A1} A2={A2}")
    print(f"    E[J_BB]={th[(0,0)][0]:.10f}  V[J_BB]={th[(0,0)][1]:.10f}")
    print(f"    E[J_BW]={th[(0,1)][0]:.10f}  V[J_BW]={th[(0,1)][1]:.10f}")
    print(f"    E[same]={th['same'][0]:.10f}  V[same]={th['same'][1]:.10f}")

    print("\n" + "=" * 74)
    print(f"結果: {'全て PASS' if fail == 0 else str(fail) + ' 件 FAIL'}")
    print("=" * 74)
    return 1 if fail else 0


if __name__ == "__main__":
    raise SystemExit(main())
