// Endereço da API (o App da Web publicado no Apps Script da planilha "Treino e Dieta").
// Se um dia você criar uma implantação nova no Apps Script, troque só esta linha.
window.TREINO_API = 'https://script.google.com/macros/s/AKfycbwqJhztvL_SVizgUBqUAYck0sEb1NggaEdg73_inwybipPt6m4PnkUKcox2k6JB01Wo/exec';

// Chamada à API: POST com JSON em texto (sem login do Google; funciona com várias contas no celular).
window.api = async function (acao, dados) {
  let r;
  const corte = new AbortController();
  const relogio = setTimeout(() => corte.abort(), 25000);
  try {
    r = await fetch(window.TREINO_API, {
      method: 'POST',
      body: JSON.stringify(Object.assign({ acao: acao }, dados || {})),
      signal: corte.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('A internet demorou demais. Confira se salvou antes de repetir.');
    throw new Error('Sem conexão. Confira se salvou antes de repetir.');
  } finally { clearTimeout(relogio); }
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('O servidor não respondeu direito. Tente de novo.'); }
  if (!j.ok) throw new Error(j.erro || 'Erro desconhecido.');
  return j.dados;
};
