# Casa as palavras do ROTEIRO (texto certo) com os tempos do whisper → palavras.js para o HTML de motion.
# Assim a legenda usa o texto exato do roteiro e o tempo real da narração.
# uso: python3 align.py roteiro.txt palavras.json voz.mp3 saida/palavras.js
import json, sys, re, unicodedata, difflib, subprocess, os

txt, wjson, audio, out = sys.argv[1:5]
def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in s if unicodedata.category(c) != 'Mn'))

script = open(txt, encoding='utf8').read().split()
ws = []
for seg in json.load(open(wjson, encoding='utf8'))['transcription']:
    t = seg['text'].strip()
    if t and norm(t): ws.append((norm(t), seg['offsets']['from'] / 1000, seg['offsets']['to'] / 1000))

a = [norm(w) for w in script]; b = [w[0] for w in ws]
sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
times = [None] * len(script)
for tag, i1, i2, j1, j2 in sm.get_opcodes():
    if tag == 'equal':
        for k in range(i2 - i1): times[i1 + k] = (ws[j1 + k][1], ws[j1 + k][2])
    elif tag == 'replace' and j2 > j1:
        s, e = ws[j1][1], ws[j2 - 1][2]; n = i2 - i1
        for k in range(n): times[i1 + k] = (s + (e - s) * k / n, s + (e - s) * (k + 1) / n)
for i in range(len(times)):  # buracos: interpola entre vizinhos
    if times[i] is None:
        p = next((times[j][1] for j in range(i - 1, -1, -1) if times[j]), 0)
        q = next((times[j][0] for j in range(i + 1, len(times)) if times[j]), p + .3)
        times[i] = (p, max(p + .05, min(q, p + .3)))
dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audio]))
words = [{'w': w, 's': round(t[0] + .15, 3), 'e': round(t[1] + .15, 3)} for w, t in zip(script, times)]  # +0.15 = adelay do render.mjs
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
with open(out, 'w', encoding='utf8') as f:
    f.write('window.WORDS=' + json.dumps(words, ensure_ascii=False) + ';\nwindow.DUR=' + str(round(dur + 1.4, 2)) + ';\n')
ok = sum(i2 - i1 for t, i1, i2, j1, j2 in sm.get_opcodes() if t == 'equal')
print(f'{ok}/{len(script)} palavras casadas, narração {dur:.1f}s → {out}')
