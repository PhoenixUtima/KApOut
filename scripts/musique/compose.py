# Compositeur KApOut : écrit des projets FL Studio (.flp) à partir des modèles « Advanced » de FL Studio.
# Chaque morceau = sections (intro / A / B / pont / A' / fin), progression d'accords, batterie avec variations
# et breaks, basse, accompagnement, nappes, mélodie construite sur un motif (répété, varié, transposé).
import random, struct, sys, flp

PPQ = 48
NOTES = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}
QUAL = {'': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10], 'maj7': [0, 4, 7, 11], 'sus': [0, 5, 7],
        'm9': [0, 3, 7, 10, 14], 'add9': [0, 4, 7, 14], 'dim': [0, 3, 6], '6': [0, 4, 7, 9], 'm6': [0, 3, 7, 9]}
GAMMES = {'maj': [0, 2, 4, 5, 7, 9, 11], 'min': [0, 2, 3, 5, 7, 8, 10], 'dor': [0, 2, 3, 5, 7, 9, 10], 'mix': [0, 2, 4, 5, 7, 9, 10]}

def accord(nom):
    for n in sorted(NOTES, key=len, reverse=True):
        if nom.startswith(n): return NOTES[n], QUAL[nom[len(n):]]
    raise ValueError(nom)

class Morceau:
    def __init__(self, modele, tempo, tonique, gamme, graine, swing=0.0):
        self.modele, self.tempo, self.swing = modele, tempo, swing
        self.tonique, self.gamme = NOTES[tonique], GAMMES[gamme]
        self.r = random.Random(graine); self.notes = []; self.mesure = 0
    # --- outils ---
    def t(self, mesure, temps):
        """position en ticks ; swing : décale les croches du temps faible"""
        frac = temps % 1
        if self.swing and abs(frac - 0.5) < 1e-6: temps += self.swing / 2
        return int(round((mesure * 4 + temps) * PPQ))
    def n(self, ch, mesure, temps, duree, cle, vel=100, hum=True):
        if hum:
            vel += self.r.randint(-8, 6)
        pos = self.t(mesure, temps) + (self.r.randint(-1, 1) if hum and temps % 1 else 0)
        self.notes.append(flp.note(max(0, pos), ch, duree * PPQ, int(cle), vel))
    def tons(self, nom, bas, haut):
        r, q = accord(nom)
        return sorted({b + 12 * o + r for b in q for o in range(-1, 10) if bas <= b + 12 * o + r <= haut})
    def degre(self, cle):
        """aimante une note sur la gamme du morceau"""
        while (cle - self.tonique) % 12 not in self.gamme: cle += 1
        return cle
    def gamme_entre(self, bas, haut):
        return [k for k in range(bas, haut + 1) if (k - self.tonique) % 12 in self.gamme]

    # --- batterie (FPC, notes GM) ---
    def batterie(self, ch, m, style, inten=1.0, fill=False, k=None):
        K = k or {'kick': 36, 'snare': 38, 'rim': 37, 'hat': 42, 'open': 46, 'crash': 49, 'ride': 51, 'tomh': 48, 'tomm': 45, 'toml': 43, 'clap': 40}
        v = lambda x: int(x * (0.75 + 0.25 * inten))
        if style == 'funk':
            for s in (0, 1.75 if self.r.random() < .5 else 2.5, 2.75 if m % 2 else 3.5): self.n(ch, m, s, .25, K['kick'], v(110))
            self.n(ch, m, 1, .25, K['snare'], v(112)); self.n(ch, m, 3, .25, K['snare'], v(115))
            for i in range(16):
                if i in (4, 12): continue
                g = 70 if i % 2 else 92
                if self.r.random() < .25 and i % 2: self.n(ch, m, i / 4, .1, K['snare'], 38)  # notes fantômes
                self.n(ch, m, i / 4, .1, K['open'] if i == 14 and m % 4 == 3 else K['hat'], v(g))
        elif style == 'house':
            for b in range(4): self.n(ch, m, b, .25, K['kick'], v(118))
            for b in range(4): self.n(ch, m, b + .5, .25, K['open'] if inten > .8 else K['hat'], v(88))
            if inten > .5:
                for i in range(16): self.n(ch, m, i / 4, .1, K['hat'], v(55 + (12 if i % 4 == 2 else 0)))
            self.n(ch, m, 1, .25, K['clap'], v(105)); self.n(ch, m, 3, .25, K['clap'], v(108))
        elif style == 'chill':
            self.n(ch, m, 0, .25, K['kick'], v(105)); self.n(ch, m, 2.5 if m % 2 else 2.25, .25, K['kick'], v(90))
            self.n(ch, m, 1, .25, K['rim'] if inten < .7 else K['snare'], v(100)); self.n(ch, m, 3, .25, K['rim'] if inten < .7 else K['snare'], v(104))
            for i in range(8): self.n(ch, m, i / 2, .1, K['hat'], v(78 if i % 2 == 0 else 58))
            if m % 4 == 3: self.n(ch, m, 3.75, .1, K['hat'], 60)
        elif style == 'swing':
            for b in range(4):
                self.n(ch, m, b, .3, K['ride'], v(96 if b % 2 else 84))
                if b % 2: self.n(ch, m, b + .5, .2, K['ride'], v(70))
            for b in (1, 3): self.n(ch, m, b, .1, K['hat'], v(80))
            if self.r.random() < .5: self.n(ch, m, self.r.choice([1.5, 2.5, 3.5]), .1, K['snare'], 45)
            self.n(ch, m, 0, .2, K['kick'], v(60))
        elif style == 'tension':
            for b in range(4): self.n(ch, m, b, .25, K['kick'], v(112 if b % 2 == 0 else 95))
            for i in range(16): self.n(ch, m, i / 4, .1, K['hat'], v(50 + 30 * (i % 4 == 0) + 15 * (i % 2 == 0)))
            if inten > .6: self.n(ch, m, 1, .25, K['snare'], v(100)); self.n(ch, m, 3, .25, K['snare'], v(104))
        if fill:  # roulement de fin de phrase
            base = 3 if style != 'house' else 2
            pas = [K['tomh'], K['tomh'], K['tomm'], K['tomm'], K['toml'], K['toml'], K['snare'], K['snare']] if 'tomh' in K else [K['snare']] * 8
            for i, s in enumerate(range(int(base * 4), 16)):
                self.n(ch, m, s / 4, .1, pas[min(i, len(pas) - 1)], 70 + i * 6)

    # --- basse ---
    def basse(self, ch, m, acc, style, oct=36, suivant=None):
        r, q = accord(acc); f = oct + r if oct + r >= oct else oct + r + 12
        if f > oct + 9: f -= 12
        quinte, octv = f + 7, f + 12
        if style == 'funk':
            motif = [(0, .4, f, 112), (.75, .2, f, 90), (1.5, .2, octv, 100), (2, .4, f, 105), (2.75, .2, quinte, 92), (3.25, .2, f + q[1], 88), (3.5, .4, octv if m % 2 else quinte, 98)]
        elif style == 'house':
            motif = [(b + .5, .4, f if b % 2 == 0 else (octv if b == 3 else f), 108) for b in range(4)]
        elif style == 'chill':
            motif = [(0, 1.8, f, 104), (2.5, .5, f, 88), (3, 1, quinte if m % 2 else f + q[1], 92)]
        elif style == 'marche':  # walking bass jazz
            cible = accord(suivant)[0] + oct if suivant else f
            if cible > oct + 9: cible -= 12
            chem = [f, f + q[1] if len(q) > 1 else f + 4, quinte, cible + (1 if self.r.random() < .5 else -1)]
            motif = [(b, .9, chem[b], 100 - 6 * (b % 2)) for b in range(4)]
        elif style == 'pulse':
            motif = [(i / 2, .4, f if i % 8 != 7 else octv, 104 if i % 2 == 0 else 86) for i in range(8)]
        elif style == 'long':
            motif = [(0, 3.9, f, 100)]
        for s, d, k, v in motif: self.n(ch, m, s, d, k, v)

    # --- accompagnement ---
    def accords(self, ch, m, acc, style, bas=55, haut=76, vel=88):
        tons = self.tons(acc, bas, haut)
        voix = tons[:4] if len(tons) >= 4 else tons
        if style == 'tenu':
            for k in voix: self.n(ch, m, 0, 3.95, k, vel)
        elif style == 'stabs':
            for s in ([.5, 1.5, 2.5, 3.5] if m % 2 == 0 else [.5, 1.75, 2.5, 3.25]):
                for k in voix: self.n(ch, m, s, .3, k, vel)
        elif style == 'arpege':
            seq = voix + voix[1:-1][::-1]
            for i in range(8): self.n(ch, m, i / 2, .45, seq[i % len(seq)] + (12 if i >= 4 and m % 2 else 0), vel - (10 if i % 2 else 0))
        elif style == 'arpege16':
            seq = voix + [voix[0] + 12]
            for i in range(16): self.n(ch, m, i / 4, .22, seq[i % len(seq)], vel - (14 if i % 2 else 0))
        elif style == 'scratch':  # guitare funk : doubles croches étouffées + accents
            for i in range(16):
                acc_ = i in (2, 6, 10, 13)
                for k in voix[-3:]: self.n(ch, m, i / 4, .12, k, (vel + 10) if acc_ else 45)
        elif style == 'comp':  # comping jazz
            for s in self.r.choice([[0.5, 2], [1.5, 3], [0, 2.5], [1, 3.5]]):
                for k in voix: self.n(ch, m, s, .6, k, vel)
        elif style == 'charleston':
            for s, d in ((0, 1.2), (1.5, .4)):
                for k in voix: self.n(ch, m, s, d, k, vel)
        elif style == 'repete':  # cordes en croches répétées (tension)
            for i in range(8):
                for k in voix[:3]: self.n(ch, m, i / 2, .4, k, vel - (12 if i % 2 else 0))

    # --- mélodie à motif ---
    def phrase(self, ch, debut, accs, bas, haut, densite=.6, vel=100, legato=.9, motif=None):
        """écrit une phrase de len(accs) mesures, renvoie le motif (rythme + contour) pour le réutiliser"""
        if motif is None:
            rythmes = [[0, 1, 1.5, 2.5, 3], [0, .5, 1, 2, 3.5], [0, 1.5, 2, 3], [.5, 1, 1.5, 2, 2.5, 3.5], [0, .75, 1.5, 2, 3], [0, 2, 2.5, 3, 3.5]]
            mot_r = [self.r.choice(rythmes) for _ in range(2)]
            mot_r = [[s for s in rr if self.r.random() < densite + .3 or s == 0] for rr in mot_r]
            contour = [self.r.choice([-2, -1, -1, 0, 1, 1, 2, 3, -3]) for _ in range(16)]
            motif = (mot_r, contour)
        mot_r, contour = motif
        gam = self.gamme_entre(bas, haut)
        pos = len(gam) // 2; ci = 0
        for i, acc in enumerate(accs):
            m = debut + i; rr = mot_r[i % 2]
            for j, s in enumerate(rr):
                pos = max(0, min(len(gam) - 1, pos + contour[ci % len(contour)])); ci += 1
                k = gam[pos]
                if s in (0, 2):  # temps forts : note de l'accord la plus proche
                    tons = self.tons(acc, bas, haut)
                    if tons: k = min(tons, key=lambda x: abs(x - k)); pos = min(range(len(gam)), key=lambda x: abs(gam[x] - k))
                suiv = rr[j + 1] if j + 1 < len(rr) else 4
                self.n(ch, m, s, max(.2, (suiv - s) * legato), k, vel + (8 if s == 0 else 0))
        return motif

    def construire(self, chemin, mesures):
        flp.construire(self.modele, chemin, {1: self.notes}, [(0, 1, mesures * 4 * PPQ, 0)], tempo=self.tempo)
        return mesures * 4 * 60 / self.tempo


# ===================== les morceaux =====================
def lobby_funk(ch=0):
    s = Morceau('Instrumental/Funk.flp', 104, 'E', 'dor', 11, swing=.08)
    D, B, G1, G2, KB, BR, ST = 0, 1, 2, 3, 4, 5, 6
    vamp = ['Em7', 'Em7', 'A7', 'A7']; pont = ['Cmaj7', 'D', 'Bm7', 'Em7', 'Cmaj7', 'D', 'F#m7', 'B7']
    m = 0
    for i in range(4): s.batterie(D, m + i, 'funk', .5 + i * .1, fill=i == 3); s.basse(B, m + i, vamp[i % 4], 'funk') if i >= 2 else None
    m += 4
    for rep in range(2):  # A : groove + guitare + claviers
        for i in range(8):
            a = vamp[i % 4]; s.batterie(D, m + i, 'funk', .9, fill=i == 7); s.basse(B, m + i, a, 'funk')
            s.accords(G1, m + i, a, 'scratch', 52, 70, 80)
            if rep: s.accords(KB, m + i, a, 'stabs', 55, 74, 84)
        if rep:
            mo = s.phrase(BR, m, vamp * 1, 64, 79, .6, 104)
            s.phrase(BR, m + 4, vamp, 64, 79, .6, 104, motif=mo)
        m += 8
    for i, a in enumerate(pont):  # B
        s.batterie(D, m + i, 'funk', 1, fill=i == 7); s.basse(B, m + i, a, 'funk'); s.accords(ST, m + i, a, 'tenu', 60, 79, 78); s.accords(KB, m + i, a, 'stabs', 55, 74, 80)
    mo = s.phrase(G2, m, pont[:4], 62, 81, .7, 96); s.phrase(G2, m + 4, pont[4:], 62, 81, .7, 96, motif=mo); m += 8
    for i in range(4):  # break basse + batterie
        s.basse(B, m + i, vamp[i], 'funk'); s.batterie(D, m + i, 'funk', .4, fill=i == 3) if i >= 2 else None
    m += 4
    for i in range(8):  # A'
        a = vamp[i % 4]; s.batterie(D, m + i, 'funk', 1, fill=i == 7); s.basse(B, m + i, a, 'funk')
        s.accords(G1, m + i, a, 'scratch', 52, 70, 80); s.accords(KB, m + i, a, 'stabs', 55, 74, 84); s.accords(ST, m + i, a, 'tenu', 64, 79, 70)
    mo = s.phrase(BR, m, vamp, 66, 81, .75, 108); s.phrase(BR, m + 4, vamp, 66, 81, .75, 108, motif=mo); m += 8
    s.n(D, m, 0, 1, 49, 110); s.n(D, m, 0, 1, 36, 115); s.n(B, m, 0, 2, 40, 110)
    for k in s.tons('Em7', 55, 74): s.n(KB, m, 0, 3, k, 90); s.n(BR, m, 0, 2, k + 12, 100)
    return s, m + 2

def lobby_chill():
    s = Morceau('Electronic/Chillout.flp', 86, 'F', 'maj', 22)
    D, SUB, P1, P4, PI, ST = 0, 1, 2, 5, 7, 8
    a1 = ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7']; a2 = ['Bbmaj7', 'Am7', 'Gm7', 'C7']
    m = 0
    for i in range(4): s.accords(PI, m + i, a1[i], 'arpege', 57, 77, 80); s.accords(P1, m + i, a1[i], 'tenu', 53, 72, 90)
    m += 4
    for rep in range(3):
        prog = a1 + a2
        for i, a in enumerate(prog):
            s.batterie(D, m + i, 'chill', .5 + .25 * rep, fill=i == 7 and rep < 2); s.basse(SUB, m + i, a, 'chill', 29)
            s.accords(PI, m + i, a, 'arpege', 57, 77, 82); s.accords(P4 if rep == 1 else P1, m + i, a, 'tenu', 53, 72, 92)
            if rep == 2: s.accords(ST, m + i, a, 'tenu', 65, 84, 84)
        if rep >= 1:
            mo = s.phrase(PI if rep == 1 else ST, m, prog[:4], 69, 88, .55, 96)
            s.phrase(PI if rep == 1 else ST, m + 4, prog[4:], 69, 88, .55, 96, motif=mo)
        m += 8
        if rep == 1:  # respiration
            for i, a in enumerate(a2): s.accords(P1, m + i, a, 'tenu', 53, 74, 95); s.accords(PI, m + i, a, 'arpege', 60, 79, 74)
            m += 4
    for i in range(4): s.accords(PI, m + i, a1[i], 'arpege', 57, 77, 74 - i * 6); s.accords(P1, m + i, a1[i], 'tenu', 53, 72, 85 - i * 6)
    m += 4
    for k in s.tons('Fmaj7', 53, 77): s.n(PI, m, 0, 4, k, 80)
    return s, m + 2

def lobby_house():
    s = Morceau('Electronic/EDM-House.flp', 122, 'A', 'min', 33)
    KI, SN, HH, SUB, B1, B2, S1, S2 = 0, 1, 2, 4, 5, 6, 7, 8
    K = {'kick': None}
    prog = ['Am', 'F', 'C', 'G']; prog2 = ['Dm', 'Am', 'F', 'E']
    def kit(m, inten, fill=False):
        for b in range(4): s.n(KI, m, b, .25, 36, int(118 * (.8 + .2 * inten)))
        if inten > .3:
            for b in range(4): s.n(HH, m, b + .5, .2, 60, 96)
        if inten > .6:
            for i in range(16): s.n(HH, m, i / 4, .1, 60, 50)
            s.n(SN, m, 1, .25, 60, 100); s.n(SN, m, 3, .25, 60, 104)
        if fill:
            for i in range(8): s.n(SN, m, 2 + i / 4, .1, 60, 60 + i * 8)
    m = 0
    for i in range(8): kit(m + i, .2 + i * .05); s.accords(S1, m + i, prog[i % 4], 'tenu', 57, 72, 70) if i >= 4 else None
    m += 8
    for sec in range(3):
        p = prog if sec != 1 else prog2
        for i in range(16):
            a = p[i % 4]; kit(m + i, 1 if sec != 1 else .7, fill=i == 15)
            s.basse(B2, m + i, a, 'house', 36); s.basse(SUB, m + i, a, 'long', 33)
            s.accords(S1, m + i, a, 'stabs' if sec != 1 else 'tenu', 57, 74, 80)
        if sec != 1:
            mo = s.phrase(S2, m, p, 69, 88, .7, 92)
            for r in range(1, 4): s.phrase(S2, m + 4 * r, p, 69, 88, .7, 92, motif=mo if r != 2 else None)
        else:
            for i in range(16): s.accords(S2, m + i, p[i % 4], 'arpege16', 64, 81, 70)
        m += 16
    for i in range(4): kit(m + i, .5 - i * .1); s.accords(S1, m + i, prog[i], 'tenu', 57, 72, 70 - i * 8)
    return s, m + 5

def question_pulse():
    s = Morceau('Electronic/EDM-House.flp', 132, 'D', 'min', 44)
    KI, SN, HH, SUB, B1, B2, S1, S2 = 0, 1, 2, 4, 5, 6, 7, 8
    prog = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Gm', 'A']
    m = 0
    for blk in range(6):
        inten = [.4, .6, .8, 1, .7, 1][blk]
        for i, a in enumerate(prog):
            mm = m + i
            for b in range(4): s.n(KI, mm, b, .25, 36, 110)
            for k in range(16): s.n(HH, mm, k / 4, .1, 60, 40 + 30 * (k % 4 == 0) + int(20 * inten))
            if inten >= .8: s.n(SN, mm, 1, .2, 60, 95); s.n(SN, mm, 3, .2, 60, 100)
            s.basse(B2, mm, a, 'pulse', 38); s.basse(SUB, mm, a, 'long', 26)
            s.accords(S2, mm, a, 'arpege16', 62 + (blk % 3) * 2, 81, int(60 + 20 * inten))
            if blk in (2, 3, 5): s.accords(S1, mm, a, 'tenu', 57, 74, 75)
            if i == 7 and blk in (1, 3):
                for k in range(8): s.n(SN, mm, 2 + k / 4, .1, 60, 60 + k * 8)
        m += 8
    return s, m

def question_cordes():
    s = Morceau('Instrumental/Funk.flp', 120, 'C', 'min', 55)
    D, B, G1, G2, KB, BR, ST = 0, 1, 2, 3, 4, 5, 6
    prog = ['Cm', 'Cm', 'Ab', 'Bb', 'Cm', 'Cm', 'Fm', 'G']
    m = 0
    for blk in range(6):
        for i, a in enumerate(prog):
            mm = m + i
            s.batterie(D, mm, 'tension', .5 + blk * .1, fill=i == 7 and blk % 2 == 1)
            s.basse(B, mm, a, 'pulse', 36)
            s.accords(ST, mm, a, 'repete', 60, 79, 80 + blk * 3)
            if blk >= 1: s.accords(KB, mm, a, 'arpege16', 60, 79, 70)
            if blk >= 2 and i % 2 == 0:
                for k in s.tons(a, 60, 76)[:3]: s.n(BR, mm, 0, .6, k, 108); s.n(BR, mm, 2.5, .3, k, 96)
        if blk in (3, 5):
            mo = s.phrase(G2, m, prog[:4], 64, 82, .6, 96); s.phrase(G2, m + 4, prog[4:], 64, 82, .6, 96, motif=mo)
        m += 8
    return s, m

def question_jazz():
    s = Morceau('Instrumental/Jazz.flp', 168, 'F', 'maj', 66, swing=.33)
    D, B, G1, G2, K1, K2, BR, TB, SX, ST, WW = range(11)
    grille = ['Fmaj7', 'Dm7', 'Gm7', 'C7', 'Am7', 'D7', 'Gm7', 'C7', 'Bbmaj7', 'Bbm7', 'Am7', 'D7', 'Gm7', 'C7', 'Fmaj7', 'C7']
    m = 0
    for tour in range(4):
        for i, a in enumerate(grille):
            mm = m + i; suiv = grille[(i + 1) % len(grille)]
            s.batterie(D, mm, 'swing', .8, fill=False); s.basse(B, mm, a, 'marche', 36, suiv)
            s.accords(K1, mm, a, 'comp', 57, 74, 78)
        if tour in (1, 3):
            mo = s.phrase(SX if tour == 1 else WW, m, grille[:4], 62, 82, .7, 98)
            for r in range(1, 4): s.phrase(SX if tour == 1 else WW, m + 4 * r, grille[4 * r:4 * r + 4], 62, 82, .7, 98, motif=mo if r != 2 else None)
        if tour == 2:
            for i, a in enumerate(grille): s.accords(BR, m + i, a, 'charleston', 58, 76, 86)
        m += 16
    return s, m

def podium():
    s = Morceau('Instrumental/Funk.flp', 112, 'Bb', 'maj', 77)
    D, B, G1, G2, KB, BR, ST = 0, 1, 2, 3, 4, 5, 6
    prog = ['Bb', 'F', 'Gm7', 'Eb', 'Bb', 'F', 'Eb', 'F']
    fanfare = [(0, .5, 65), (.5, .5, 65), (1, .5, 65), (1.5, 2.5, 70)]
    m = 0
    for s_, d, k in fanfare:
        for x in (0, 4, 7): s.n(BR, m, s_, d, k + x, 112)
    s.n(D, m, 1.5, 1, 49, 115); s.n(D, m, 1.5, 1, 36, 115); m += 1
    for blk in range(4):
        for i, a in enumerate(prog):
            mm = m + i
            s.batterie(D, mm, 'funk', 1, fill=i == 7)
            if i == 0: s.n(D, mm, 0, 1, 49, 112)
            s.basse(B, mm, a, 'funk', 34); s.accords(ST, mm, a, 'tenu', 62, 82, 84); s.accords(KB, mm, a, 'stabs', 58, 76, 84)
            if blk % 2: s.accords(G1, mm, a, 'scratch', 55, 72, 76)
        mo = s.phrase(BR, m, prog[:4], 65, 84, .65, 112) if blk != 2 else None
        if mo: s.phrase(BR, m + 4, prog[4:], 65, 84, .65, 112, motif=mo)
        else:
            mo2 = s.phrase(G2, m, prog[:4], 65, 84, .7, 100); s.phrase(G2, m + 4, prog[4:], 65, 84, .7, 100, motif=mo2)
        m += 8
    for k in (58, 62, 65, 70, 74): s.n(BR, m, 0, 3, k + 12, 112); s.n(ST, m, 0, 4, k + 12, 95)
    s.n(B, m, 0, 3, 34, 112); s.n(D, m, 0, 2, 49, 120); s.n(D, m, 0, 1, 36, 120)
    return s, m + 2

def plateau_jazz():
    s = Morceau('Instrumental/Jazz.flp', 104, 'Bb', 'maj', 88, swing=.3)
    D, B, G1, G2, K1, K2, BR, TB, SX, ST, WW = range(11)
    grille = ['Bbmaj7', 'Gm7', 'Cm7', 'F7', 'Dm7', 'G7', 'Cm7', 'F7']
    m = 0
    for tour in range(6):
        for i, a in enumerate(grille):
            mm = m + i; suiv = grille[(i + 1) % 8]
            s.batterie(D, mm, 'swing', .7); s.basse(B, mm, a, 'marche', 34, suiv)
            s.accords(K2 if tour % 2 else K1, mm, a, 'comp', 57, 74, 76)
            if tour in (4, 5): s.accords(ST, mm, a, 'tenu', 62, 79, 66)
        if tour in (1, 2, 4, 5):
            inst = [None, SX, G2, None, SX, WW][tour]
            mo = s.phrase(inst, m, grille[:4], 62, 81, .55, 94); s.phrase(inst, m + 4, grille[4:], 62, 81, .55, 94, motif=mo if tour != 2 else None)
        m += 8
    for k in s.tons('Bbmaj7', 57, 76): s.n(K1, m, 0, 4, k, 80)
    s.n(B, m, 0, 3, 34, 100); s.n(D, m, 0, 2, 51, 90)
    return s, m + 2

def plateau_ambiance():
    s = Morceau('Electronic/Chillout.flp', 76, 'A', 'min', 99)
    D, SUB, P1, P4, PI, ST = 0, 1, 2, 5, 7, 8
    prog = ['Am7', 'Fmaj7', 'Cmaj7', 'G', 'Dm7', 'Am7', 'Bbmaj7', 'E7']
    m = 0
    for blk in range(4):
        for i, a in enumerate(prog):
            mm = m + i
            s.accords(P4 if blk % 2 else P1, mm, a, 'tenu', 52, 72, 95)
            s.accords(PI, mm, a, 'arpege', 57, 79, 74)
            if blk >= 1: s.batterie(D, mm, 'chill', .4 + .15 * blk, fill=False); s.basse(SUB, mm, a, 'chill', 28)
            if blk == 3: s.accords(ST, mm, a, 'tenu', 64, 81, 80)
        if blk >= 2:
            mo = s.phrase(PI if blk == 2 else ST, m, prog[:4], 69, 86, .5, 92); s.phrase(PI if blk == 2 else ST, m + 4, prog[4:], 69, 86, .5, 92, motif=mo)
        m += 8
    for k in s.tons('Am7', 52, 76): s.n(PI, m, 0, 4, k, 78); s.n(P1, m, 0, 4, k, 80)
    return s, m + 2

def plateau_funk():
    s = Morceau('Instrumental/Funk.flp', 96, 'G', 'mix', 111, swing=.12)
    D, B, G1, G2, KB, BR, ST = 0, 1, 2, 3, 4, 5, 6
    a = ['G7', 'G7', 'C7', 'C7', 'G7', 'G7', 'D7', 'C7']; b = ['Am7', 'D7', 'Bm7', 'Em7', 'Am7', 'D7', 'Cmaj7', 'D7']
    m = 0
    for i in range(4): s.accords(KB, m + i, a[i], 'comp', 55, 72, 76); s.batterie(D, m + i, 'chill', .4, fill=i == 3) if i >= 2 else None
    m += 4
    for rep in range(4):
        prog = b if rep == 2 else a
        for i, x in enumerate(prog):
            s.batterie(D, m + i, 'funk', .55 + .1 * (rep % 2), fill=i == 7); s.basse(B, m + i, x, 'funk', 31)
            s.accords(G1, m + i, x, 'scratch', 52, 70, 64)
            s.accords(KB, m + i, x, 'comp' if rep % 2 == 0 else 'stabs', 55, 74, 74)
            if rep == 3: s.accords(ST, m + i, x, 'tenu', 62, 79, 66)
        if rep in (1, 3):
            mo = s.phrase(G2, m, prog[:4], 62, 79, .5, 92); s.phrase(G2, m + 4, prog[4:], 62, 79, .5, 92, motif=mo)
        if rep == 2:
            mo = s.phrase(BR, m, prog[:4], 64, 81, .55, 96); s.phrase(BR, m + 4, prog[4:], 64, 81, .55, 96, motif=mo)
        m += 8
    for k in s.tons('G7', 55, 74): s.n(KB, m, 0, 3, k, 80)
    s.n(B, m, 0, 2, 31, 105); s.n(D, m, 0, 1, 49, 100)
    return s, m + 2

def lobby_jazz():
    s = Morceau('Instrumental/Jazz.flp', 132, 'Eb', 'maj', 122, swing=.33)
    D, B, G1, G2, K1, K2, BR, TB, SX, ST, WW = range(11)
    grille = ['Ebmaj7', 'Cm7', 'Fm7', 'Bb7', 'Gm7', 'C7', 'Fm7', 'Bb7', 'Abmaj7', 'Abm7', 'Gm7', 'C7', 'Fm7', 'Bb7', 'Ebmaj7', 'Bb7']
    m = 0
    for i in range(4): s.accords(K1, m + i, grille[i], 'comp', 57, 74, 76); s.basse(B, m + i, grille[i], 'marche', 34, grille[i + 1])
    m += 4
    for tour in range(3):
        for i, x in enumerate(grille):
            mm = m + i; suiv = grille[(i + 1) % 16]
            s.batterie(D, mm, 'swing', .75 + .1 * tour); s.basse(B, mm, x, 'marche', 34, suiv)
            s.accords(K1 if tour != 1 else G1, mm, x, 'comp', 57, 74, 76)
            if tour == 2: s.accords(BR, mm, x, 'charleston', 58, 76, 80)
        inst = [SX, WW, SX][tour]
        mo = s.phrase(inst, m, grille[:4], 63, 82, .65, 98)
        for r in range(1, 4): s.phrase(inst, m + 4 * r, grille[4 * r:4 * r + 4], 63, 82, .65, 98, motif=mo if r != 2 else None)
        m += 16
    for k in s.tons('Ebmaj7', 58, 79): s.n(K1, m, 0, 4, k, 82); s.n(SX, m, 0, 3, 75, 92)
    s.n(B, m, 0, 3, 39, 100); s.n(D, m, 0, 2, 51, 92)
    return s, m + 2

def podium_jazz():
    s = Morceau('Instrumental/Jazz.flp', 150, 'C', 'maj', 133, swing=.3)
    D, B, G1, G2, K1, K2, BR, TB, SX, ST, WW = range(11)
    prog = ['Cmaj7', 'A7', 'Dm7', 'G7', 'Em7', 'A7', 'Dm7', 'G7']
    m = 0
    for s_, d, k in ((0, .5, 67), (.5, .5, 67), (1, .5, 67), (1.5, 2.5, 72)):
        for x in (0, 4, 7): s.n(BR, m, s_, d, k + x, 114); s.n(TB, m, s_, d, k - 12 + x, 100)
    s.n(D, m, 1.5, 1, 49, 118); m += 2
    for blk in range(4):
        for i, x in enumerate(prog):
            mm = m + i; suiv = prog[(i + 1) % 8]
            s.batterie(D, mm, 'swing', 1, fill=False)
            if i == 0: s.n(D, mm, 0, 1, 49, 112)
            s.basse(B, mm, x, 'marche', 36, suiv)
            s.accords(BR, mm, x, 'charleston', 60, 77, 96); s.accords(TB, mm, x, 'charleston', 48, 60, 90)
            s.accords(K1, mm, x, 'comp', 57, 74, 74)
        inst = [SX, BR, SX, WW][blk]
        mo = s.phrase(inst, m, prog[:4], 65, 84, .7, 108); s.phrase(inst, m + 4, prog[4:], 65, 84, .7, 108, motif=mo)
        m += 8
    for k in (60, 64, 67, 71, 74): s.n(BR, m, 0, 3, k + 12, 114); s.n(TB, m, 0, 3, k - 12, 100); s.n(SX, m, 0, 3, k, 96)
    s.n(B, m, 0, 3, 36, 112); s.n(D, m, 0, 2, 49, 120)
    return s, m + 2

def podium_electro():
    s = Morceau('Electronic/EDM-House.flp', 126, 'C', 'maj', 144)
    KI, SN, HH, SUB, B1, B2, S1, S2 = 0, 1, 2, 4, 5, 6, 7, 8
    prog = ['C', 'G', 'Am', 'F']
    def kit(m, inten, fill=False):
        for b in range(4): s.n(KI, m, b, .25, 36, int(118 * (.8 + .2 * inten)))
        for b in range(4): s.n(HH, m, b + .5, .2, 60, 96)
        if inten > .6:
            for i in range(16): s.n(HH, m, i / 4, .1, 60, 52)
            s.n(SN, m, 1, .25, 60, 104); s.n(SN, m, 3, .25, 60, 108)
        if fill:
            for i in range(16): s.n(SN, m, i / 4, .1, 60, 50 + i * 4)
    m = 0
    for i in range(8):  # montée
        for k in range(16 if i >= 4 else 8): s.n(SN, m + i, k * (4 / (16 if i >= 4 else 8)), .1, 60, 50 + i * 7)
        s.accords(S1, m + i, prog[i % 4], 'tenu', 60, 76, 72)
        s.accords(S2, m + i, prog[i % 4], 'arpege16', 64, 84, 60 + i * 4)
    m += 8
    for sec in range(3):
        for i in range(16):
            x = prog[i % 4]; kit(m + i, 1 if sec != 1 else .5, fill=i == 15 and sec == 1)
            s.basse(B2, m + i, x, 'house', 36); s.basse(SUB, m + i, x, 'long', 24)
            s.accords(S1, m + i, x, 'stabs' if sec != 1 else 'tenu', 60, 77, 86)
            if sec == 2: s.accords(S2, m + i, x, 'arpege16', 72, 88, 62)
        mo = s.phrase(S2 if sec != 2 else S1, m, prog, 67, 86, .75, 100)
        for r in range(1, 4): s.phrase(S2 if sec != 2 else S1, m + 4 * r, prog, 67, 86, .75, 100, motif=mo)
        m += 16
    for k in s.tons('C', 60, 84): s.n(S1, m, 0, 4, k, 90)
    s.n(KI, m, 0, .5, 36, 120); s.n(SUB, m, 0, 3, 24, 110)
    return s, m + 2

MORCEAUX = {
    'lobby-funk': lobby_funk, 'lobby-chill': lobby_chill, 'lobby-house': lobby_house,
    'question-pulse': question_pulse, 'question-cordes': question_cordes, 'question-jazz': question_jazz,
    'podium': podium, 'plateau-jazz': plateau_jazz, 'plateau-ambiance': plateau_ambiance,
    'plateau-funk': plateau_funk, 'lobby-jazz': lobby_jazz, 'podium-jazz': podium_jazz, 'podium-electro': podium_electro,
}
if __name__ == '__main__':
    noms = sys.argv[1:] or list(MORCEAUX)
    for nom in noms:
        s, mes = MORCEAUX[nom]()
        d = s.construire(f'projets/{nom}.flp', mes)
        print(f'{nom}: {mes} mesures, {d:.0f} s, {len(s.notes)} notes')
