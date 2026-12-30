# Junta clipes num vídeo base 1080x1920 com corte de silêncio, zoom alternado e flash entre clipes.
# uso: python3 cortar.py PASTA_SAIDA clipe1.mp4 [clipe2.mp4:3.9-46 ...] [--sem-corte] [--sem-zoom] [--db -35] [--min 0.3]
# clipe:INI-FIM usa só esse trecho (segundos do clipe original). Saída: PASTA/base.mp4 e PASTA/cortes.json
import subprocess as s, json, re, sys, os

args = sys.argv[1:]
def opt(name, default):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
    return default
DB = float(opt('--db', -35)); MIN = float(opt('--min', 0.3))
SEM_CORTE = '--sem-corte' in args; SEM_ZOOM = '--sem-zoom' in args
args = [a for a in args if not a.startswith('--')]
if len(args) < 2: sys.exit(__doc__ or 'uso: python3 cortar.py PASTA clipe1.mp4 [clipe2.mp4:ini-fim ...]')
OUT, clips = args[0], []
os.makedirs(OUT, exist_ok=True)
for a in args[1:]:
    m = re.match(r'^(.*?):([\d.]+)-([\d.]+)$', a)
    clips.append((m.group(1), float(m.group(2)), float(m.group(3))) if m else (a, 0.0, None))

def dur(f):
    return float(s.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f],
                       capture_output=True, text=True).stdout)
def tem_audio(f):
    return bool(s.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', f],
                      capture_output=True, text=True).stdout.strip())

def falas(f, a0, b0):
    """trechos com fala dentro de [a0,b0]"""
    if SEM_CORTE or not tem_audio(f): return [(a0, b0)]
    o = s.run(['ffmpeg', '-i', f, '-af', f'silencedetect=noise={DB}dB:d={MIN}', '-f', 'null', '-'],
              capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', o)]
    en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', o)]
    D = dur(f)
    if len(en) < len(st): en.append(D)
    P = 0.1; k = []; cur = 0.0
    for a, b in zip(st, en):
        if a + P > cur: k.append((cur, min(D, a + P)))
        cur = max(0, b - P)
    if cur < D: k.append((cur, D))
    k = [(max(a, a0), min(b, b0)) for a, b in k]
    return [(a, b) for a, b in k if b - a > 0.15]

seg = []; T = 0.0  # (indice_clipe, ini, fim, tempo_na_saida)
for i, (f, a0, b0) in enumerate(clips):
    b0 = b0 if b0 is not None else dur(f)
    for a, b in falas(f, a0, b0):
        seg.append((i, a, b, T)); T += b - a
if not seg: sys.exit('nenhum trecho com fala encontrado (tente --db -40 ou --sem-corte)')

fc = []
for n, (i, a, b, t) in enumerate(seg):
    z = 1.0 if SEM_ZOOM or n % 2 == 0 else 1.08
    d = b - a; fd = min(0.25, d / 2); fx = ''
    if n > 0 and seg[n - 1][0] != i: fx += f',fade=t=in:st=0:d={fd:.3f}:color=white'
    if n < len(seg) - 1 and seg[n + 1][0] != i: fx += f',fade=t=out:st={d - fd:.3f}:d={fd:.3f}:color=white'
    W = int(1080 * z) // 2 * 2; H = int(1920 * z) // 2 * 2
    # preenche 9:16 (cover) e enquadra um pouco acima do centro, onde fica o rosto
    fc.append(f"[{i}:v]trim={a}:{b},setpts=PTS-STARTPTS,scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,"
              f"crop=1080:1920:(iw-1080)/2:(ih-1920)*0.4,setsar=1,fps=30{fx}[v{n}];")
    if tem_audio(clips[i][0]):
        fc.append(f"[{i}:a]atrim={a}:{b},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,"
                  f"afade=t=in:d=0.02,afade=t=out:st={max(0, d - 0.02):.3f}:d=0.02[a{n}];")
    else:
        fc.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{d:.3f}[a{n}];")
N = len(seg)
fc.append(''.join(f'[v{n}][a{n}]' for n in range(N)) + f'concat=n={N}:v=1:a=1[v][a]')
open(f'{OUT}/fc.txt', 'w').write(''.join(fc))
ins = sum([['-i', f] for f, _, _ in clips], [])
s.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex_script', f'{OUT}/fc.txt', '-map', '[v]', '-map', '[a]',
       '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
       f'{OUT}/base.mp4'], check=True)
json.dump([{'clipe': clips[i][0], 'ini': a, 'fim': b, 'saida': t} for i, a, b, t in seg],
          open(f'{OUT}/cortes.json', 'w'), indent=1, ensure_ascii=False)
total = sum(dur(f) if b is None else b - a for f, a, b in clips)
print(f'ok {OUT}/base.mp4  {N} trechos  {T:.1f}s (de {total:.1f}s)')
