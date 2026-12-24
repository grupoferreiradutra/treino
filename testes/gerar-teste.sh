#!/bin/bash
# Monta a versão de teste (pasta teste/) a partir dos arquivos atuais. Uso: testes/gerar-teste.sh PASTA_DESTINO
set -e
cd "$(dirname "$0")/.."
D="$1/teste"; mkdir -p "$D"
cp index.html sw.js treino.webmanifest treino-*.png "$D/"
cp testes/demo/config.js "$D/config.js"
sed -i 's/<title>Treino e Dieta/<title>TESTE Treino/; s/app-title" content="Treino"/app-title" content="Treino TESTE"/; s/<header>/<div style="background:#a16207;color:#fff;text-align:center;font-size:14px;padding:6px">VERSÃO DE TESTE · dados inventados<\/div>\n  <header>/' "$D/index.html"
sed -i 's/"name": "Treino e Dieta"/"name": "Treino TESTE"/; s/"short_name": "Treino"/"short_name": "Treino TESTE"/' "$D/treino.webmanifest"
