# Áudio, música e batida

## Mixagem padrão

- Voz: `loudnorm=I=-15:TP=-1.5:LRA=11`. Mix final de Reels/anúncio: `-14 LUFS`.
- Música sob a voz: `volume=0.12` a `0.16` (≈ -16 a -18 dB). Sem voz: música inteira.
  Um vídeo com `-12 dB` de música ficou inaudível; teste e ouça.
- `amix=...:normalize=0` (senão o amix abaixa tudo) e `afade` de entrada 1,5s e saída 2,5s.
- Música mais curta que o vídeo: `-stream_loop -1 -i musica.wav` + `-t DURACAO`.
- Renderize a música num WAV à parte antes do mix final. Um `loudnorm` de música dentro do
  mesmo filter_complex pesado de vídeo já gerou buracos de 3s no áudio (pacotes AAC faltando).
- Saída sempre `aresample=48000` (o loudnorm sobe para 192 kHz internamente).

## Direitos autorais

- Música comercial no arquivo pode derrubar alcance ou bloquear o vídeo. Opções:
  1. Entregar sem música e a pessoa escolhe a música dentro do Instagram (mais seguro).
  2. Trilha original sintetizada: `python3 trilha.py trilha.wav BPM SEMITONS estilo DURACAO`
     (`beat` animado, `calm` para fala, `drive` intenso). Python puro.
  3. Música que a pessoa mandou/escolheu (responsabilidade dela).
- Trecho sem fala do bruto com música de fundo de outra pessoa: mute e use a trilha.

## Narração neural grátis

`node tts.mjs pt-BR-AntonioNeural roteiro.txt voz.mp3 +8%` (Edge TTS, sem chave de API).
Vozes: `pt-BR-AntonioNeural`, `pt-BR-ThalitaMultilingualNeural`, `pt-BR-FranciscaNeural`.
Muito melhor que o `say` do Mac. Erro 429 = pediu rápido demais; espere e repita.
Pergunte antes se a pessoa quer voz ou só legenda (muitos preferem só legenda + música).

## Sincronizar com a batida

1. Ache o BPM e o tempo do primeiro beat forte (drop/refrão). Ouça! Peça à pessoa o segundo
   exato se tiver dúvida ("o refrão entra em 1:26,1?").
2. Grade: `beat(n) = inicio + n * 60/BPM`. Corte em múltiplos de 2 ou 4 beats (cerca de 1,9 a
   2,1s por plano em ~116 BPM ficou bom; 1,2s ficou "rápido demais" para mostrar produto).
3. Detector automático de beat (energia/onset) erra em música sincopada (±250ms). Use-o só
   para estimar e confirme com uma grade fixa numa janela longa (60s+).
4. Ponha os cortes ~1 quadro ANTES do beat (o olho percebe o corte um pouco depois).
5. Pré-drop: segure tensão (zoom lento, desfoque leve, tela escura) e corte seco no drop.

```bash
# conferir a grade: clique no beat por cima da música
python3 -c "import sys;b=60/float(sys.argv[1]);s=float(sys.argv[2]);print('|'.join(f'{s+i*b:.3f}' for i in range(32)))" 125 76.962
```

## Efeitos sonoros

Pops, whoosh e "ding" de notificação marcam entradas no motion. Gere sintetizados (seno com
envelope rápido, ruído filtrado) ou use bancos livres. Volume ~0,5 abaixo da voz.
