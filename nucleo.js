// Regras do app sem tela: datas, exercícios proibidos, validação, comparação e texto para a IA.
(function (raiz) {
  'use strict';
  const N = {};
  const FORMATO = 'treino-app-v1';

  /* ---------- datas e números ---------- */
  N.hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  N.somaDias = (dia, n) => { const p = dia.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); };
  N.diferenca = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  N.br = dia => dia ? dia.slice(8, 10) + '/' + dia.slice(5, 7) : '';
  N.brAno = dia => dia ? N.br(dia) + '/' + dia.slice(0, 4) : '';
  N.numero = v => { if (v == null || String(v).trim() === '') return null; const n = Number(String(v).trim().replace(',', '.')); return isFinite(n) ? n : NaN; };
  N.fmt = v => v == null || v === '' ? '' : String(Math.round(v * 100) / 100).replace('.', ',');
  // "90", "90 s", "1:30", "2 min", "60 a 90 s" -> segundos
  N.segundos = t => {
    const s = String(t || '').toLowerCase(), mm = s.match(/(\d+):(\d{2})/), n = s.match(/\d+([.,]\d+)?/);
    if (mm) return mm[1] * 60 + Number(mm[2]);
    if (!n) return null;
    const v = Number(n[0].replace(',', '.'));
    return Math.round(/min/.test(s) || (v <= 5 && !/s/.test(s)) ? v * 60 : v);
  };
  N.qtdSeries = t => { const m = String(t || '').match(/\d+/); return m ? Math.min(12, Number(m[0])) : 0; };

  /* ---------- exercícios proibidos (mesma regra do servidor) ---------- */
  N.norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  N.palavras = s => N.norm(s).split(' ').filter(p => p && ['de', 'da', 'do', 'com', 'na', 'no', 'em', 'a', 'o', 'e'].indexOf(p) < 0)
    .map(p => p.length < 4 ? p : p.replace(/oes$/, 'ao').replace(/([rz])es$/, '$1').replace(/s$/, ''));
  N.proibidos = (conteudo, saude) => {
    const termos = String((saude || {}).proibidos || '').split(/[\n;,]+/).map(t => t.trim()).filter(t => N.palavras(t).length), r = [];
    ((conteudo || {}).dias || []).forEach(d => (d.exercicios || []).forEach(e => {
      const p = N.palavras(e.nome);
      termos.forEach(t => { if (N.palavras(t).every(x => p.indexOf(x) >= 0)) r.push(d.nome + ': ' + e.nome + ' (proibido: ' + t + ')'); });
    }));
    return r;
  };
  N.saudePreenchida = s => !!s && !!(s.lesoes || s.proibidos || s.medicamentos || s.liberacoes || s.semRestricoes);

  /* ---------- modelo dos protocolos ---------- */
  N.CAMPOS_EX = [['nome', 'Exercício'], ['series', 'Séries'], ['repeticoes', 'Repetições'], ['carga', 'Carga'], ['descanso', 'Descanso'], ['rir', 'RIR'], ['tecnica', 'Técnica'], ['video', 'Vídeo (link)'], ['obs', 'Observações']];
  N.CAMPOS_AL = [['alimento', 'Alimento'], ['quantidade', 'Quantidade'], ['preparo', 'Cru ou cozido'], ['substituicoes', 'Substituições']];
  N.MACROS = [['kcal', 'Calorias'], ['proteina', 'Proteína (g)'], ['carbo', 'Carboidrato (g)'], ['gordura', 'Gordura (g)']];
  N.linkOk = u => /^https?:\/\/\S+$/i.test(String(u || ''));

  const txt = v => v == null ? '' : typeof v === 'object' ? '' : String(v).trim();
  const lista = v => Array.isArray(v) ? v : [];
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  function pega(o, campos) { const r = {}; campos.forEach(c => { const v = txt(obj(o)[c[0]]); if (v) r[c[0]] = v; }); return r; }

  // Lê a resposta da IA, mesmo com texto em volta do JSON.
  N.extrairJson = t => {
    const s = String(t || ''), cerca = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const tentativas = [s, cerca && cerca[1], s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)];
    for (const x of tentativas) { if (!x) continue; try { const o = JSON.parse(x.trim()); if (o && typeof o === 'object') return o; } catch (e) { /* tenta o próximo */ } }
    // Teclado do iPhone troca aspas retas por curvas: última tentativa.
    try { return JSON.parse(tentativas[2].replace(/[\u201c\u201d]/g, '"')); } catch (e) { return null; }
  };

  function validarTreino(t, erros, avisos) {
    const dias = lista(t.dias).map((d, i) => {
      const nome = txt(obj(d).nome) || 'Treino ' + (i + 1);
      const exercicios = lista(obj(d).exercicios).map((e, j) => {
        const x = pega(e, N.CAMPOS_EX), onde = nome + ', exercício ' + (j + 1);
        if (!x.nome) erros.push(onde + ': falta o nome.');
        if (!x.series) avisos.push(onde + (x.nome ? ' (' + x.nome + ')' : '') + ': sem número de séries.');
        if (!x.repeticoes) avisos.push(onde + (x.nome ? ' (' + x.nome + ')' : '') + ': sem repetições.');
        if (x.video && !N.linkOk(x.video)) { avisos.push(onde + ': link de vídeo inválido, foi retirado.'); delete x.video; }
        return x;
      });
      if (!exercicios.length) erros.push(nome + ': não tem exercícios.');
      return Object.assign(pega(d, [['grupo']]), { nome: nome, exercicios: exercicios });
    });
    if (!dias.length) erros.push('O treino não tem nenhum dia.');
    const nomes = dias.map(d => N.norm(d.nome));
    if (new Set(nomes).size < nomes.length) erros.push('Há dois dias de treino com o mesmo nome.');
    return { dias: dias };
  }
  function validarDieta(t, erros, avisos) {
    const refeicoes = lista(t.refeicoes).map((r, i) => {
      const nome = txt(obj(r).nome) || 'Refeição ' + (i + 1);
      const opcoes = lista(obj(r).opcoes).map((o, j) => {
        const nomeOp = txt(obj(o).nome) || 'ABCDEFGHIJ'[j] || String(j + 1), onde = nome + ', opção ' + nomeOp;
        const alimentos = lista(obj(o).alimentos).map(a => pega(a, N.CAMPOS_AL)).filter(a => Object.keys(a).length);
        alimentos.forEach(a => { if (!a.alimento) erros.push(onde + ': há alimento sem nome.'); else if (!a.quantidade) avisos.push(onde + ' (' + a.alimento + '): sem quantidade.'); });
        if (!alimentos.length) erros.push(onde + ': não tem alimentos.');
        return Object.assign(pega(o, N.MACROS.concat([['obs']])), { nome: nomeOp, alimentos: alimentos });
      });
      if (!opcoes.length) erros.push(nome + ': não tem opções.');
      return Object.assign(pega(r, [['horario']]), { nome: nome, opcoes: opcoes });
    });
    if (!refeicoes.length) erros.push('A dieta não tem nenhuma refeição.');
    const nomes = refeicoes.map(r => N.norm(r.nome));
    if (new Set(nomes).size < nomes.length) erros.push('Há duas refeições com o mesmo nome.');
    return Object.assign(pega(t, N.MACROS), { refeicoes: refeicoes });
  }
  // Devolve { erros, avisos, protocolos: [{tipo, nome, semanas, conteudo}] }
  N.validarCiclo = (texto, hoje) => {
    const erros = [], avisos = [], protocolos = [], o = N.extrairJson(texto);
    if (!o) return { erros: ['Não encontrei um JSON válido. Copie a resposta inteira do Claude, até o último }.'], avisos: avisos, protocolos: protocolos };
    if (o.formato !== FORMATO) erros.push('O formato deveria ser "' + FORMATO + '". Peça ao Claude para responder no formato do pedido.');
    const decisoes = lista(o.decisoes).map(d => pega(d, [['decisao'], ['motivo'], ['arquivo']])).filter(d => d.decisao || d.motivo);
    const faltantes = lista(o.dados_faltantes).map(txt).filter(Boolean);
    [['treino', validarTreino], ['dieta', validarDieta]].forEach(par => {
      const t = o[par[0]];
      if (t == null) return;
      if (typeof t !== 'object' || Array.isArray(t)) { erros.push('A parte "' + par[0] + '" está em formato errado.'); return; }
      const c = par[1](t, erros, avisos), sem = N.numero(t.semanas);
      if (t.semanas != null && !(Number.isInteger(sem) && sem >= 1 && sem <= 52)) erros.push('Semanas de ' + par[0] + ': use um número de 1 a 52.');
      const objetivo = txt(t.objetivo);
      if (objetivo) c.objetivo = objetivo;
      c.orientacoes = lista(t.orientacoes).map(txt).filter(Boolean);
      if (decisoes.length) c.decisoes = decisoes;
      if (faltantes.length) c.faltantes = faltantes;
      protocolos.push({ tipo: par[0], nome: txt(t.nome) || (par[0] === 'treino' ? 'Novo treino ' : 'Nova dieta ') + N.brAno(hoje), semanas: sem || null, conteudo: c });
    });
    if (!protocolos.length && !erros.length) erros.push('O JSON não traz treino nem dieta.');
    const semArq = decisoes.filter(d => !d.arquivo).length;
    if (!decisoes.length) avisos.push('A IA não explicou as decisões nem citou arquivos.');
    else if (semArq) avisos.push(semArq + ' decisão(ões) sem arquivo citado.');
    return { erros: erros, avisos: avisos, protocolos: protocolos, decisoes: decisoes, faltantes: faltantes };
  };

  /* ---------- comparação com o ciclo atual ---------- */
  function difCampos(novo, velho, campos) {
    return campos.filter(c => c[0] !== 'nome' && txt(novo[c[0]]) !== txt(velho[c[0]])).map(c => c[1] + ': ' + (txt(velho[c[0]]) || 'vazio') + ' → ' + (txt(novo[c[0]]) || 'vazio'));
  }
  // Cruza duas listas pelo nome; devolve linhas { s: '+' | '-' | '~', t: texto }
  function cruzar(novos, velhos, rotulo, detalhe) {
    const r = [], usados = [];
    lista(novos).forEach(n => {
      const i = lista(velhos).findIndex((x, j) => N.norm(x.nome) === N.norm(n.nome) && usados.indexOf(j) < 0), v = velhos && velhos[i];
      if (v) usados.push(i);
      if (!v) r.push({ s: '+', t: rotulo + n.nome }); else r.push.apply(r, detalhe(n, v));
    });
    lista(velhos).forEach((v, i) => { if (usados.indexOf(i) < 0) r.push({ s: '-', t: rotulo + v.nome }); });
    return r;
  }
  N.textoAlimento = a => [a.quantidade, a.alimento, a.preparo ? '(' + a.preparo + ')' : ''].filter(Boolean).join(' ');
  const textoOpcao = o => lista(o.alimentos).map(a => N.textoAlimento(a) + (a.substituicoes ? ' [trocas: ' + a.substituicoes + ']' : '')).join(' + ');
  N.comparar = (tipo, novo, velho) => {
    if (!velho) return [];
    if (tipo === 'treino') return cruzar(novo.dias, velho.dias, '', (n, v) =>
      (txt(n.grupo) !== txt(v.grupo) ? [{ s: '~', t: n.nome + ' · grupo: ' + (v.grupo || 'vazio') + ' → ' + (n.grupo || 'vazio') }] : [])
        .concat(cruzar(n.exercicios, v.exercicios, n.nome + ' · ', (a, b) => { const d = difCampos(a, b, N.CAMPOS_EX); return d.length ? [{ s: '~', t: n.nome + ' · ' + a.nome + ' — ' + d.join('; ') }] : []; })));
    const tot = difCampos(novo, velho, N.MACROS);
    return (tot.length ? [{ s: '~', t: 'Total do dia — ' + tot.join('; ') }] : []).concat(cruzar(novo.refeicoes, velho.refeicoes, '', (n, v) =>
      cruzar(n.opcoes, v.opcoes, n.nome + ' · opção ', (a, b) => {
        const d = difCampos(a, b, N.MACROS.concat([['obs', 'Observação']]));
        if (textoOpcao(a) !== textoOpcao(b)) d.unshift(textoOpcao(b) + ' → ' + textoOpcao(a));
        return d.length ? [{ s: '~', t: n.nome + ' · opção ' + a.nome + ' — ' + d.join('; ') }] : [];
      })));
  };

  /* ---------- resumo do histórico e pedido para a IA ---------- */
  const serieTxt = s => (s.carga == null ? 'sem carga' : N.fmt(s.carga) + ' kg') + ' × ' + (s.reps == null ? '?' : s.reps) + (s.rir == null ? '' : ' (RIR ' + N.fmt(s.rir) + ')');
  N.serieTxt = serieTxt;
  N.resumoCargas = series => {
    const ex = {};
    series.forEach(s => { const k = N.norm(s.exercicio); ex[k] = ex[k] || { nome: s.exercicio, dias: {} }; (ex[k].dias[s.dia] = ex[k].dias[s.dia] || []).push(s); });
    return Object.keys(ex).map(k => {
      const dias = Object.keys(ex[k].dias).sort(), f = d => N.brAno(d) + ': ' + ex[k].dias[d].sort((a, b) => a.serie - b.serie).map(serieTxt).join(', ');
      return '- ' + ex[k].nome + ' (' + dias.length + ' treino' + (dias.length > 1 ? 's' : '') + '). Primeiro em ' + f(dias[0]) + (dias.length > 1 ? '. Último em ' + f(dias[dias.length - 1]) : '') + '.';
    });
  };
  const semVazios = o => JSON.parse(JSON.stringify(o, (k, v) => v === '' || k === 'decisoes' || k === 'faltantes' ? undefined : v));
  function descreve(p) {
    if (!p) return 'Nenhum protocolo ativo.';
    return 'Nome: ' + p.nome + '\nInício: ' + (N.brAno(p.inicio) || 'não iniciado') + ' | Fim previsto: ' + (N.brAno(p.fim) || 'não definido') + ' | Semanas: ' + (p.semanas || 'não definido') + '\n' + JSON.stringify(semVazios(p.conteudo));
  }
  const EX_TREINO = { nome: 'Nome do ciclo', semanas: 6, objetivo: '', orientacoes: ['texto'], dias: [{ nome: 'Treino 1', grupo: 'Grupos musculares', exercicios: [{ nome: '', series: '4', repeticoes: '8 a 12', carga: '', descanso: '90 s', rir: '2', tecnica: '', video: '', obs: '' }] }] };
  const EX_DIETA = { nome: 'Nome da dieta', semanas: 6, objetivo: '', orientacoes: ['texto'], kcal: '', proteina: '', carbo: '', gordura: '', refeicoes: [{ nome: 'Refeição 1', horario: '', opcoes: [{ nome: 'A', kcal: '', proteina: '', carbo: '', gordura: '', obs: '', alimentos: [{ alimento: '', quantidade: '', preparo: 'cru ou cozido', substituicoes: '' }] }] }] };

  N.montarPedido = (S, op) => {
    const s = S.saude, L = [], quer = op.tipo, t = quer !== 'dieta', d = quer !== 'treino';
    const campo = (r, v) => '- ' + r + ': ' + (v || 'não informado');
    L.push('Você vai montar ' + (t && d ? 'um novo ciclo de treino e uma nova dieta' : t ? 'um novo ciclo de treino' : 'uma nova dieta') + ' para mim. Leia tudo e os arquivos anexados antes de responder.');
    L.push('', '# OBJETIVO', op.objetivo || 'não informado');
    if (op.detalhes) L.push('Observações: ' + op.detalhes);
    L.push('', '# RESTRIÇÕES DE SAÚDE (obrigatórias)');
    if (s.semRestricoes && !s.lesoes && !s.proibidos && !s.medicamentos && !s.liberacoes) L.push('Confirmei que não tenho restrições (em ' + N.brAno(s.atualizado) + ').');
    else L.push(campo('Lesões', s.lesoes), campo('Exercícios PROIBIDOS', String(s.proibidos || '').replace(/\n+/g, '; ')), campo('Medicamentos em uso', s.medicamentos), campo('Liberações médicas', s.liberacoes));
    if (t) L.push('', '# TREINO ATUAL', descreve(S.treino));
    if (d) L.push('', '# DIETA ATUAL', descreve(S.dietaP));
    L.push('', '# HISTÓRICO (até 180 dias)');
    const desde = N.somaDias(S.hoje, -180), ses = S.sessoes.filter(x => x.dia >= desde && x.saida), car = S.cardios.filter(x => x.dia >= desde && x.fim);
    const semanas = l => l.length ? Math.max(1, Math.ceil((N.diferenca(l.map(x => x.dia).sort()[0], S.hoje) + 1) / 7)) : 0, soma = (l, k) => l.reduce((a, x) => a + (x[k] || 0), 0);
    if (t) {
      L.push(ses.length ? 'Treinos: ' + ses.length + ' em ' + semanas(ses) + ' semana(s); duração média ' + Math.round(soma(ses, 'min') / ses.length) + ' min.' : 'Treinos: nenhum registrado.');
      L.push(car.length ? 'Cardio: ' + car.length + ' vez(es), ' + soma(car, 'min') + ' min no total.' : 'Cardio: nenhum registrado.');
      const c = N.resumoCargas(S.series);
      L.push('Cargas por exercício:' + (c.length ? '' : ' nenhuma registrada.')); L.push.apply(L, c);
    }
    if (d) {
      const n = x => S.dieta.filter(y => y.situacao === x).length;
      L.push(S.dieta.length ? 'Refeições registradas: ' + n('feita') + ' feitas, ' + n('trocada') + ' trocadas, ' + n('pulada') + ' puladas, em ' + new Set(S.dieta.map(x => x.dia)).size + ' dia(s).' : 'Refeições: nenhuma registrada.');
      S.dieta.filter(x => x.situacao === 'trocada' && x.obs).slice(-15).forEach(x => L.push('- ' + N.brAno(x.dia) + ', ' + x.refeicao + ': troquei por ' + x.obs));
      const ag = S.agua.filter(x => x.agua > 0);
      if (ag.length) L.push('Água: média de ' + N.fmt(soma(ag, 'agua') / ag.length / 1000) + ' L por dia registrado.');
    }
    L.push('', '# EVOLUÇÃO CORPORAL');
    const M = N.MEDIDAS, med = S.medidas.length > 24 ? S.medidas.slice(0, 1).concat(S.medidas.slice(-23)) : S.medidas;
    L.push(med.length ? med.map(m => '- ' + N.brAno(m.dia) + ': ' + M.filter(c => m[c[0]] != null).map(c => c[1] + ' ' + N.fmt(m[c[0]]) + ' ' + c[2]).join(', ') + (m.obs ? ' (' + m.obs + ')' : '')).join('\n') : 'Nenhuma medida registrada.');
    L.push('', '# ARQUIVOS QUE ANEXEI');
    L.push(op.arquivos.length ? op.arquivos.map(a => '- ' + a.nome + ' (' + a.cat + ')').join('\n') : 'Nenhum.');
    L.push('', '# REGRAS',
      '1. Respeite todas as restrições de saúde. Não use nenhum exercício proibido, nem variação dele.',
      '2. Não prescreva, sugira nem ajuste medicamentos, hormônios ou doses.',
      '3. Em cada decisão, cite no campo "arquivo" o nome exato do arquivo que a embasou. Se nenhum embasou, escreva "sem arquivo" e explique em "motivo". Não invente fontes.',
      '4. Se um arquivo da lista não estiver anexado ou não abrir, diga isso em "dados_faltantes".',
      '5. Liste em "dados_faltantes" tudo que falta para decidir melhor. Não invente dados meus.',
      '6. Se algum sinal exigir avaliação médica, diga isso em "dados_faltantes" em vez de decidir por conta própria.',
      '7. Responda SOMENTE com um bloco de código contendo JSON válido no formato abaixo, sem texto antes ou depois. Todos os valores são textos, menos "semanas", que é número. Deixe "" no que não souber.',
      t && d ? '8. Preencha "treino" e "dieta".' : '8. Preencha só "' + (t ? 'treino' : 'dieta') + '"; o outro deve ser null.',
      '', '# FORMATO DA RESPOSTA',
      JSON.stringify({ formato: FORMATO, treino: t ? EX_TREINO : null, dieta: d ? EX_DIETA : null, decisoes: [{ decisao: '', motivo: '', arquivo: '' }], dados_faltantes: ['texto'] }, null, 1));
    return L.join('\n');
  };
  N.MEDIDAS = [['peso', 'Peso', 'kg'], ['cintura', 'Cintura', 'cm'], ['abdomen', 'Abdômen', 'cm'], ['peito', 'Peito', 'cm'], ['braco', 'Braço', 'cm'], ['coxa', 'Coxa', 'cm'], ['quadril', 'Quadril', 'cm'], ['panturrilha', 'Panturrilha', 'cm']];

  if (typeof module !== 'undefined' && module.exports) module.exports = N; else raiz.N = N;
})(this);
