// Chave demo-2026: o servidor roda dentro do navegador, com dados inventados. Outra chave: planilha verdadeira.
const CHAVE_DEMO = 'demo-2026', LUGAR = 'treino3teste_planilha_falsa', real = window.api;
const G = criarGoogleFalso({ ler: () => localStorage.getItem(LUGAR), gravar: t => localStorage.setItem(LUGAR, t) });
const { SpreadsheetApp, PropertiesService, LockService, ContentService, HtmlService, DriveApp, Utilities } = G;
if (!G.D.abas.Treinos) planilhaInventada(G);
PropertiesService.getScriptProperties().setProperty('CHAVE', embaralha_(CHAVE_DEMO));
const faixa = demo => { document.getElementById('faixa').textContent = 'VERSÃO DE TESTE · ' + (demo ? 'dados inventados' : 'SUA PLANILHA DE VERDADE'); };
const ehDemo = c => limpaChave_(c) === limpaChave_(CHAVE_DEMO);
const salva = localStorage.getItem('treino3teste_chave');
if (salva) faixa(ehDemo(salva));
window.api = async function (acao, dados, limite) {
  const demo = ehDemo(dados.chave); faixa(demo);
  if (!demo) return real(acao, dados, limite);
  const j = JSON.parse(doPost({ postData: { contents: JSON.stringify(Object.assign({ acao: acao }, dados)) } }).texto);
  if (!j.ok) throw new Error(j.erro);
  return j.dados;
};
