// VERSÃO DE TESTE: servidor de mentira, com dados inventados que ficam só neste aparelho.
// Não fala com nenhuma planilha. Chave para testar: demo-2026
(function () {
  const K = 'teste_demo';
  const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const hora = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const min = t => Math.max(1, Math.round((Date.now() - t) / 60000));
  const novo = () => ({ inicio: '', sessoes: [], cardios: [], medidas: [], agua: [], dietaFeita: [], sessaoAberta: null, cardioAberto: null });
  const ex = (nome, obs) => ({ nome: nome, obs: obs || '', video: '' });
  const treinos = [
    { nome: 'Treino 1', grupo: 'Exemplo de teste', exercicios: [ex('Exercício de teste 1'), ex('Exercício de teste 2', 'Observação de teste'), ex('Exercício de teste 3')] },
    { nome: 'Treino 2', grupo: 'Exemplo de teste', exercicios: [ex('Exercício de teste 4'), ex('Exercício de teste 5')] },
  ];
  const plano = ['Refeição 1', 'Refeição 2'].map(r => ({ refeicao: r, opcoes: [{ opcao: 'A', texto: 'Opção de teste A' }, { opcao: 'B', texto: 'Opção de teste B' }] }));

  window.api = async function (acao, p) {
    await new Promise(r => setTimeout(r, 900)); // imita a demora da internet
    if (!navigator.onLine) throw new Error('Sem conexão. Confira se salvou antes de repetir.');
    if (p.senha !== 'demo-2026') throw new Error('Senha incorreta.');
    const d = JSON.parse(localStorage.getItem(K) || 'null') || novo(), dia = hoje();
    if (acao === 'chegar') { d.inicio = d.inicio || dia; d.sessaoAberta = { treino: p.treino, entrada: Date.now() }; }
    if (acao === 'sair' && d.sessaoAberta) { const s = d.sessaoAberta; d.sessoes.push({ dia: dia, treino: s.treino, entrada: s.entrada, saida: Date.now(), min: min(s.entrada) }); d.sessaoAberta = null; }
    if (acao === 'cancelarSessao') d.sessaoAberta = null;
    if (acao === 'cardioIniciar') d.cardioAberto = { tipo: p.tipo, inicio: Date.now() };
    if (acao === 'cardioFinalizar' && d.cardioAberto) { d.cardios.push({ dia: dia, tipo: d.cardioAberto.tipo, min: min(d.cardioAberto.inicio) }); d.cardioAberto = null; }
    if (acao === 'cancelarCardio') d.cardioAberto = null;
    if (acao === 'novoProtocolo') d.inicio = dia;
    if (acao === 'agua') {
      let a = d.agua.find(x => x.dia === dia); if (!a) d.agua.push(a = { dia: dia, agua: 0, cha: 0 });
      a[p.tipo] = Math.max(0, a[p.tipo] + p.ml);
    }
    if (acao === 'refeicao') {
      const v = d.dietaFeita.find(x => x.dia === dia && x.refeicao === p.refeicao);
      d.dietaFeita = d.dietaFeita.filter(x => x !== v);
      if (!v || v.opcao !== p.opcao) d.dietaFeita.push({ dia: dia, refeicao: p.refeicao, opcao: p.opcao, hora: hora() });
    }
    if (acao === 'medidas') {
      let m = d.medidas.find(x => x.dia === dia); if (!m) d.medidas.push(m = { dia: dia });
      for (const k in p.medidas) { const n = Number(String(p.medidas[k]).replace(',', '.')); if (!isNaN(n)) m[k] = n; }
    }
    localStorage.setItem(K, JSON.stringify(d));
    const ult = d.sessoes[d.sessoes.length - 1];
    return Object.assign({}, d, {
      agora: Date.now(), hoje: dia, treinos: treinos, plano: plano, orientacoes: ['Orientação de teste.'],
      proximo: ult && ult.treino === 'Treino 1' ? 'Treino 2' : 'Treino 1',
      semana: d.inicio ? Math.floor((new Date(dia) - new Date(d.inicio)) / 604800000) + 1 : null,
      config: { semanas: 4, metaAgua: 3000, metaCha: 500, descanso: 60, inicioProtocolo: d.inicio },
    });
  };
})();
