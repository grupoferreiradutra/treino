# App pessoal de treino e dieta

O dono é o único usuário, usa no iPhone durante o treino e não é programador.
Falar em português simples e dizer onde clicar.

## Estrutura
- `index.html` (telas), `config.js` (endereço e chamada do servidor), `sw.js` (abre sem internet): GitHub Pages, código PÚBLICO. O que entra na `main` vai ao ar.
- Dados: planilha Google privada. Servidor: Apps Script ligado à planilha (o código não está aqui).
- Acesso: chave longa colada uma vez e salva no aparelho (`treino_chave`), enviada no campo `senha`. O servidor valida em toda leitura e gravação.
- Testes: `node testes/app.test.js` (servidor falso, dados inventados).
- Versão de teste: `testes/gerar-teste.sh PASTA` monta `teste/` (dados inventados, `testes/demo/config.js`), publicada em `/treino/teste/`. Memória e cópias separadas do app real por prefixo.

## Regras
- NUNCA colocar no GitHub: chaves, dados de saúde, histórico, protocolos pagos, endereço da planilha. Vale também para testes, commits e este arquivo.
- Custo zero. Avisar antes de usar algo com cobrança.
- Aproveitar a estrutura atual, solução mais simples, nada para vários usuários, sem login ou cadastro.
- Não apagar dados sem autorização.
- Trabalhar em versão separada (branch). Publicar (`main`) só com OK do dono.
- Botões grandes, letra legível, zoom liberado, modo escuro.
- Transcrever protocolos sem completar nem corrigir nada; mostrar para conferência.
- Restrições de saúde entram em todo pedido à IA. Exercício proibido bloqueia a ativação do ciclo. Campo vazio: pedir para preencher ou confirmar que não há.
- IA sem API paga; ciclo importado entra como rascunho, só ativa com OK e permite voltar ao anterior.
- Uma etapa por vez: testar, mostrar o resultado real (inclusive falhas), resumir em até 5 linhas, dar roteiro curto de teste no iPhone e PARAR até aprovação.

## Andamento
- [x] 0. Diagnóstico (aprovado)
- [ ] 1. Base: feitos backup e correções do app (branch `claude/etapa-1-base`; no ar só a versão de teste com dados inventados). Falta: ver o código do Apps Script, gerar/trocar a chave pela planilha, rever o bloqueio de 15 min, testar no iPhone, publicar.
- [ ] 2. Protocolos (treino e dieta: rascunho, ativo, encerrado; só um ativo)
- [ ] 3. Registro diário (cargas, refeições, medidas; sem internet, com código único por registro)
- [ ] 4. Biblioteca (pasta privada no Drive)
- [ ] 5. Novo ciclo com IA (gerar texto, importar JSON, comparar, ativar)
