#!/bin/bash
# Transcreve com tempo por palavra. uso: bash transcrever.sh video.mp4 PASTA_SAIDA
# Gera PASTA/palavras.json (formato whisper-cli -oj). Variáveis opcionais:
#   WHISPER_MODEL=caminho/ggml-small.bin   VOCAB="Pix, Instagram, NomeDaMarca"   LANG_W=pt
set -e
IN="$1"; OUT="${2:-.}"
MODEL="${WHISPER_MODEL:-$HOME/.cache/whisper-models/ggml-small.bin}"
[ -f "$MODEL" ] || { echo "modelo não encontrado: $MODEL (veja references/instalacao.md)"; exit 1; }
mkdir -p "$OUT"
ffmpeg -v error -y -i "$IN" -vn -ar 16000 -ac 1 -c:a pcm_s16le "$OUT/audio16k.wav"
EXTRA=()
[ -n "$VOCAB" ] && EXTRA+=(--prompt "$VOCAB")
# -ml 1 -sow = um item por palavra; -dtw melhora o tempo de cada palavra
whisper-cli -m "$MODEL" -l "${LANG_W:-pt}" -ml 1 -sow -dtw small -t 8 "${EXTRA[@]}" \
  -oj -of "$OUT/palavras" -f "$OUT/audio16k.wav" > "$OUT/whisper.log" 2>&1
echo "ok $OUT/palavras.json"
