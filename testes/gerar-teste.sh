#!/bin/bash
# Monta a versão de teste (pasta teste/) a partir dos arquivos atuais. Uso: testes/gerar-teste.sh PASTA_DESTINO
set -e
cd "$(dirname "$0")/.."
D="$1/teste"; mkdir -p "$D"
cp index.html app.js nucleo.js config.js sw.js treino.webmanifest treino-*.png "$D/"
{ echo "// Gerado por testes/gerar-teste.sh: demonstração com dados inventados, só no aparelho."; echo "(function () {"; cat testes/planilha-falsa.js servidor/Codigo.gs testes/demo.js; echo "})();"; } > "$D/demo.js"
sed -i 's/<title>Treino e Dieta/<title>TESTE Treino/; s/app-title" content="Treino"/app-title" content="Treino TESTE"/; s/<header>/<div id="faixa" style="background:#a16207;color:#fff;text-align:center;font-size:14px;padding:6px">VERSÃO DE TESTE<\/div>\n  <header>/; s/<script src="app.js">/<script src="demo.js"><\/script>\n<script src="app.js">/' "$D/index.html"
sed -i "s#'./app.js',#'./app.js', './demo.js',#" "$D/sw.js"
sed -i 's/"name": "Treino e Dieta"/"name": "Treino TESTE"/; s/"short_name": "Treino"/"short_name": "Treino TESTE"/' "$D/treino.webmanifest"
