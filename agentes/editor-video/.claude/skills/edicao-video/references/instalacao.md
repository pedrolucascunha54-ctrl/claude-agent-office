# Instalação (uma vez só)

## Mac

```bash
# Homebrew, se não tiver: https://brew.sh
brew install ffmpeg whisper-cpp node imagemagick
# Google Chrome normal (https://www.google.com/chrome) — o render usa ele em modo invisível

# modelo do whisper (488 MB). "small" é o melhor custo-benefício em português.
mkdir -p ~/.cache/whisper-models
curl -L -o ~/.cache/whisper-models/ggml-small.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin

# dependências dos scripts de motion/narração
cd ~/.claude/skills/edicao-video/scripts && npm install
```

Mac Intel antigo: o `brew install whisper-cpp` pode compilar por ~10 min na primeira vez. É normal.
Não tente `pip install openai-whisper`: depende de torch, que não tem mais versão para Intel Mac.

## Windows

```powershell
winget install Gyan.FFmpeg OpenJS.NodeJS Google.Chrome ImageMagick.ImageMagick
```
- whisper: baixe o zip `whisper-bin-x64` em https://github.com/ggerganov/whisper.cpp/releases,
  extraia, ponha a pasta no PATH (o executável chama `whisper-cli.exe`) e baixe o mesmo
  `ggml-small.bin` para `%USERPROFILE%\.cache\whisper-models\`.
- Rode os scripts `.sh` pelo Git Bash ou WSL. O resto (python/node) funciona igual.
- `cd %USERPROFILE%\.claude\skills\edicao-video\scripts && npm install`

## Linux

`sudo apt install ffmpeg nodejs npm imagemagick chromium` + whisper.cpp compilado (`make`) e o mesmo modelo.

## Conferir

```bash
ffmpeg -version | head -1
whisper-cli --help | head -1
node -v            # 18 ou mais novo
python3 --version  # qualquer 3.x, os scripts não usam numpy
```

## Variáveis úteis

- `CHROME=/caminho/do/chrome` se o Chrome estiver em lugar diferente.
- `WHISPER_MODEL=/caminho/ggml-small.bin` se o modelo estiver em outra pasta.
- `VOCAB="Pix, Instagram, NomeDaMarca"` ajuda o whisper a acertar nomes próprios.

## Limitações do ffmpeg do Homebrew (Mac)

Muitas versões vêm sem `drawtext`/`libass` (texto/legenda direto no ffmpeg) e sem `zscale`
(conversão de HDR). Por isso esta skill desenha toda legenda e texto em HTML/Chrome e cola
como PNG, e converte HDR com o `avconvert` do próprio Mac. Funciona em qualquer ffmpeg.
