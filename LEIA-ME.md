# Escritório de Agentes IA da sua agência

Um painel no navegador onde 7 agentes de IA (Claude) trabalham pra sua agência, cada um com uma especialidade. Você conversa com eles como num chat, eles passam tarefa um pro outro, e **nada sai pro mundo sem o seu clique** (publicar, enviar, subir site, gastar).

Roda no seu próprio computador (Mac ou Windows). Usa o **seu** Claude: o login do seu plano (Pro ou Max) ou uma chave de API sua.

## A equipe

| Agente | O que faz |
|---|---|
| Chefe | Recebe o pedido grande, separa em tarefas e distribui. Comece por ele. |
| CopyWriter | Roteiro de Reels, carrossel, Stories, legenda, copy de anúncio. |
| Editor de Vídeo | Corta, legenda palavra por palavra, sincroniza com música, motion sem gravação. |
| Gestor de Tráfego | Diagnóstico e plano de campanha (Meta e Google), relatório pro cliente. |
| SDR | Acha cliente novo no Google Maps e na Biblioteca de Anúncios e deixa a mensagem pronta. |
| Construtor de Sites | Site de cliente com visual forte e SEO pronto. |
| Construtor de Automação | Fluxo de WhatsApp e Instagram (atendimento, agenda, recuperação). |

## O que precisa antes

1. **Node.js** versão LTS (nodejs.org).
2. **Claude Code** instalado pelo instalador oficial (docs.claude.com, procure "Claude Code setup"). No Windows o Claude Code também pede o **Git for Windows** (git-scm.com).
3. **Plano Claude Pro ou Max** com login feito no Claude Code (abra o terminal, digite `claude` e faça o login uma vez). Ou, se preferir pagar por uso, uma chave de API da Anthropic.

Recomendado: plano Max se for usar todo dia. No Pro o limite acaba rápido com vários agentes trabalhando juntos.

## Instalação (o próprio Claude Code instala)

Abra esta pasta no Claude Code (ou no terminal, dentro da pasta, digite `claude`) e cole:

> Leia o LEIA-ME.md desta pasta e instale o escritório pra mim. 1) Confira se tenho Node.js e Claude Code; se faltar algo, me diga como instalar e espere. 2) Crie o config/segredos.json a partir do config/segredos.exemplo.json: me pergunte o nome da minha agência e se vou usar o login do meu plano Claude (aí deixe anthropicKey vazio "") ou uma chave de API; o Gemini é opcional, se eu não tiver deixe a chave vazia. 3) Troque o nome e o e-mail em config/usuarios-iniciais.json pelos meus. 4) Rode `node --test tests/` e me diga se passou. 5) Ligue o escritório com `node servidor/index.js`, me mostre a senha que aparece em estado/senhas-iniciais.txt e abra http://127.0.0.1:4747 no navegador. 6) Me explique em 5 linhas como usar.

## Uso no dia a dia

- **Abrir:** dois cliques em `Abrir Escritorio.command` (Mac) ou `Abrir Escritorio.bat` (Windows). Deixe a janela preta aberta enquanto usa.
  - No Mac, na primeira vez, se disser que não pode abrir: botão direito no arquivo, Abrir, Abrir.
- **Primeira conversa:** fale com o **Chefe**. Ele pergunta sobre a sua agência (nome, cidade, o que vende, nichos, tom de voz) e grava nas regras que todos os agentes leem. Depois pergunta seus clientes e cria uma ficha pra cada um na pasta `clientes/`.
- **Clientes:** cada cliente tem um arquivo em `clientes/`. Quanto mais completo, menos você explica de novo. Os agentes atualizam sozinhos quando aprendem algo.
- **Aprovações:** o aviso "aguardando você" mostra o que os agentes querem fazer. Você aprova ou recusa com um comentário.
- **Gasto:** o botão Gasto mostra quanto cada agente usou. No plano Claude não tem cobrança extra, só gasta o seu limite.
- **Equipe:** se você tiver sócio ou funcionário, o botão Equipe cria acesso pra eles. Só o dono aprova.
- **Imagens (opcional):** com uma chave do Gemini (Google AI Studio) no segredos.json, os agentes geram imagens.

## Segurança

- O escritório só abre neste computador (127.0.0.1). Ninguém de fora acessa.
- Os agentes não veem as chaves. Uma trava barra comandos perigosos (publicar, enviar, deploy, acesso remoto) e pede o seu clique.
- `config/segredos.json` e a pasta `estado/` têm suas senhas e conversas: não mande pra ninguém.

## Personalizar

- Regras que valem pra todos: `agentes/REGRAS-DO-ESCRITORIO.md`.
- Instruções de cada agente: `agentes/<agente>/CLAUDE.md`. Pode pedir pro próprio Claude Code ajustar ("deixa o CopyWriter mais informal").
- Skills de cada agente: `agentes/<agente>/.claude/skills/`. Se tiver skill nova (de tráfego, por exemplo), coloque a pasta ali e escreva no CLAUDE.md do agente: "OBRIGATÓRIO: sua primeira ação é chamar a Skill <nome>". Só listar a skill não basta.
