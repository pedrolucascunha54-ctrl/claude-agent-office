# Legendas

## Transcrição (whisper.cpp)

```bash
ffmpeg -i video.mp4 -ar 16000 -ac 1 -c:a pcm_s16le audio.wav
whisper-cli -m ~/.cache/whisper-models/ggml-small.bin -l pt -ml 1 -sow -dtw small -oj -of palavras -f audio.wav
```
- `-ml 1 -sow` = um item por palavra. `-dtw small` = tempo mais preciso por palavra.
- `--prompt "Pix, Instagram, Claude, NomeDaMarca"` melhora nomes próprios.
- Transcreva o vídeo JÁ CORTADO (base.mp4): os tempos saem direto no tempo final.
- Lento: ~10 min para 4 min de áudio num Mac antigo. Rode UM whisper por vez (em paralelo
  trava a máquina). `-t 8` usa 8 threads.
- Música alta atrapalha. Se tiver fala + música, use `-mc 0` e, se der, corte a faixa de voz
  (`highpass=f=150,lowpass=f=4000`) só para transcrever.
- O whisper às vezes estica a ÚLTIMA frase vários segundos: confira o fim com `silencedetect`.
- Áudio de WhatsApp tocado pelo alto-falante e gravado de novo: o whisper não entende. Faça uma
  legenda-resumo e marque (ex.: selo "ÁUDIO DO CLIENTE"), e avise a pessoa.
- Se o vídeo já tem legenda queimada (palavra por palavra), OCR dos quadros (Vision no Mac,
  tesseract) dá texto e tempo melhores que o whisper. Apague a antiga com `delogo` por trecho.

## Revisão (obrigatória)

1. `python3 legendar.py out --so-legendas` e leia o `legendas.txt` inteiro.
2. Erros comuns do whisper em pt-BR: nomes próprios, marcas, termos técnicos, terminações de
   verbo, palavras parecidas ("dispensa/despensa", "ocupado/culpado"). Tudo que for palpite,
   avise a pessoa na entrega.
3. Corrija em `legenda.json`:
   - `fix` troca uma palavra em todo lugar. Cuidado com palavras comuns ("vem", "que").
   - `sub` troca só uma ocorrência: chave `"tempo|palavra"` (tempo da palavra no base.mp4).
     Valor pode ter várias palavras ou "" para apagar.
   - `drop` remove muletas e repetições ("né", "é...", gaguejos).
4. Nunca invente o que a pessoa não disse. Trecho incompreensível fica sem legenda.

## Estilo

Padrão que funciona em Reels de fala:
- 2 a 3 palavras por vez, máximo ~15 letras, quebra em pontuação e em pausa > 0,6s.
- Caixa alta, fonte bem pesada (Arial Black, Anton, Archivo Black, Montserrat 900), 70 a 90px.
- Cor forte (amarelo #FFD400, branco) com contorno preto grosso (`-webkit-text-stroke:14px`
  com `paint-order:stroke fill` para o contorno não comer a letra).
- Posição y≈1250 a 1400 (acima da área de legenda/botões do app, abaixo do rosto).
- Títulos por assunto: faixa colorida no topo (y≈150), frases curtas de 3 a 6 palavras que
  resumem o trecho, mudam quando o assunto muda. Ajudam quem assiste sem som.
- Destaque de palavra-chave em outra cor; palavra falada acendendo (karaokê) no motion.
- Variações por cliente/série: tarja preta atrás de cada linha, caixa arredondada, fonte da
  marca, cor da marca. Troque em `cap.html` (variáveis CSS) e passe `CAP_HTML=meu-cap.html`.

## Acentos e fontes

- Chrome desenha qualquer fonte: use `@font-face` com o arquivo .ttf/.woff2 da marca ou Google Fonts.
- `background-clip:text` com line-height curto corta acento: acrescente `padding-top`.
- Emojis não renderizam no Chrome headless: use SVG ou imagem.
- Ao copiar texto para a área de transferência no Mac: `LANG=en_US.UTF-8 pbcopy`, senão ç/ã quebram.
