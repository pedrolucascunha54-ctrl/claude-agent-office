# Legenda palavra-a-palavra + títulos por assunto + música → vídeo final.
# uso: python3 legendar.py PASTA [--so-legendas] [--musica trilha.wav] [--vol 0.13] [--saida final.mp4]
# Lê PASTA/base.mp4 e PASTA/palavras.json. Correções em PASTA/legenda.json (criado na 1ª execução):
#   "fix":    {"palavra": "Palavra"}              troca em todo o vídeo
#   "sub":    {"12.4|palavra": "nova frase"}      troca só a palavra que começa ~12.4s ("" apaga)
#   "drop":   ["30.5|ne", "31.0"]                 remove (tempo|palavra ou só tempo)
#   "titulos": [[0, "Título do começo"], [15.2, "Próximo assunto"]]   faixa no topo, por tempo
#   "max_palavras": 3, "max_letras": 15
import subprocess as s, json, re, sys, os

args = sys.argv[1:]
def opt(name, default):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
    return default
MUS = opt('--musica', None); VOL = float(opt('--vol', 0.13)); SAIDA = opt('--saida', None)
SO = '--so-legendas' in args
O = [a for a in args if not a.startswith('--')][0]
AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = SAIDA or f'{O}/final.mp4'

def dur(f):
    return float(s.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f],
                       capture_output=True, text=True).stdout)
END = dur(f'{O}/base.mp4')
cfgf = f'{O}/legenda.json'
if not os.path.exists(cfgf):
    json.dump({'fix': {}, 'sub': {}, 'drop': [], 'titulos': [], 'max_palavras': 3, 'max_letras': 15},
              open(cfgf, 'w'), indent=1, ensure_ascii=False)
C = json.load(open(cfgf))

def casa(chave, t, w):
    p = str(chave).split('|')
    return abs(float(p[0]) - t) < 0.08 and (len(p) < 2 or p[1].lower() == w.lower())

words = []
for x in json.load(open(f'{O}/palavras.json'))['transcription']:
    w = x['text'].strip(); a = x['offsets']['from'] / 1000; b = x['offsets']['to'] / 1000
    if not w or w.startswith('[') or w.startswith('('): continue
    core = re.sub(r'[.,!?…:;]+$', '', w); tail = w[len(core):]
    if any(casa(k, a, core) for k in C.get('drop', [])): continue
    for k, nova in C.get('sub', {}).items():
        if casa(k, a, core): core = nova
    core = C.get('fix', {}).get(core, core)
    if core.strip(): words.append([a, max(b, a + 0.05), core + tail])

MAXP = C.get('max_palavras', 3); MAXL = C.get('max_letras', 15)
ch = []; cur = []
for w in words:
    txt = ' '.join(x[2] for x in cur + [w])
    if cur and (len(cur) >= MAXP or len(re.sub(r'[^\w%]', '', txt)) > MAXL or w[0] - cur[-1][1] > 0.6):
        ch.append(cur); cur = []
    cur.append(w)
    if re.search(r'[.!?]$', w[2]) or (re.search(r',$', w[2]) and len(cur) >= 2): ch.append(cur); cur = []
if cur: ch.append(cur)

ev = []
for i, c in enumerate(ch):
    a = c[0][0]; nxt = ch[i + 1][0][0] if i + 1 < len(ch) else END
    b = min(nxt, c[-1][1] + 0.5)
    txt = re.sub(r'[.,;:]+(?=\s|$)', '', ' '.join(x[2] for x in c)).replace('...', '…')
    ev.append((a, b, txt))
open(f'{O}/legendas.txt', 'w').write('\n'.join(f'{a:7.2f}  {t}' for a, b, t in ev) + '\n')
print(f'{len(ev)} legendas → {O}/legendas.txt  (corrija em {cfgf})')
if SO: sys.exit()

TIT = sorted(C.get('titulos', []))
def tit(t):
    v = [x for st, x in TIT if st <= t + 1e-6]
    return v[-1] if v else ''
cuts = sorted(set([0, END] + [x for x, _ in TIT] + [e[0] for e in ev] + [e[1] for e in ev]))
st = []
for k in range(len(cuts) - 1):
    t0, t1 = cuts[k], cuts[k + 1]
    if t1 - t0 < 1 / 60 or t0 >= END: continue
    m = (t0 + t1) / 2
    key = (tit(m), next((e[2] for e in ev if e[0] <= m < e[1]), ''))
    if st and st[-1]['key'] == key: st[-1]['t1'] = t1; continue
    st.append({'key': key, 't0': t0, 't1': t1})
uniq = {}
for x in st:
    if x['key'] not in uniq: uniq[x['key']] = f'{len(uniq):04d}.png'
    x['file'] = uniq[x['key']]
json.dump([{'t': k[0], 'c': k[1], 'file': f} for k, f in uniq.items()], open(f'{O}/states.json', 'w'), ensure_ascii=False)
with open(f'{O}/caps.txt', 'w') as f:
    for x in st: f.write(f"file 'caps/{x['file']}'\nduration {x['t1'] - x['t0']:.4f}\n")
    f.write(f"file 'caps/{st[-1]['file']}'\n")
s.run(['rm', '-rf', f'{O}/caps'])
s.run(['node', f'{AQUI}/shoot.mjs', O, os.environ.get('CAP_HTML', f'{AQUI}/cap.html')], check=True)

ins = ['-i', f'{O}/base.mp4', '-f', 'concat', '-safe', '0', '-i', f'{O}/caps.txt']
fl = '[1:v]format=rgba[c];[0:v][c]overlay=0:0:shortest=1[v];[0:a]loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[vo]'
if MUS:
    ins += ['-stream_loop', '-1', '-i', MUS]
    fl += (f';[2:a]volume={VOL},afade=t=in:d=1.5,afade=t=out:st={max(0, END - 2.5):.2f}:d=2.5[mu];'
           '[vo][mu]amix=inputs=2:duration=first:normalize=0[a]')
else:
    fl += ';[vo]anull[a]'
tmp = SAIDA + '.tmp.mp4'
s.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', fl, '-map', '[v]', '-map', '[a]', '-t', f'{END:.3f}', '-r', '30',
       '-c:v', 'libx264', '-crf', '20', '-maxrate', '6M', '-bufsize', '12M', '-preset', 'medium', '-pix_fmt', 'yuv420p',
       '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp], check=True)
os.replace(tmp, SAIDA)
print('ok', SAIDA)
