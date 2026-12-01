# LéviLab : met en forme la grille (mesures régulières, accords, tonalités) à partir de ce que les modèles ont entendu.
# Python pur : testable sur le PC sans carte graphique.

from collections import Counter

VERSION = "b1-2026-12-01"
NOTES = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11, "Cb": 11}
BASSES = {"2": 2, "b3": 3, "3": 4, "4": 5, "5": 7, "b7": 10, "7": 11}
QUAL = {"maj": "", "min": "m", "7": "7", "min7": "m7", "maj7": "maj7", "sus4": "sus4", "sus2": "sus2", "dim": "dim", "aug": "aug", "dim7": "dim7", "hdim7": "m7b5",
        "maj6": "6", "min6": "m6", "9": "9", "min9": "m9", "maj9": "maj9", "11": "7sus4", "13": "13", "sus4(b7)": "7sus4"}
# vocabulaire complet : réunion des listes « submission » et « extended » de lv-chordia
LISTE = ["C:min/b7", "C:min/2", "C:maj/b7", "C:maj/2", "C:maj/4", "C:sus4(b7)", "C:sus2", "C:sus4", "C:13", "C:11", "C:min9", "C:9", "C:maj9", "C:dim7", "C:hdim7",
         "C:min7", "C:7", "C:maj7", "C:min6", "C:maj6", "C:min/5", "C:min/b3", "C:maj/5", "C:maj/3", "C:dim", "C:aug", "C:min", "C:maj", "N"]


def lire(etiquette):
    """'A:min7' -> (9, 'm7', None) ; 'C:maj/3' -> (0, '', 4) ; 'N' -> None"""
    if etiquette in ("N", "X") or ":" not in etiquette:
        return None
    r, q = etiquette.split(":")
    q, _, b = q.partition("/")
    r, bs = NOTES[r], None
    q = QUAL.get(q, "m" if q.startswith("min") else "")
    if b:
        bs = (r + BASSES[b]) % 12
        if b == "b7":  # Do/Si♭ : c'est un Do7 dont la septième est à la basse
            q = {"": "7", "m": "m7"}.get(q, q)
    return r, q, bs


def mineur(q):
    return q in ("m", "m7", "m9", "m6")


# ------------------------------------------------------------------ mesures
def mediane(x):
    x = sorted(x)
    return x[len(x) // 2] if x else 0.5


def pulsation(temps):
    """Écart le plus représenté en durée (et non en nombre) : un passage battu deux fois trop vite ne l'emporte pas."""
    g = sorted(b - a for a, b in zip(temps, temps[1:]))
    tot, acc = sum(g), 0.0
    for x in g:
        acc += x
        if acc >= tot / 2:
            return x
    return 0.5


def mesures(temps, forts, duree):
    """Temps et premiers temps du modèle -> battues régulières : (beats, bpb, down). Les barres de mesure entendues restent à leur place."""
    temps = sorted(t for t in temps if 0 <= t <= duree + 0.5)
    if len(temps) < 8:
        n = max(2, int(duree / 0.6))
        return [round(i * 0.6, 3) for i in range(n + 2)], 4, 0
    P = pulsation(temps)
    # passages où le modèle bat deux fois trop vite : on retire un temps sur deux
    u = [temps[0]]
    for i, x in enumerate(temps[1:], 1):
        suiv = temps[i + 1] if i + 1 < len(temps) else None
        if x - u[-1] < 0.65 * P and suiv is not None and 0.85 * P < suiv - u[-1] < 1.15 * P:
            continue
        u.append(x)
    temps = u
    # trous (passages sans rythme) : on continue la pulsation
    t = [temps[0]]
    for x in temps[1:]:
        g = x - t[-1]
        n = max(1, round(g / P))
        if n > 1 and g > 1.6 * P:
            a = t[-1]
            t += [a + g * i / n for i in range(1, n)]
        t.append(x)
    F, j = set(), 0
    for x in forts:
        j = min(range(len(t)), key=lambda i: abs(t[i] - x))
        if abs(t[j] - x) < 0.35 * P:
            F.add(j)
    f = sorted(F)
    poids = Counter()
    for a, b in zip(f, f[1:]):
        poids[b - a] += b - a
    trois = poids[3] + poids[6]
    if trois > 1.2 * (poids[4] + poids[2] + poids[8]):
        bpb = 6 if poids[6] >= 0.35 * trois or 60 / P > 150 else 3
    else:
        bpb = 4

    def cout(L):
        if L == bpb:
            return 0.0
        if bpb % 2 == 0 and L == bpb // 2:
            return 1.0
        return 2.0 if abs(L - bpb) == 1 else 3.5

    # barres de mesure : le meilleur compromis entre premiers temps entendus et mesures régulières
    n, INF = len(t), -1e9
    val = [1.0 if i in F else -0.7 for i in range(n)]
    best, prev = [INF] * n, [-1] * n
    for i in range(n):
        if i < bpb:
            best[i] = val[i]
        for L in range(max(2, bpb // 2), bpb + 2):
            k = i - L
            if k >= 0 and best[k] > INF:
                s = best[k] + val[i] - cout(L) - 0.25 * sum(1 for q in range(k + 1, i) if q in F)
                if s > best[i]:
                    best[i], prev[i] = s, k
    i = max(range(max(0, n - bpb), n), key=lambda q: best[q])
    barres = []
    while i >= 0:
        barres.append(i)
        i = prev[i]
    barres.reverse()

    out = []
    for a, b in zip(barres, barres[1:]):
        if b - a == bpb:
            out += t[a:b]
        else:  # mesure de longueur inhabituelle : barres gardées, battue répartie
            out += [t[a] + (t[b] - t[a]) * q / bpb for q in range(bpb)]
    out += t[barres[-1]:]
    avant = t[:barres[0]]
    while True:  # jusqu'au début du fichier
        premier = avant[0] if avant else out[0]
        if premier <= 0.75 * P:
            break
        avant.insert(0, premier - P)
    if (avant[0] if avant else out[0]) > 0.02:
        if avant and avant[0] < 0.35 * P:
            avant[0] = 0.0
        elif not avant and out[0] < 0.35 * P:
            out[0] = 0.0
        else:
            avant.insert(0, 0.0)
    beats = avant + out
    while beats[-1] < duree - 0.02:
        beats.append(beats[-1] + P)
    beats = [round(x, 3) for x in beats]
    propres = [beats[0]]
    for x in beats[1:]:
        propres.append(x if x > propres[-1] else round(propres[-1] + 0.01, 3))
    return propres, bpb, len(avant) % bpb


# ------------------------------------------------------------------ accords
def segments(par_temps):
    """Un accord par temps [(étiquette, confiance, autres)] -> segments {b, e, r, q, bs, cf, alt}"""
    out, i, n = [], 0, len(par_temps)
    while i < n:
        j = i
        while j < n and par_temps[j][0] == par_temps[i][0]:
            j += 1
        a = lire(par_temps[i][0])
        c = {"b": i, "e": j, "r": a[0], "q": a[1]} if a else {"b": i, "e": j, "r": 0, "q": "N"}
        if a:
            if a[2] is not None and a[2] != a[0]:
                c["bs"] = a[2]
            c["cf"] = round(sum(x[1] for x in par_temps[i:j]) / (j - i), 2)
            s = Counter()
            for x in par_temps[i:j]:
                for k, v in x[2].items():
                    if k[0] != a[0]:
                        s[k] += v / (j - i)
            c["alt"] = [[k[0], k[1]] for k, v in s.most_common(3) if v > 0.02]
        out.append(c)
        i = j
    return out


# ------------------------------------------------------------------ tonalités
def _note(c, k):
    """Ce qu'un accord dit de la tonalité majeure k (et de sa relative mineure)."""
    d, q = (c["r"] - k) % 12, c["q"]
    if mineur(q):
        return {9: 0.9, 2: 0.8, 4: 0.6}.get(d, -0.7)
    if q in ("dim", "m7b5", "dim7"):
        return 0.5 if d == 11 else -0.1
    if q in ("7", "9", "13", "7sus4"):
        return {7: 1.4, 0: 0.1, 2: 0.0, 4: 0.2, 9: 0.0, 5: 0.0}.get(d, -0.5)
    if q in ("sus4", "sus2", "aug"):
        return {0: 0.6, 5: 0.6, 7: 0.8, 2: 0.2}.get(d, -0.3)
    return {0: 1.2, 5: 0.9, 7: 0.9}.get(d, -0.7)


def tonalites(chords, n, bpb, down):
    """Tonalité par passage ; on n'en change que si plusieurs mesures le confirment."""
    barre = lambda i: 0 if i < down else (i - down) // bpb + 1
    nb = barre(max(0, n - 1)) + 1
    S = [[0.0] * 12 for _ in range(nb)]
    for c in chords:
        if c["q"] == "N":
            continue
        for i in range(c["b"], min(c["e"], n)):
            for k in range(12):
                S[barre(i)][k] += _note(c, k) / bpb
    dp, bk = [S[0][:]], [[0] * 12]
    for j in range(1, nb):
        ligne, dos = [], []
        for k in range(12):
            v, q = dp[-1][k], k
            for o in range(12):
                if o != k and dp[-1][o] - (6.0 if (k - o) % 12 in (5, 7) else 4.0) > v:
                    v, q = dp[-1][o] - (6.0 if (k - o) % 12 in (5, 7) else 4.0), o
            ligne.append(v + S[j][k])
            dos.append(q)
        dp.append(ligne)
        bk.append(dos)
    k = max(range(12), key=lambda q: dp[-1][q])
    ch = [k]
    for j in range(nb - 1, 0, -1):
        k = bk[j][k]
        ch.append(k)
    ch.reverse()
    segs = []
    for j, k in enumerate(ch):
        if segs and segs[-1][0] == k:
            segs[-1][2] = j + 1
        else:
            segs.append([k, j, j + 1])
    while len(segs) > 1:  # moins de 4 mesures : simple emprunt
        x = min(range(len(segs)), key=lambda q: segs[q][2] - segs[q][1])
        if segs[x][2] - segs[x][1] >= 4:
            break
        v = x - 1 if x > 0 else x + 1
        segs[v][1], segs[v][2] = min(segs[v][1], segs[x][1]), max(segs[v][2], segs[x][2])
        del segs[x]
        f = []
        for s in segs:
            if f and f[-1][0] == s[0]:
                f[-1][2] = s[2]
            else:
                f.append(s)
        segs = f
    out = []
    for k, a, z in segs:
        maj = mn = 0.0
        for c in chords:
            if c["q"] == "N":
                continue
            d = sum(1 for i in range(c["b"], min(c["e"], n)) if a <= barre(i) < z)
            if not d:
                continue
            g, m = (c["r"] - k) % 12, mineur(c["q"])
            maj += d if g == 0 and not m else 0.4 * d if g == 7 and not m else 0
            mn += d if g == 9 and m else 0.8 * d if g == 4 and not m else 0  # le 5e degré majeur du mineur (La7 en Ré mineur)
        b = 0 if not out else down + (a - 1) * bpb
        out.append({"b": b, "pc": (k + 9) % 12 if mn > 1.25 * maj else k, "mode": "min" if mn > 1.25 * maj else "maj"})
    return out


def grille(beats, bpb, down, par_temps, duree):
    chords = segments(par_temps)
    keys = tonalites(chords, len(par_temps), bpb, down)
    P = mediane([b - a for a, b in zip(beats, beats[1:])])
    return {"ver": VERSION, "bpm": round(60 / P, 1), "bpb": bpb, "down": down, "beats": beats, "chords": chords, "keys": keys,
            "key": {"pc": keys[0]["pc"], "mode": keys[0]["mode"]}, "duration": round(duree, 2)}
