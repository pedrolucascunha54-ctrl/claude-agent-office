#!/bin/bash
# Mac: dois cliques aqui abre o escritório. Deixe esta janela aberta enquanto usa (fechar a janela fecha o escritório).
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Falta o Node.js. Baixe a versão LTS em https://nodejs.org e abra de novo."
  read -r -p "Enter pra fechar"; exit 1
fi
(sleep 2; open "http://127.0.0.1:4747") &
node servidor/index.js
