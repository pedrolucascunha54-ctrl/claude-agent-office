# Checagem técnica antes de entregar. uso: python3 verifica.py video.mp4
# Confere resolução, fps, codec, duração, volume (LUFS) e BURACOS no áudio (pacotes faltando),
# que o volumedetect sozinho não pega.
import subprocess as s, json, sys, re

f = sys.argv[1]
p = json.loads(s.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', f],
                     capture_output=True, text=True).stdout)
v = next((x for x in p['streams'] if x['codec_type'] == 'video'), None)
a = next((x for x in p['streams'] if x['codec_type'] == 'audio'), None)
D = float(p['format']['duration']); MB = int(p['format']['size']) / 1e6
prob = []
print(f'arquivo: {f}\nduração: {D:.2f}s  tamanho: {MB:.1f} MB  bitrate: {MB * 8 / D:.1f} Mbps')
if v:
    fps = eval(v.get('avg_frame_rate', '0/1') + '+0') if v.get('avg_frame_rate', '0/0') != '0/0' else 0
    print(f"vídeo: {v['codec_name']} {v.get('profile', '')} {v['width']}x{v['height']} {fps:.2f}fps {v.get('pix_fmt')}")
    if (v['width'], v['height']) != (1080, 1920): prob.append(f"resolução {v['width']}x{v['height']} (Reels pede 1080x1920)")
    if v.get('pix_fmt') != 'yuv420p': prob.append('pix_fmt não é yuv420p (pode não tocar no celular)')
    if v.get('color_transfer') in ('arib-std-b67', 'smpte2084'): prob.append('vídeo ainda está em HDR (cor vai ficar estranha)')
else: prob.append('sem vídeo')
if a:
    print(f"áudio: {a['codec_name']} {a.get('sample_rate')}Hz {a.get('channels')}ch")
    pk = s.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', f],
               capture_output=True, text=True).stdout.split()
    ts = [float(x) for x in pk if x.replace('.', '', 1).replace('-', '', 1).isdigit()]
    gaps = [(ts[i], ts[i + 1] - ts[i]) for i in range(len(ts) - 1) if ts[i + 1] - ts[i] > 0.1]
    if ts and D - ts[-1] > 0.5: gaps.append((ts[-1], D - ts[-1]))
    for t, g in gaps[:10]: prob.append(f'buraco no áudio em {t:.2f}s ({g:.2f}s sem pacotes)')
    o = s.run(['ffmpeg', '-v', 'info', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    I = re.findall(r'I:\s+(-?[\d.]+) LUFS', o); TP = re.findall(r'Peak:\s+(-?[\d.]+) dBFS', o)
    if I:
        print(f'volume: {I[-1]} LUFS (alvo -14 a -16)  pico: {TP[-1] if TP else "?"} dBFS')
        if float(I[-1]) < -20: prob.append('áudio muito baixo')
        if TP and float(TP[-1]) > -0.5: prob.append('pico de áudio estourando (> -0.5 dBFS)')
    o = s.run(['ffmpeg', '-v', 'info', '-i', f, '-af', 'silencedetect=noise=-50dB:d=2', '-f', 'null', '-'], capture_output=True, text=True).stderr
    for m in re.findall(r'silence_start: ([\d.]+)', o)[:5]: print(f'  aviso: silêncio de 2s+ a partir de {float(m):.1f}s (é intencional?)')
else: print('áudio: nenhum (ok se a pessoa vai pôr música no app)')
print('\n' + ('PROBLEMAS:\n- ' + '\n- '.join(prob) if prob else 'tudo certo tecnicamente. Agora assista e confira legenda e dados pessoais.'))
