# Receitas ffmpeg

Sempre: `-v error -y`, saída em `out/`, nunca sobrescrever o bruto. Grave em `arquivo.tmp.mp4`
e renomeie no fim (o player pode estar com a versão antiga aberta).

## Inspecionar o bruto primeiro

```bash
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,color_transfer,sample_rate -of compact in.mp4
# folha de contato: 1 quadro a cada 0,25s, para achar os tempos certos olhando a imagem
ffmpeg -v error -i in.mp4 -vf "fps=4,scale=180:-1,tile=8x6" -frames:v 1 folha.jpg
# vários pedaços: -ss 12 antes do -i para começar em 12s
```
Olhe as folhas antes de escolher cortes. Para pose/expressão, escolha o quadro à mão;
nunca o primeiro quadro de um movimento.

## Cor (iPhone)

- Foto HEIC (Display P3) → sRGB:
  `sips -s format jpeg -m "/System/Library/ColorSync/Profiles/sRGB Profile.icc" in.HEIC --out out.jpg`
- Vídeo MOV HDR (HLG/bt2020, `color_transfer=arib-std-b67`) → SDR:
  `avconvert -s in.MOV -p Preset1920x1080 -o out.mov` (Mac). Em outros sistemas, ffmpeg com zscale:
  `-vf zscale=t=linear:npl=100,tonemap=hable,zscale=t=bt709:m=bt709:p=bt709,format=yuv420p`
- No scale final: `scale=...:out_color_matrix=bt709:out_range=tv` e as tags
  `-colorspace bt709 -color_primaries bt709 -color_trc bt709`.
- Pele avermelhada ou cor "lavada" = esqueceu um desses passos.

## Enquadrar em 9:16

```bash
# preencher (cover), rosto um pouco acima do centro
-vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)/2:(ih-1920)*0.4"
# vídeo horizontal sobre fundo desfocado dele mesmo
-filter_complex "[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:5,eq=brightness=-0.15[bg];[b]scale=1080:-2[fg];[bg][fg]overlay=0:(H-h)/2"
```

## Cortes

- Trecho exato: `trim=12.3:18.9,setpts=PTS-STARTPTS` e `atrim=12.3:18.9,asetpts=PTS-STARTPTS`.
- Muitos trechos: monte um filter_complex com `concat=n=N:v=1:a=1` em arquivo (`-filter_complex_script`).
  É o que o `cortar.py` faz.
- Microfade de 20ms no áudio de cada trecho evita estalo no corte.
- Corte de silêncio: `silencedetect=noise=-35dB:d=0.3` e folga de 0,1s antes/depois.
  Ambiente barulhento: `-30dB`. Fala calma/baixa: `-40dB`. Fala andando ou emocionada: não corte.
- Jump cut com zoom alternado (1.0 / 1.08) disfarça o pulo.

## Transições

- `xfade=transition=fade:duration=0.4:offset=T` (T = duração do 1º clipe - 0.4). Também:
  `fadewhite`, `slideleft`, `circleopen`, `zoomin`, `smoothleft`. Use `settb=1/30,fps=30` nos dois
  lados antes do xfade, senão dá erro de timebase. Áudio: `acrossfade=d=0.4`.
- Flash branco: `fade=t=out:st=X:d=0.25:color=white` no fim de um e `fade=t=in` no começo do outro.
- Zoom lento em foto (Ken Burns): `zoompan=z='min(zoom+0.0008,1.12)':d=150:s=1080x1920:fps=30`
  (escale a foto para 2x antes para não tremer). Algumas pessoas acham zoom em foto exagerado: pergunte.
- Evite efeitos que pareçam travamento: rastro (tmix) e quadro congelado.

## Sobreposições

```bash
# logo pequena 40% no canto superior direito
[1:v]scale=160:-1,format=rgba,colorchannelmixer=aa=0.4[lg];[0:v][lg]overlay=W-w-50:180
# PNG/legenda só num intervalo
overlay=0:0:enable='between(t,3.2,6.8)'
# PNG em loop durante todo o vídeo (mais confiável que -itsoffset em série)
-loop 1 -i titulo.png ... overlay=enable='between(t,0,4)'
# sequência de PNGs com durações variadas: concat demuxer (é o que o legendar.py faz)
file 'caps/0001.png'
duration 1.25
```

## Borrar dados pessoais (telefone, nome, documento)

```bash
[0:v]split[a][b];[b]crop=1080:220:0:0,boxblur=25:3[bl];[a][bl]overlay=0:0:enable='between(t,5.5,17.2)'
```
Confira quadro a quadro (fps=30) na entrada e saída de cada cena: o dado costuma aparecer
por 1 ou 2 quadros antes do borrão começar. Para texto queimado no vídeo: `delogo=x:y:w:h`.

## Efeitos que não mexem na cor

- Batida com brilho: `eq=brightness=0.08:enable='between(t,T,T+0.08)'` (só luminância).
- Tremor/zoom no beat: `crop` + `scale` com expressões de t.
- Pixelado rápido: `scale=iw/20:-1,scale=1080:1920:flags=neighbor`.
- Blend com `format=gbrp` antes, senão a imagem pode ficar roxa.
- Proibido em produto (roupa, comida, imóvel): hue, glitch RGB, LUT forte, "luz de balada".

## Exportação

```bash
-c:v libx264 -preset medium -crf 20 -maxrate 6M -bufsize 12M -pix_fmt yuv420p -r 30 \
-profile:v main -level 4.1 -c:a aac -b:a 192k -ar 48000 -movflags +faststart
```
- Entrada em JPEG/PNG sai `yuvj420p`: acrescente `scale=in_range=pc:out_range=tv,format=yuv420p`.
- Brutos 4K HEVC demoram (~15 min para 2 min de vídeo num Mac antigo). Para revisar, faça
  primeiro uma versão 540x960 `-preset ultrafast`.
- `crf 18` sem teto pode gerar centenas de MB. Use maxrate.
