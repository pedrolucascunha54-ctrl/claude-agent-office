# Checklist de entrega e armadilhas conhecidas

## Antes de entregar

- [ ] `python3 verifica.py final.mp4` sem PROBLEMAS (1080x1920, 30fps, yuv420p, áudio 48 kHz
      sem buracos, -14 a -16 LUFS, sem HDR).
- [ ] Assistiu (ou olhou folha de contato a 1 quadro/s): nenhuma tela preta, corte cortando
      palavra no meio, legenda atrasada ou presa na tela.
- [ ] Legenda lida inteira, palpites listados para a pessoa confirmar.
- [ ] Dados pessoais borrados quadro a quadro (telefone, nome, endereço, documento, e-mail,
      chave Pix, notificações). Contrato: mostre só o valor ou a assinatura.
- [ ] Nada de marca/logo de terceiros que a pessoa não quer (camiseta de outra festa, logo de
      concorrente): corte ou cubra com legenda/elemento.
- [ ] Nenhum conteúdo comprometedor que passou batido no fundo do vídeo.
- [ ] Música: sem direitos, ou combinada com a pessoa.
- [ ] Cor da pele/produto igual ao original (compare a média RGB de uma área: diferença < 3%).
- [ ] CTA certo e legível nos últimos segundos.
- [ ] Nome do arquivo descritivo ("Cliente - Tema - v2.mp4"), na pasta combinada.

## Entrega

Diga o caminho do arquivo, a duração, o que foi feito em 2 ou 3 linhas e o que precisa da
decisão da pessoa. Ofereça versões (com/sem música, duas trilhas) quando fizer sentido. Não
abra o player sozinho se a pessoa não quiser: mostrar no Finder/Explorer basta.

## Armadilhas que já aconteceram

- **"Travou e ficou sem som"**: o player estava com a versão antiga aberta enquanto o arquivo
  era regravado. Grave em `.tmp.mp4` e renomeie no fim; feche o player antes de reabrir.
- **Buraco de ~3s sem som**: loudnorm de música no mesmo filter_complex de vídeo pesado.
  Renderize a música à parte. `volumedetect` NÃO pega esse problema; o `verifica.py` pega.
- **Pele vermelha**: HEIC/HDR do iPhone sem conversão de cor.
- **Imagem roxa**: blend sem `format=gbrp`.
- **Vídeo não toca no celular/WhatsApp**: `yuvj420p` ou perfil High 5.0. Use yuv420p, Main 4.1.
- **Legendas encadeadas com `-itsoffset` sumindo**: use PNG em loop com `enable=` ou concat demuxer.
- **Trilha via ffconcat de imagens dessincronizada**: renderize os quadros numerados a 30fps.
- **`tpad` não estendeu o vídeo**: componha sobre `color=black:s=1080x1920:d=DUR`.
- **xfade com erro de timebase**: `settb=1/30,fps=30` nos dois lados.
- **Whisper esticou a última frase**: confira com silencedetect.
- **Duas instâncias de whisper**: trava a máquina. Uma por vez.
- **Chrome headless não sobe** na primeira vez: rode de novo.
- **Folhas de contato** são a forma mais rápida de "ver" o vídeo: use sempre antes de escolher
  cortes e antes de entregar.

## Recortar pessoa do fundo (opcional, Mac)

O Vision do macOS faz máscara de pessoa com qualidade boa até em cabelo (Swift, sem instalar
nada). Floodfill por cor falha quando a pele parece com o fundo. Com a máscara:
```bash
magick mascara.png -colorspace gray -level 20%,85% m2.png
magick foto.png m2.png -alpha off -compose CopyOpacity -composite -trim +repage recorte.png
```
Em outros sistemas: `rembg` (Python) ou remove.bg. Útil para texto ATRÁS da pessoa e
fundo trocado; para vídeo é lento (~2s por quadro), use em trechos curtos.
