# App pessoal de treino e dieta

O dono é o único usuário, usa no iPhone durante o treino e não é programador.
Falar em português simples e dizer onde clicar.

## Estrutura
- GitHub Pages, código PÚBLICO. O que entra na `main` vai ao ar.
- `index.html` (estilo e esqueleto), `app.js` (telas e sincronização), `nucleo.js` (regras sem tela: validar e comparar ciclo, proibidos, texto para a IA), `config.js` (endereço e chamada do servidor), `sw.js` (abre sem internet; subir a VERSAO e a lista ao criar arquivo).
- `servidor/Codigo.gs`: cópia do servidor. O que vale é o colado no Apps Script da planilha; ao mudar, o dono precisa colar de novo e publicar "Nova versão".
- Dados: planilha Google privada. As abas Treinos, Dieta e Orientações são as originais e não são alteradas; o app usa Protocolos, Séries, Saúde e as abas de registro. Biblioteca: pasta "App Treino - Biblioteca" no Drive.
- Acesso: chave longa, criada no menu App Treino da planilha, colada uma vez no aparelho. O servidor guarda só o resumo SHA-256 e confere em toda leitura e gravação.
- Registros: gravados primeiro no aparelho (`fila`), depois enviados. Cada um tem `id` fixo e hora (`at`): reenviar não duplica, o mais novo vence. A fila nunca é apagada sem confirmação do servidor.
- A regra de exercício proibido existe em `nucleo.js` e no servidor: mudar nos dois.
- Testes: `node testes/servidor.test.js` e `node testes/app.test.js` (Codigo.gs de verdade sobre planilha falsa).
- Versão de teste: `testes/gerar-teste.sh PASTA` monta `teste/`, publicada em `/treino/teste/`. Chave `demo-2026` = dados inventados no aparelho; a chave verdadeira = planilha verdadeira.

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
- Etapas 1 a 5 programadas de uma vez, a pedido do dono ("Continue e finalize o meu app"). Testadas só em simulação.
- [ ] Dono: instalar `servidor/Codigo.gs`, gerar a chave e testar em `/treino/teste/`.
- [ ] Publicar na `main` (raiz) só com OK do dono. O app antigo não conversa com o servidor novo.
- [ ] Protocolo pago: o dono vai enviar o arquivo; transcrever em JSON `treino-app-v1` e importar como rascunho (nunca no GitHub).
