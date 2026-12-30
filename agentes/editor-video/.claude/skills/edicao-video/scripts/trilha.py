# Trilha original sintetizada (sem direitos autorais), Python puro, sem numpy.
# uso: python3 trilha.py saida.wav [BPM=128] [semitons=0] [estilo=beat|calm|drive] [duracao=36]
# ex.: python3 trilha.py trilha.wav 92 0 calm 40   (fundo calmo para fala)
import math, random, struct, wave, array

import sys
OUT = sys.argv[1] if len(sys.argv)>1 else 'trilha.wav'
BPM = float(sys.argv[2]) if len(sys.argv)>2 else 128
TR = 2 ** (float(sys.argv[3]) / 12) if len(sys.argv)>3 else 1
STYLE = sys.argv[4] if len(sys.argv)>4 else 'beat'
SR = 44100
BEAT = 60 / BPM
DUR = float(sys.argv[5]) if len(sys.argv)>5 else 36.0
N = int(SR * DUR)
buf = array.array('f', [0.0]) * N
random.seed(7)

def add(start, samples, gain=1.0):
    i0 = int(start * SR)
    for j, v in enumerate(samples):
        k = i0 + j
        if k >= N: break
        buf[k] += v * gain

def kick():
    out = []; ph = 0.0
    for j in range(int(SR * .32)):
        t = j / SR
        f = 48 + 110 * math.exp(-t * 32)
        ph += 2 * math.pi * f / SR
        out.append(math.sin(ph) * math.exp(-t * 9))
    return out

def hat():
    out = []; prev = 0.0
    for j in range(int(SR * .05)):
        t = j / SR; n = random.uniform(-1, 1)
        hp = n - prev; prev = n
        out.append(hp * math.exp(-t * 90))
    return out

def note(freq, length, kind='bass'):
    out = []
    for j in range(int(SR * length)):
        t = j / SR
        if kind == 'bass':
            v = math.sin(2*math.pi*freq*t) + .35*math.sin(4*math.pi*freq*t)
            env = min(1, t*200) * math.exp(-t * 5)
        else:
            v = sum(math.sin(2*math.pi*freq*m*t + m) / m for m in (1, 2, 3)) * .5
            env = min(1, t*6) * min(1, (length - t)*4)
        out.append(v * env)
    return out

K, H = kick(), hat()
# progressão em Lá menor: Am F C G
prog = [(110.0, [220.0, 261.63, 329.63]), (87.31, [174.61, 220.0, 261.63]),
        (130.81, [261.63, 329.63, 392.0]), (98.0, [196.0, 246.94, 293.66])]
bars = int(DUR / (BEAT * 4)) + 1
for b in range(bars):
    root, chord = prog[b % 4]
    t0 = b * 4 * BEAT
    root *= TR; chord = [f*TR for f in chord]
    for k in range(4):
        if STYLE == 'calm' and k % 2: continue
        add(t0 + k*BEAT, K, .9 if STYLE != 'calm' else .5)
        add(t0 + k*BEAT + BEAT/2, H, .25)
        add(t0 + k*BEAT + BEAT*.75, H, .12)
    for k in range(8):
        if STYLE == 'calm' and k % 4: continue
        if STYLE == 'drive' or k in (0, 3, 6, 7) or b % 2:
            add(t0 + k*BEAT/2, note(root * (2 if k == 7 else 1), BEAT/2 * .9), .32)
    for f in chord:
        add(t0, note(f, BEAT*4, 'pad'), .05 if STYLE != 'calm' else .11)

peak = max(abs(x) for x in buf) or 1
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    fr = bytearray()
    for x in buf:
        v = int(max(-1, min(1, math.tanh(x / peak * 1.4))) * 30000)
        fr += struct.pack('<hh', v, v)
    w.writeframes(bytes(fr))
print('ok', DUR, 's')
