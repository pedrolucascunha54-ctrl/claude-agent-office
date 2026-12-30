# Motion com HTML + GSAP (vídeo sem gravação)

A ideia: cada vídeo é uma página HTML 1080x1920 com uma timeline GSAP **pausada**. O
`render.mjs` abre no Chrome invisível, chama `window.__seek(t)` para cada quadro (t = n/30),
tira um print e o ffmpeg junta tudo com o áudio. Resultado determinístico: o mesmo t sempre
dá a mesma imagem, então nunca "pula" quadro.

## Contrato da página

```js
const tl = gsap.timeline({ paused: true });
// ... animações com posição absoluta em segundos: tl.from(el, {...}, 2.4)
window.__ready = (async () => { await document.fonts.ready; return DURACAO; })();
window.__seek = (t) => { tl.seek(t, false); /* + atualizar legenda, vídeo, canvas */ };
```
- `__seek` não pode retornar a timeline (o puppeteer tenta serializar e trava).
- Tudo que depende de tempo tem que vir do `t`, nunca de `Date.now()`, `requestAnimationFrame`
  ou `setTimeout`. Canvas/shader: desenhe a cena em função de `t` dentro do `__seek`.
- Vídeo dentro do HTML: não use `<video>` (o seek é impreciso). Extraia os quadros
  (`ffmpeg -i clip.mp4 -vf fps=30 q/%04d.jpg`) e troque o `src` de um `<img>` no seek
  (espere o `onload` antes de retornar: `__seek` pode ser async).
- Gravar um site rolando: puppeteer com viewport 390x844 @2x (celular) ou 1440x900 e
  `page.evaluate(()=>scrollTo(0,y))` a cada quadro; feche aviso de cookies antes.

## Ciclo de trabalho

1. Roteiro em cenas, com tempo. Gancho até 1,5s. CTA claro nos últimos 3 a 5s.
2. Com narração: `node tts.mjs pt-BR-AntonioNeural roteiro.txt voz.mp3` →
   `bash transcrever.sh voz.mp3 out` → `python3 align.py roteiro.txt out/palavras.json voz.mp3 palavras.js`.
   Na página, `<script src="palavras.js">` dá `window.WORDS` [{w,s,e}] e `window.DUR`.
   Crie uma função `cue('frase do roteiro')` que devolve o tempo em que a frase começa e
   ancore cada animação na fala (muito melhor que tempo fixo).
3. `node render.mjs pagina.html --stills=0.5,3,8,15` e olhe as imagens em `prev/`.
   `--preview` gera uma folha com 40 quadros (`prev/contato.jpg`).
4. Renderize: `node render.mjs pagina.html --audio voz.mp3 --musica trilha.wav --saida out/final.mp4`.
   ~0,1 a 1s por quadro dependendo do peso da página.
5. Camada transparente para pôr sobre um vídeo filmado: `--transparente` (ProRes 4444) e
   depois `overlay` no ffmpeg.

## Direção de arte (o que faz não parecer template)

- Cada vídeo com linguagem própria: paleta, par de fontes, tipo de transição e "cenário"
  (revista, museu, planta técnica, neon, story do Instagram, tela do Google...). Trocar só o
  texto de um template deixa a série com cara repetida.
- Tipografia grande e com contraste de peso. Uma ideia por cena, poucas palavras.
- Movimento com propósito: entrada com `back.out`/`power3.out`, stagger curto (0,08 a 0,15s),
  saída rápida (0,2 a 0,3s). Nada parado mais de ~2,5s.
- Mockups (celular, navegador, WhatsApp, notificação de pedido/Pix) com prints REAIS do produto.
- Prova social real (print de avaliação, áudio/depoimento autorizado). Nunca invente depoimento.
- Marca d'água: logo pequena fixa + @ discreto. Pode ser aplicada no ffmpeg depois, sem re-renderizar.
- Evite: rótulos com `//`, fonte monoespaçada, "…" e "·" decorativos, travessões, emojis.

## Armadilhas do GSAP

- Esconda cenas com `display:none` (`tl.set(el,{display:'block'},t)`), não com visibility (o filho vaza).
- Nunca posicione tween em tempo negativo: desloca a timeline inteira.
- `fromTo` depois de outro tween no mesmo alvo: use `immediateRender:false`.
- Palavras em `inline-block` animadas: o GSAP pode bagunçar os espaços. Use `margin-right` em
  cada `.w` e nenhum nó de espaço entre os spans.
- Classe: `attr:{class:'x'}` (o `className` não funciona no GSAP 3).
- Elementos com `transform` criam novo empilhamento: defina `z-index` explícito por ordem.
- Shader/WebGL no headless: `--use-angle=swiftshader --enable-unsafe-swiftshader` (lento, mas funciona).
- O modelo usa GSAP e fontes por CDN: precisa de internet no render. Para offline, baixe o
  `gsap.min.js` e as fontes para a pasta do projeto.
- Se o Chrome não subir na primeira execução, rode de novo.
