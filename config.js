// Endereço do servidor (App da Web publicado no Apps Script da planilha).
// Se um dia você criar uma implantação nova no Apps Script, troque só esta linha.
window.TREINO_API = 'https://script.google.com/macros/s/AKfycbwqJhztvL_SVizgUBqUAYck0sEb1NggaEdg73_inwybipPt6m4PnkUKcox2k6JB01Wo/exec';

// Chamada ao servidor. erro.rede = true quando não dá para saber se chegou (o app tenta de novo).
window.api = async function (acao, dados, limiteMs) {
  const falha = m => Object.assign(new Error(m), { rede: true });
  const corte = new AbortController(), relogio = setTimeout(() => corte.abort(), limiteMs || 30000);
  let j;
  try {
    const r = await fetch(window.TREINO_API, { method: 'POST', body: JSON.stringify(Object.assign({ acao: acao }, dados)), signal: corte.signal });
    j = await r.json();
  } catch (e) {
    throw falha(e.name === 'AbortError' ? 'A internet demorou demais.' : e.name === 'SyntaxError' ? 'O servidor não respondeu direito.' : 'Sem conexão com a internet.');
  } finally { clearTimeout(relogio); }
  if (!j.ok && /senha|tentativas/i.test(j.erro)) throw new Error('O servidor novo ainda não está instalado na planilha.');
  if (!j.ok) throw new Error(j.erro || 'Erro desconhecido.');
  return j.dados;
};
