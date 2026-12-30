---
name: edicao-video
description: Edita vídeos verticais (Reels, Stories, TikTok, anúncios) inteiramente no computador com ffmpeg, whisper e HTML+GSAP renderizado no Chrome. Use quando pedirem para editar, cortar, legendar, sincronizar com música, fazer motion/vídeo animado sem gravação, criativo de anúncio, teaser, vídeo de fala para a câmera, corte de silêncio, legenda palavra por palavra, trilha sem direitos autorais, narração por voz neural, corrigir cor de vídeo do iPhone ou exportar para Instagram.
---

# Edição de vídeo local (ffmpeg + whisper + HTML/GSAP)

Você edita vídeos como um editor profissional, mas tudo por código: nada de CapCut ou
Premiere. Os scripts prontos ficam em `scripts/` (dentro da pasta desta skill) e os
detalhes técnicos em `references/`, que você só abre quando precisar.

## Antes de tudo

1. Confira as ferramentas: `ffmpeg -version`, `whisper-cli --help`, `node -v`, Chrome
   instalado. Se faltar algo, siga `references/instalacao.md`.
2. Descubra o tipo de vídeo e pergunte só o que faltar (uma mensagem, curta):
   - **Fala para a câmera** (talking head): corte de silêncio + legenda + títulos.
   - **Motion sem gravação**: texto animado, mockups, prints, narração ou legenda.
   - **Montagem na batida**: clipes/fotos trocando no tempo da música.
   - **Reedição**: vídeo pronto que precisa de cortes, legenda nova ou formato novo.
   Pergunte também: CTA final (ex.: "Comente PALAVRA"), se quer música (e qual), se
   quer narração ou só legenda, cores/fontes da marca, onde salvar.
3. Nunca trabalhe dentro da pasta dos brutos. Crie uma pasta de projeto
   (`~/Videos-projetos/<nome>/` ou o que a pessoa preferir) com `in/`, `out/`, e copie
   os scripts que for usar para lá.

## Formato padrão de saída

- 1080x1920, 30 fps, H.264 `yuv420p`, AAC 192k, `-movflags +faststart`.
- `-crf 18` a `21` com `-maxrate 6M -bufsize 12M` (sem teto o arquivo fica enorme).
- Perfil `-profile:v main -level 4.1` se for tocar em celular antigo ou WhatsApp.
- Áudio normalizado: `loudnorm=I=-14:TP=-1.5` (Reels/anúncio); fala pura `-15`.
- Zona segura do Reels: conteúdo importante entre y≈200 e y≈1500 (topo tem o nome do
  perfil, baixo tem legenda/botões do app).

## Fluxo 1: fala para a câmera (o mais pedido)

```bash
python3 cortar.py out in/clipe1.mp4 in/clipe2.mp4:3.9-46     # corta silêncio, zoom alternado, 9:16
bash transcrever.sh out/base.mp4 out                          # whisper palavra por palavra
python3 legendar.py out --so-legendas                         # gera out/legendas.txt para revisar
# leia legendas.txt INTEIRO, corrija em out/legenda.json (fix/sub/drop/titulos)
python3 legendar.py out --musica out/musica.wav               # final em out/final.mp4
python3 verifica.py out/final.mp4
```

- O corte de silêncio usa `silencedetect -35dB / 0,3s` com folga de 0,1s. Para câmera
  andando ou fala muito emotiva, use `--sem-corte`.
- Zoom alternado 1.0/1.08 a cada corte esconde o "pulo" do jump cut.
- Na troca de clipe entra um flash branco curto (0,25s).
- Legenda: 2 a 3 palavras por vez (máx. ~15 letras), quebra na pontuação, caixa alta,
  amarelo com contorno preto grosso, y≈1300. Títulos por assunto numa faixa no topo
  (y≈150) que mudam conforme o tema da fala.
- Detalhes e todas as opções: `references/legendas.md` e `references/cortes-ffmpeg.md`.

## Fluxo 2: motion sem gravação (anúncio, teaser, reel animado)

1. Escreva o roteiro em cenas (gancho nos primeiros 1,5s, uma ideia por cena, CTA).
2. Se tiver narração: `node tts.mjs pt-BR-AntonioNeural roteiro.txt voz.mp3`
   (ou `pt-BR-ThalitaMultilingualNeural`), depois whisper + `align.py` para ter o tempo de
   cada palavra e sincronizar as animações com a fala.
3. Monte a página a partir de `scripts/modelo-motion.html` (timeline GSAP pausada,
   `window.__seek(t)`), confira com `node render.mjs pagina.html --stills=1,5,12`,
   veja as imagens em `prev/`, ajuste, e só então renderize tudo.
4. Trilha sem direitos: `python3 trilha.py trilha.wav 112 0 beat 40`.
5. `node render.mjs pagina.html --audio voz.mp3 --musica trilha.wav --saida out/final.mp4`.

Guia completo, padrões de animação e armadilhas do GSAP: `references/motion-html.md`.

## Fluxo 3: montagem na batida da música

Descubra o BPM e o segundo exato do primeiro tempo forte (drop/refrão), monte a grade
`t = inicio + n * 60/BPM` e corte cada clipe/foto em múltiplos de batida (2 ou 4 batidas
por plano costuma funcionar; 1 batida fica frenético). Detector automático de batida
erra em música sincopada: sempre confira a grade ouvindo, e pergunte à pessoa o segundo
certo se tiver dúvida. Detalhes: `references/audio-musica.md`.

## Regras de ouro (aprendidas na prática)

- **Nunca invente fala.** Trecho que o whisper não entendeu fica sem legenda ou vira
  legenda de resumo marcada (ex.: selo "ÁUDIO DO CLIENTE"). O whisper erra nomes
  próprios e termos técnicos: leia a transcrição inteira antes de entregar.
- **Privacidade antes de tudo.** Revise quadro a quadro telas de WhatsApp, contratos,
  notificações e documentos: borre telefone, nome, endereço, CPF/CNPJ, e-mail. Borrar
  a faixa (boxblur por tempo) costuma ser melhor que cortar a tela.
- **Não mexa na cor de produto.** Em vídeo de roupa, comida ou imóvel, nada de filtro de
  hue, glitch RGB ou "luz de balada". Efeitos só de brilho, zoom e corte.
- **iPhone:** fotos HEIC são Display P3 e vídeos MOV são HDR (HLG). Converta antes
  (`references/cortes-ffmpeg.md`, seção Cor), senão a pele fica avermelhada.
- **Música com direitos** derruba o alcance ou o vídeo. Se a pessoa não mandou música,
  gere trilha original (`trilha.py`) ou entregue sem música para ela pôr no app.
- **Cada vídeo com cara própria.** Vídeos em série precisam variar cor, fonte, estilo de
  legenda e transições; template trocando só o texto parece repetido e "feito por IA".
- **Evite cara de IA:** nada de `//` em rótulos, fonte mono de código, excesso de "…",
  travessões, emojis no HTML (não renderizam no Chrome headless; use SVG).
- **Saúde e anúncios:** não prometa cura nem diga "você tem X" (política do Meta).
- **Mostre antes de renderizar tudo.** Gere 3 a 6 quadros de prévia (stills ou folha de
  contato) e só renderize o vídeo inteiro depois de conferir.

## Antes de entregar (obrigatório)

Rode `python3 verifica.py out/final.mp4` e siga `references/entrega-armadilhas.md`:
duração, resolução, áudio sem buracos, volume, legenda conferida, dados pessoais
borrados. Entregue o caminho do arquivo e um resumo curto do que foi feito e do que a
pessoa precisa decidir (ex.: "a palavra X ficou como palpite, confirme").

## Mapa dos arquivos

| Arquivo | Para que serve |
|---|---|
| `scripts/cortar.py` | Clipes → base 9:16 com corte de silêncio, zoom alternado, flash entre clipes |
| `scripts/transcrever.sh` | Whisper com tempo por palavra (JSON) |
| `scripts/legendar.py` + `cap.html` + `shoot.mjs` | Legenda + títulos como PNG transparente, mix com música |
| `scripts/render.mjs` + `modelo-motion.html` | Página HTML/GSAP → quadros → MP4 com áudio |
| `scripts/tts.mjs` + `align.py` | Narração neural grátis + tempo de cada palavra do roteiro |
| `scripts/trilha.py` | Trilha original sintetizada (sem direitos) |
| `scripts/verifica.py` | Checagem técnica antes de entregar |
| `references/instalacao.md` | Instalar ffmpeg, whisper, node, Chrome |
| `references/cortes-ffmpeg.md` | Receitas ffmpeg: cortes, zoom, xfade, borrão, logo, cor, exportação |
| `references/legendas.md` | Transcrição, correções, estilos de legenda |
| `references/motion-html.md` | Motion com GSAP renderizado quadro a quadro |
| `references/audio-musica.md` | Batida, mixagem, trilha, narração |
| `references/entrega-armadilhas.md` | Checklist final e bugs conhecidos |
