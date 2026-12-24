(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  // Outros sites no mesmo endereço e a versão de teste dividem a memória do navegador: cada um com seu prefixo.
  const TESTE = location.pathname.includes('/teste/'), PRE = TESTE ? 'treino3teste_' : 'treino3_';
  const ls = {
    get(k) { try { return localStorage.getItem(PRE + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(PRE + k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(PRE + k); } catch (e) { /* sem memória */ } },
    json(k, padrao) { try { return JSON.parse(ls.get(k)) || padrao; } catch (e) { return padrao; } },
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

  let base = ls.json('base', null);   // última cópia da planilha
  let fila = ls.json('fila', {});     // registros que ainda não chegaram à planilha
  let S = null;                       // base + fila: o que aparece na tela
  let aba = 'hoje', sub = null;       // sub: tela dentro de "Mais"
  let diaSel = null, exSel = null, serieSel = null;
  let form = {};                      // o que está sendo digitado
  let E = ls.json('edicao', null);    // protocolo em edição
  let biblio = null, busca = '', imp = null, ativando = null;
  let enviando = false, erroRede = '';

  /* ---------- utilidades ---------- */
  function toast(msg, erro) {
    const t = $('toast');
    t.textContent = msg; t.className = erro ? 'erro' : ''; t.style.display = 'block';
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.style.display = 'none'; }, erro ? 6000 : 2200);
  }
  function hms(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0');
  }
  const hhmm = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const semanaDe = dia => DIAS[new Date(dia + 'T12:00:00Z').getUTCDay()];
  const diaBr = dia => semanaDe(dia) + ' ' + N.br(dia);
  const segunda = dia => N.somaDias(dia, -((new Date(dia + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const fmtMin = m => m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : (m || 0) + ' min';
  const litros = ml => N.fmt((ml || 0) / 1000);
  const lerChave = () => ls.get('chave') || '';

  /* ---------- dados ---------- */
  function derivar() {
    if (!base) { S = null; return; }
    const R = {};
    Object.keys(base.registros).forEach(t => {
      const m = new Map(base.registros[t].map(r => [r.id, r]));
      Object.values(fila).forEach(r => { if (r.t === t) { if (r.x) m.delete(r.id); else m.set(r.id, r); } });
      R[t] = [...m.values()].sort((a, b) => a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : (a.entrada || a.inicio || a.serie || 0) - (b.entrada || b.inicio || b.serie || 0));
    });
    const ativo = tipo => base.protocolos.find(p => p.tipo === tipo && p.situacao === 'ativo') || null;
    S = Object.assign({ hoje: N.hoje(), config: base.config, saude: base.saude, protocolos: base.protocolos, treino: ativo('treino'), dietaP: ativo('dieta') }, R);
    S.sessaoAberta = S.sessoes.filter(s => !s.saida).pop() || null;
    S.cardioAberto = S.cardios.filter(c => !c.fim).pop() || null;
    S.dias = S.treino ? S.treino.conteudo.dias || [] : [];
    const ult = S.sessoes.filter(s => S.dias.some(d => d.nome === s.treino)).pop();
    S.proximo = S.dias.length ? S.dias[ult ? (S.dias.findIndex(d => d.nome === ult.treino) + 1) % S.dias.length : 0].nome : '';
    S.semana = S.treino && S.treino.inicio ? Math.floor(N.diferenca(S.treino.inicio, S.hoje) / 7) + 1 : null;
  }

  // Grava no aparelho na hora; a planilha recebe depois, na ordem que a internet deixar.
  function registrar(t, rec, apagar) {
    const r = Object.assign({}, rec, { t: t, at: Math.max(Date.now(), (rec.at || 0) + 1) });
    if (apagar) r.x = 1;
    const nova = Object.assign({}, fila, { [r.id]: r });
    if (!ls.set('fila', JSON.stringify(nova))) { toast('O aparelho está sem espaço: NÃO foi salvo.', true); return false; }
    fila = nova; derivar(); desenhar();
    clearTimeout(registrar._t); registrar._t = setTimeout(sincronizar, 700);
    return true;
  }

  // Um pedido ao servidor por vez.
  let corrente = Promise.resolve();
  const emOrdem = fn => { const p = corrente.then(fn); corrente = p.catch(() => {}); return p; };
  const falar = (acao, dados, limite) => window.api(acao, Object.assign({ chave: lerChave() }, dados), limite);

  function guardarBase() { if (!ls.set('base', JSON.stringify(base))) toast('Pouco espaço no aparelho: sem internet, o app pode abrir sem os dados.', true); }
  function receber(estado) { base = estado; guardarBase(); derivar(); redesenharSePuder(); }
  function tratarErro(e) {
    if (/chave inv/i.test(e.message)) {
      // Chave trocada: some a cópia dos dados. O que ainda não foi enviado fica guardado até a chave nova.
      ls.del('chave'); ls.del('base'); base = null; S = null; biblio = null;
      pedirChave('Chave recusada. Cole a chave atual.');
      return;
    }
    if (e.rede) erroRede = e.message; else toast(e.message, true);
  }
  function sincronizar() {
    if (enviando || !lerChave()) return corrente;
    enviando = true; mostrarChip();
    return emOrdem(async () => {
      try {
        while (Object.keys(fila).length) {
          const lote = Object.values(fila).slice(0, 60), r = await falar('gravar', { registros: lote });
          const recusados = new Set(r.recusados || []);
          if (recusados.size) { ls.set('recusados', JSON.stringify(ls.json('recusados', []).concat(lote.filter(x => recusados.has(x.id))))); toast('A planilha recusou ' + recusados.size + ' registro(s). Veja em Mais > Ajustes.', true); }
          if (r.estado) base = r.estado;
          lote.forEach(x => {
            if (base && !recusados.has(x.id)) { const l = base.registros[x.t].filter(y => y.id !== x.id); if (!x.x) l.push(x); base.registros[x.t] = l; }
            if (fila[x.id] && fila[x.id].at === x.at) delete fila[x.id]; // se mudou enquanto enviava, vai de novo
          });
          if (base) guardarBase();
          ls.set('fila', JSON.stringify(fila));
          if (r.estado) { derivar(); redesenharSePuder(); }
        }
        erroRede = '';
      } catch (e) { tratarErro(e); clearTimeout(sincronizar._t); sincronizar._t = setTimeout(sincronizar, 30000); }
      finally { enviando = false; mostrarChip(); if (sub === 'ajustes') redesenharSePuder(); }
    });
  }
  async function atualizar() {
    await sincronizar();
    if (Object.keys(fila).length || !lerChave()) return;
    return emOrdem(async () => { try { const e = await falar('estado'); erroRede = ''; receber(e); } catch (e) { tratarErro(e); } mostrarChip(); });
  }
  // Ações que precisam de internet (protocolos, saúde, biblioteca).
  async function pedir(acao, dados, botao, limite) {
    const rotulo = botao && botao.innerHTML;
    if (botao) { if (botao.disabled) return null; botao.disabled = true; botao.innerHTML = 'Aguarde…'; }
    try { return await emOrdem(() => falar(acao, dados, limite)); }
    catch (e) { if (e.rede) toast(e.message + ' Isto precisa de internet; tente de novo.', true); else tratarErro(e); return null; }
    finally { if (botao) { botao.disabled = false; botao.innerHTML = rotulo; } }
  }
  async function pedirEstado(acao, dados, botao) { const r = await pedir(acao, dados, botao); if (r) receber(r); return r; }

  /* ---------- chave ---------- */
  function pedirChave(msg) {
    aba = 'hoje'; sub = null; marcarAba();
    $('titulo').textContent = 'Hoje'; $('descanso').style.display = 'none';
    const n = Object.keys(fila).length;
    $('conteudo').innerHTML = '<div class="card"><h2>🔑 Configurar este aparelho</h2>' + (msg ? '<div class="aviso">' + esc(msg) + '</div>' : '') +
      (n ? '<div class="aviso">' + n + ' registro(s) guardado(s) neste aparelho serão enviados depois.</div>' : '') +
      '<div class="sub">Cole a chave de acesso. É só uma vez: ela fica salva neste aparelho.</div><label for="chave">Chave de acesso</label>' +
      '<input id="chave" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"><div class="esp"></div>' +
      '<button id="btChave" class="btn-grande btn-verde">Salvar chave</button></div>';
    const salvar = async () => {
      const c = $('chave').value.trim();
      if (!c) return toast('Cole a chave primeiro.', true);
      const b = $('btChave'); b.disabled = true; b.textContent = 'Conferindo…';
      try { ls.set('chave', c); const e = await emOrdem(() => falar('estado')); receber(e); desenhar(); sincronizar(); }
      catch (e) { ls.del('chave'); if (/chave inv/i.test(e.message)) pedirChave('Chave recusada. Confira e cole de novo.'); else { toast(e.message, true); b.disabled = false; b.textContent = 'Salvar chave'; } }
    };
    $('btChave').onclick = salvar;
    $('chave').onkeydown = e => { if (e.key === 'Enter') salvar(); };
    mostrarChip();
  }

  /* ---------- navegação e desenho ---------- */
  function marcarAba() { document.querySelectorAll('nav button').forEach(b => b.classList.toggle('ativo', b.dataset.aba === aba)); }
  function irPara(a, s) { if (!S) return; aba = a; sub = s || null; ativando = null; marcarAba(); desenhar(); window.scrollTo(0, 0); }
  document.querySelectorAll('nav button').forEach(b => { b.onclick = () => irPara(b.dataset.aba); });

  function mostrarChip() {
    const c = $('semanaChip'), n = Object.keys(fila).length;
    if (n) { c.textContent = enviando ? 'Salvando…' : '📵 ' + n + ' para enviar'; c.className = enviando ? 'chip' : 'chip laranja'; return; }
    if (!S) { c.textContent = ''; c.className = 'chip'; return; }
    const tot = S.treino && S.treino.semanas;
    c.textContent = !S.treino ? 'Sem treino ativo' : S.semana == null ? 'Não iniciado' : S.semana < 1 ? 'Começa ' + N.br(S.treino.inicio) : tot && S.semana > tot ? 'Ciclo concluído' : 'Semana ' + S.semana + (tot ? ' de ' + tot : '');
    c.className = 'chip' + (S.semana >= 1 && (!tot || S.semana <= tot) ? ' verde' : '');
  }
  const TITULOS = { hoje: 'Hoje', treino: 'Treino', dieta: 'Dieta', evolucao: 'Evolução', mais: 'Mais' };
  function desenhar() {
    if (!S) return;
    if (S.hoje !== N.hoje()) derivar();
    mostrarChip();
    $('titulo').textContent = TITULOS[aba];
    const f = aba === 'mais' ? SUBS[sub ? sub.split(':')[0] : 'menu'] : { hoje: telaHoje, treino: telaTreino, dieta: telaDieta, evolucao: telaEvolucao }[aba];
    $('conteudo').innerHTML = f(sub && sub.split(':').slice(1).join(':'));
    document.querySelectorAll('[data-form]').forEach(i => { if (form[i.dataset.form] != null && i.type !== 'checkbox') i.value = form[i.dataset.form]; });
    $('descanso').style.display = aba === 'treino' ? 'flex' : 'none';
    tic();
  }
  // Chegou dado novo do servidor: não mexe na tela se a pessoa está digitando.
  function redesenharSePuder() {
    const a = document.activeElement;
    if ($('arqNovo') || $('dtInicio')) { mostrarChip(); return; } // não perder o arquivo ou a data escolhida
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.id !== 'chave') { sujo = true; mostrarChip(); return; }
    desenhar();
  }
  let sujo = false;
  $('conteudo').addEventListener('focusout', () => setTimeout(() => { if (sujo && S) { sujo = false; redesenharSePuder(); } }, 600));

  // Botões: data-a="ação" data-p="parâmetro". Um ouvinte só para a tela inteira.
  const A = {};
  $('conteudo').addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (b && !b.disabled && A[b.dataset.a]) A[b.dataset.a](b.dataset.p, b);
  });
  $('conteudo').addEventListener('input', e => {
    const d = e.target.dataset;
    if (d.form) form[d.form] = e.target.value;
    if (d.path) { porCaminho(alvo(d.path), d.path, e.target.value); salvarEdicao(); }
    if (d.busca != null) { busca = e.target.value; $('listaArq').innerHTML = listaArquivos(); }
  });
  $('conteudo').addEventListener('change', e => { const d = e.target.dataset; if (d.muda) A[d.muda](e.target.value, e.target); });
  $('conteudo').addEventListener('toggle', e => { const c = e.target.dataset && e.target.dataset.abre; if (c) abertos[e.target.open ? 'add' : 'delete'](c); }, true);
  const abertos = new Set();
  const bt = (a, rot, cls, p) => '<button data-a="' + a + '"' + (p != null ? ' data-p="' + esc(p) + '"' : '') + ' class="' + (cls || '') + '">' + rot + '</button>';
  A.ir = p => { const x = p.split('/'); irPara(x[0], x[1]); };

  /* ---------- Hoje ---------- */
  function avisos() {
    let r = '';
    const t = S.treino, tot = t && t.semanas;
    if (!t) r += '<div class="aviso">Nenhum treino ativo. ' + bt('ir', 'Ver protocolos', 'min', 'mais/protocolos') + '</div>';
    else if (tot && S.semana > tot) r += '<div class="aviso">✅ As ' + tot + ' semanas deste ciclo terminaram.<div class="esp"></div>' + bt('ir', 'Montar novo ciclo', 'btn-verde', 'mais/ia') + '</div>';
    else if (tot && S.semana === tot) r += '<div class="aviso">📌 Última semana do ciclo. Hora de preparar o próximo.</div>';
    if (!N.saudePreenchida(S.saude)) r += '<div class="aviso">🩺 Preencha suas restrições de saúde, ou confirme que não há.<div class="esp"></div>' + bt('ir', 'Preencher', '', 'mais/saude') + '</div>';
    return r;
  }
  function cardAcademia() {
    const a = S.sessaoAberta;
    if (a) return '<div class="card"><h2>🏋️ Academia</h2><h3>' + esc(a.treino) + '</h3><div class="relogio" data-desde="' + a.entrada + '">0:00</div>' +
      '<div class="sub" style="text-align:center;margin-bottom:12px">Cheguei às ' + hhmm(a.entrada) + (a.dia !== S.hoje ? ' de ' + diaBr(a.dia) : '') + '</div>' +
      '<div class="linha2">' + bt('verTreino', '📋 Exercícios') + bt('sair', '⏹ Fui embora', 'btn-vermelho') + '</div><div style="text-align:center">' + bt('cancelarSessao', 'Marquei sem querer (cancelar)', 'link') + '</div></div>';
    if (!S.dias.length) return '';
    return '<div class="card"><h2>🏋️ Academia</h2><label>Treino de hoje</label><select id="selTreino">' + S.dias.map(d => '<option value="' + esc(d.nome) + '"' + (d.nome === S.proximo ? ' selected' : '') + '>' + esc(d.nome) + (d.grupo ? ' · ' + esc(d.grupo) : '') + (d.nome === S.proximo ? ' (próximo)' : '') + '</option>').join('') +
      '</select><div class="esp"></div>' + bt('chegar', '▶ Cheguei na academia', 'btn-grande btn-verde') + '</div>';
  }
  function cardCardio() {
    const c = S.cardioAberto;
    if (c) return '<div class="card"><h2>🏃 Cardio</h2><h3>' + esc(c.tipo) + '</h3><div class="relogio" data-desde="' + c.inicio + '">0:00</div>' + bt('cardioFim', '⏹ Finalizar cardio', 'btn-grande btn-vermelho') +
      '<div style="text-align:center">' + bt('cancelarCardio', 'Cancelar', 'link') + '</div></div>';
    const ult = ls.get('cardio_tipo') || 'Esteira';
    return '<div class="card"><h2>🏃 Cardio</h2><div class="linha2"><select id="selCardio">' + ['Esteira', 'Bicicleta', 'Elíptico', 'Escada', 'Caminhada na rua', 'Outro'].map(t => '<option' + (t === ult ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' + bt('cardioIni', '▶ Iniciar', 'btn-azul') + '</div></div>';
  }
  const aguaHoje = () => S.agua.find(a => a.dia === S.hoje) || { id: 'a|' + S.hoje, dia: S.hoje, agua: 0, cha: 0 };
  function cardAgua() {
    const h = aguaHoje(), linha = (k, nome, meta, ml) => '<div style="display:flex;justify-content:space-between;margin-top:12px"><b>' + nome + '</b><span class="sub">' + litros(h[k]) + ' / ' + litros(meta) + ' L</span></div><div class="barra' + (k === 'cha' ? ' cha' : '') + '"><i style="width:' + Math.min(100, (h[k] || 0) / meta * 100) + '%"></i></div><div class="linha2">' +
      ml.map(m => bt('agua', (m > 0 ? '+' : '−') + Math.abs(m) + (m > 0 ? ' ml' : ''), m === 500 ? 'btn-azul' : '', k + ':' + m)).join('') + '</div>';
    return '<div class="card"><h2>💧 Água e chá</h2>' + linha('agua', 'Água', S.config.metaAgua, [-250, 250, 500]) + linha('cha', 'Chá', S.config.metaCha, [-250, 250]) + '</div>';
  }
  const refeicoes = () => S.dietaP ? S.dietaP.conteudo.refeicoes || [] : [];
  function telaHoje() {
    const ini = segunda(S.hoje), feitos = S.sessoes.filter(s => s.dia === S.hoje && s.saida), refs = refeicoes();
    const nRef = refs.filter(r => S.dieta.some(d => d.dia === S.hoje && d.refeicao === r.nome && d.situacao !== 'pulada')).length;
    return avisos() + (feitos.length && !S.sessaoAberta ? '<div class="okCx">✅ Treino feito hoje: ' + feitos.map(s => esc(s.treino) + ' (' + fmtMin(s.min) + ')').join(', ') + '</div>' : '') +
      cardAcademia() + cardCardio() + '<div class="card"><h2>📊 Esta semana</h2><div class="grade">' +
      '<div class="kpi"><b>' + new Set(S.sessoes.filter(s => s.dia >= ini && s.saida).map(s => s.dia)).size + '</b><span>dias de treino</span></div>' +
      '<div class="kpi"><b>' + S.cardios.filter(c => c.dia >= ini).reduce((t, c) => t + (c.min || 0), 0) + '</b><span>min de cardio</span></div>' +
      '<div class="kpi"><b>' + nRef + '/' + refs.length + '</b><span>refeições hoje</span></div></div></div>' + cardAgua();
  }
  const minutos = desde => Math.max(1, Math.round((Date.now() - desde) / 60000));
  A.chegar = () => { diaSel = $('selTreino').value; if (registrar('sessoes', { id: uuid(), dia: S.hoje, treino: diaSel, entrada: Date.now() })) toast('Bom treino! 💪'); };
  A.sair = () => {
    const s = S.sessaoAberta; if (!s) return;
    let m = minutos(s.entrada);
    if (m > 300) { // esqueceu de marcar a saída
      const t = prompt('Parece que você esqueceu de marcar a saída. Quantos minutos durou o treino?', '60'); if (t == null) return;
      m = Math.round(N.numero(t)); if (!(m > 0 && m <= 600)) return toast('Informe os minutos, de 1 a 600.', true);
    } else if (!confirm('Marcar a saída da academia agora?')) return;
    if (registrar('sessoes', Object.assign({}, s, { saida: s.entrada + m * 60000, min: m }))) toast('Treino registrado: ' + fmtMin(m));
  };
  A.cancelarSessao = () => { if (S.sessaoAberta && confirm('Cancelar a chegada marcada? As séries que você já salvou continuam.')) registrar('sessoes', S.sessaoAberta, true); };
  A.verTreino = () => { diaSel = S.sessaoAberta.treino; irPara('treino'); };
  A.cardioIni = () => { const t = $('selCardio').value; ls.set('cardio_tipo', t); registrar('cardios', { id: uuid(), dia: S.hoje, tipo: t, inicio: Date.now() }); };
  A.cardioFim = () => { const c = S.cardioAberto; if (c && registrar('cardios', Object.assign({}, c, { fim: Date.now(), min: minutos(c.inicio) }))) toast('Cardio: ' + fmtMin(minutos(c.inicio))); };
  A.cancelarCardio = () => { if (S.cardioAberto && confirm('Cancelar este cardio?')) registrar('cardios', S.cardioAberto, true); };
  A.agua = p => { const x = p.split(':'), h = aguaHoje(); registrar('agua', Object.assign({}, h, { [x[0]]: Math.max(0, (h[x[0]] || 0) + Number(x[1])) })); };

  /* ---------- Treino ---------- */
  // Treino que passa da meia-noite continua no mesmo dia; chegada esquecida de ontem não conta.
  const diaTreino = () => S.sessaoAberta && Date.now() - S.sessaoAberta.entrada < 6 * 3600000 ? S.sessaoAberta.dia : S.hoje;
  function dadosEx(d, e) {
    const k = N.norm(e.nome), dia = diaTreino(), todas = S.series.filter(s => N.norm(s.exercicio) === k);
    const feitas = todas.filter(s => s.dia === dia && s.treino === d.nome), antes = todas.filter(s => s.dia < dia), ultDia = antes.length ? antes[antes.length - 1].dia : null;
    const n = N.qtdSeries(e.series);
    return { k: k, dia: dia, feitas: feitas, ultDia: ultDia, ultimas: antes.filter(s => s.dia === ultDia), n: n, pronto: feitas.length >= (n || 1) };
  }
  // Sugere o valor: a mesma série da última vez; senão a série anterior de hoje; senão a carga do protocolo.
  function sugestao(e, x, n) {
    const igual = x.ultimas.find(s => s.serie === n) || x.feitas[x.feitas.length - 1] || x.ultimas[x.ultimas.length - 1];
    return igual ? { carga: igual.carga, reps: igual.reps } : { carga: /^\s*\d+([.,]\d+)?\s*(kg)?\s*$/i.test(e.carga || '') ? N.numero(e.carga.replace(/kg/i, '')) : null, reps: /^\s*\d+\s*$/.test(e.repeticoes || '') ? Number(e.repeticoes) : null };
  }
  const prescricao = e => [e.series && e.series + (/^\d+$/.test(e.series) ? ' séries' : ''), e.repeticoes && e.repeticoes + (/^[\d\s a-]+$/.test(e.repeticoes) ? ' rep' : ''), e.carga && 'carga ' + e.carga, e.descanso && 'desc. ' + e.descanso, e.rir && 'RIR ' + e.rir].filter(Boolean).join(' · ');
  function painelEx(e, x) {
    const prox = Math.max(0, ...x.feitas.map(s => s.serie)) + 1, n = serieSel || prox, atual = x.feitas.find(s => s.serie === n), sug = atual || sugestao(e, x, n);
    ['carga', 'reps', 'rir'].forEach(c => { if (form['s_' + c] == null) form['s_' + c] = sug[c] == null || (c === 'rir' && !atual) ? '' : N.fmt(sug[c]); });
    const passo = (c, rot, inc, modo) => '<div class="passo"><span>' + rot + '</span>' + bt('passo', '−', '', c + ':-' + inc) + '<input data-form="s_' + c + '" inputmode="' + modo + '" aria-label="' + rot + '">' + bt('passo', '+', '', c + ':' + inc) + '</div>';
    return '<div class="painel"><div class="ult">' + (x.ultDia ? 'Última vez (' + N.br(x.ultDia) + '): <b>' + x.ultimas.map(s => esc(N.serieTxt(s))).join(' | ') + '</b>' : 'Primeira vez neste exercício.') + '</div>' +
      (x.feitas.length ? '<div class="feitas">' + x.feitas.map(s => bt('editarSerie', s.serie + 'ª: ' + esc(N.serieTxt(s)), s.serie === serieSel ? 'sel' : '', s.serie)).join('') + '</div>' : '') +
      passo('carga', 'Carga kg', 2.5, 'decimal') + passo('reps', 'Reps', 1, 'numeric') +
      '<div class="passo"><span>RIR</span><input data-form="s_rir" inputmode="numeric" placeholder="opcional" style="font-size:18px"></div>' +
      bt('salvarSerie', (atual ? '✓ Corrigir ' : '✓ Salvar ') + n + 'ª série' + (x.n ? ' de ' + x.n : ''), 'btn-grande btn-verde', n) +
      (atual ? '<div class="linha2" style="margin-top:8px">' + bt('editarSerie', 'Voltar') + bt('apagarSerie', 'Apagar esta série', '', n) + '</div>' : '') + '</div>';
  }
  function telaTreino() {
    if (!S.dias.length) return avisos();
    if (!diaSel || !S.dias.some(d => d.nome === diaSel)) diaSel = S.sessaoAberta && S.dias.some(d => d.nome === S.sessaoAberta.treino) ? S.sessaoAberta.treino : S.proximo;
    const d = S.dias.find(x => x.nome === diaSel), infos = d.exercicios.map(e => dadosEx(d, e)), c = S.treino.conteudo;
    const exs = d.exercicios.map((e, i) => {
      const x = infos[i], aberto = exSel === i;
      return '<div class="ex' + (x.pronto ? ' feito' : '') + '"><div class="cab"><div class="bola">' + (x.pronto ? '✓' : x.n ? x.feitas.length + '/' + x.n : x.feitas.length || i + 1) + '</div>' +
        bt('abrirEx', '<div class="nome">' + esc(e.nome) + '</div><div class="presc">' + esc(prescricao(e)) + '</div>' + (e.tecnica ? '<div class="presc">Técnica: ' + esc(e.tecnica) + '</div>' : '') + (e.obs ? '<div class="obs">' + esc(e.obs) + '</div>' : '') +
          (!aberto && x.ultDia ? '<div class="presc">Última: ' + esc(x.ultimas.map(N.serieTxt).join(' | ')) + '</div>' : ''), 'toque', i) +
        bt('video', '▶', 'vid', i) + '</div>' + (aberto ? painelEx(e, x) : '') + '</div>';
    }).join('');
    const hist = S.sessoes.filter(s => s.saida).reverse().slice(0, 12).map(s => '<div class="hist"><span>' + diaBr(s.dia) + ' · ' + esc(s.treino) + '</span><span class="sub">' + fmtMin(s.min) + '</span></div>').join('');
    return '<div class="chips">' + S.dias.map(x => bt('verDia', esc(x.nome.replace(/^Treino\s+/i, 'T')), x.nome === diaSel ? 'sel' : '', x.nome)).join('') + '</div>' +
      '<div class="card"><h3>' + esc(d.nome) + '</h3><div class="sub">' + esc(d.grupo || '') + ' · ' + infos.filter(x => x.pronto).length + '/' + infos.length + ' feitos</div>' +
      (S.sessaoAberta ? '<div class="sub">⏱ Na academia há <b data-desde="' + S.sessaoAberta.entrada + '"></b></div>' : '') + '<div class="sub" style="margin-top:6px">Toque no exercício para anotar as séries.</div>' + exs + '</div>' +
      ((c.orientacoes || []).length ? '<div class="card"><details data-abre="orient"' + (abertos.has('orient') ? ' open' : '') + '><summary>📖 Orientações do protocolo</summary><ul>' + c.orientacoes.map(o => '<li>' + esc(o) + '</li>').join('') + '</ul></details></div>' : '') +
      '<div class="card"><h2>Últimos treinos</h2>' + (hist || '<div class="sub">Nenhum treino registrado ainda.</div>') + '</div><div style="height:80px"></div>';
  }
  const limparSerie = () => { serieSel = null; ['s_carga', 's_reps', 's_rir'].forEach(k => delete form[k]); };
  const diaAtual = () => S.dias.find(d => d.nome === diaSel);
  A.verDia = p => { diaSel = p; exSel = null; limparSerie(); desenhar(); };
  A.abrirEx = p => { exSel = exSel === Number(p) ? null : Number(p); limparSerie(); desenhar(); const x = document.querySelector('.painel'); if (x) x.closest('.ex').scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  A.editarSerie = p => { limparSerie(); serieSel = p ? Number(p) : null; desenhar(); };
  A.passo = p => {
    const x = p.split(':'), k = 's_' + x[0], v = N.numero(form[k]) || 0;
    form[k] = N.fmt(Math.max(0, v + Number(x[1])));
    document.querySelector('[data-form="' + k + '"]').value = form[k];
  };
  A.salvarSerie = p => {
    const d = diaAtual(), e = d.exercicios[exSel], x = dadosEx(d, e), n = Number(p), carga = N.numero(form.s_carga), reps = N.numero(form.s_reps), rir = N.numero(form.s_rir);
    if ([carga, reps, rir].some(v => Number.isNaN(v) || v < 0)) return toast('Use só números em carga, reps e RIR.', true);
    if (reps == null) return toast('Informe as repetições.', true);
    const novo = !x.feitas.some(s => s.serie === n);
    limparSerie();
    if (!registrar('series', { id: 'r|' + x.dia + '|' + d.nome + '|' + x.k + '|' + n, dia: x.dia, treino: d.nome, exercicio: e.nome, serie: n, carga: carga, reps: reps, rir: rir })) return;
    if (novo) descansar(N.segundos(e.descanso));
    toast(n + 'ª série salva ✅');
  };
  A.apagarSerie = p => { const d = diaAtual(), s = dadosEx(d, d.exercicios[exSel]).feitas.find(x => x.serie === Number(p)); if (s && confirm('Apagar esta série?')) { limparSerie(); registrar('series', s, true); } };

  /* ---------- vídeo ---------- */
  const idYoutube = u => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/); return m ? m[1] : null; };
  A.video = p => {
    const e = diaAtual().exercicios[Number(p)], id = idYoutube(e.video), link = N.linkOk(e.video) ? e.video : 'https://www.youtube.com/results?search_query=' + encodeURIComponent('como fazer ' + e.nome + ' execução correta');
    if (!id && N.linkOk(e.video)) { window.open(link, '_blank'); return; }
    $('modalYt').onclick = () => window.open(link, '_blank');
    $('modalYt').textContent = id ? 'Abrir no YouTube' : 'Buscar no YouTube';
    $('modalCorpo').innerHTML = '<h3 style="margin:0 0 8px">' + esc(e.nome) + '</h3>' + (id ? '<iframe src="https://www.youtube-nocookie.com/embed/' + id + '?rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>' : '<p class="sub">Este exercício não tem vídeo no protocolo. Você pode buscar no YouTube.</p>') + (e.obs ? '<p class="sub">' + esc(e.obs) + '</p>' : '');
    $('modal').style.display = 'flex';
  };
  $('modalFechar').onclick = () => { $('modal').style.display = 'none'; $('modalCorpo').innerHTML = ''; };

  /* ---------- descanso ---------- */
  let dAlvo = null, dAvisou = false, audio = null;
  const dBase = () => Number(ls.get('descanso')) || (S && S.config.descanso) || 90;
  function descansar(seg) {
    try { if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { /* sem som */ }
    dAlvo = Date.now() + (seg || dBase()) * 1000; dAvisou = false; dMostrar();
  }
  function dMostrar() {
    const rest = dAlvo ? dAlvo - Date.now() : 0;
    $('dTempo').textContent = dAlvo ? (rest < 0 ? '+' : '') + hms(Math.abs(rest)) : hms(dBase() * 1000);
    $('descanso').classList.toggle('fim', !!dAlvo && rest <= 0);
    $('dAcao').textContent = dAlvo ? 'Parar' : 'Descansar'; $('dAcao').className = dAlvo ? 'btn-vermelho' : 'btn-verde';
    if (dAlvo && rest <= 0 && !dAvisou) { dAvisou = true; bip(); }
  }
  function bip() {
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) { /* iPhone não vibra pela web */ }
    try {
      [0, 0.35, 0.7].forEach(t => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
        g.gain.setValueAtTime(0.4, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.3);
        o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.3);
      });
    } catch (e) { /* sem som */ }
  }
  $('dAcao').onclick = () => { if (dAlvo) { dAlvo = null; dMostrar(); } else descansar(); };
  const dAjusta = s => { if (dAlvo) { dAlvo += s * 1000; if (dAlvo > Date.now()) dAvisou = false; } else ls.set('descanso', String(Math.max(15, Math.min(600, dBase() + s)))); dMostrar(); };
  $('dMenos').onclick = () => dAjusta(-15);
  $('dMais').onclick = () => dAjusta(15);

  /* ---------- Dieta ---------- */
  const macrosTxt = o => N.MACROS.filter(m => o[m[0]]).map(m => m[0] === 'kcal' ? esc(o.kcal) + ' kcal' : { proteina: 'P', carbo: 'C', gordura: 'G' }[m[0]] + ' ' + esc(o[m[0]]) + ' g').join(' · ');
  const alimentosHtml = o => o.alimentos.map(a => '<div>' + esc(N.textoAlimento(a)) + (a.substituicoes ? '<div class="nota">Trocas: ' + esc(a.substituicoes) + '</div>' : '') + '</div>').join('');
  function telaDieta() {
    const refs = refeicoes();
    if (!refs.length) return '<div class="aviso">Nenhuma dieta ativa. ' + bt('ir', 'Ver protocolos', 'min', 'mais/protocolos') + '</div>' + cardAgua();
    const c = S.dietaP.conteudo, hoje = S.dieta.filter(d => d.dia === S.hoje);
    const blocos = refs.map((r, i) => {
      const m = hoje.find(d => d.refeicao === r.nome), sit = m && m.situacao;
      return '<div class="ref"><div class="tit"><span>' + esc(r.nome) + (r.horario ? ' <span class="sub">' + esc(r.horario) + '</span>' : '') + '</span>' +
        (m ? '<span class="chip ' + (sit === 'feita' ? 'verde' : 'laranja') + '">' + { feita: '✓ feita', trocada: '🔁 trocada', pulada: '⏭ pulada' }[sit] + (m.hora ? ' ' + esc(m.hora) : '') + '</span>' : '<span class="chip">pendente</span>') + '</div>' +
        r.opcoes.map((o, j) => { const sel = sit === 'feita' && m.opcao === o.nome; return bt('comi', '<b>' + (sel ? '✓ ' : '') + esc(o.nome) + '</b>' + alimentosHtml(o) + (macrosTxt(o) ? '<div class="nota">' + macrosTxt(o) + '</div>' : '') + (o.obs ? '<div class="nota">' + esc(o.obs) + '</div>' : ''), 'op' + (sel ? ' sel' : ''), i + ':' + j); }).join('') +
        (sit === 'trocada' && m.obs ? '<div class="nota">Comi: ' + esc(m.obs) + '</div>' : '') +
        '<div class="linha2">' + bt('troquei', '🔁 Troquei', 'min', i) + bt('pulei', '⏭ Pulei', 'min', i) + (m ? bt('desmarcar', 'Desmarcar', 'min', i) : '') + '</div></div>';
    }).join('');
    let barras = '';
    for (let i = 6; i >= 0; i--) {
      const d = N.somaDias(S.hoje, -i), n = Math.min(refs.length, S.dieta.filter(x => x.dia === d && x.situacao === 'feita').length), p = Math.round(n / refs.length * 100);
      barras += '<div style="flex:1;text-align:center"><div style="height:70px;display:flex;align-items:flex-end;justify-content:center"><div style="width:60%;height:' + Math.max(4, p * 0.7) + 'px;background:' + (p >= 100 ? 'var(--verde)' : p >= 60 ? 'var(--laranja)' : 'var(--vermelho)') + ';border-radius:6px 6px 2px 2px"></div></div><div style="font-size:13px;font-weight:700">' + n + '/' + refs.length + '</div><div style="font-size:13px;color:var(--sub)">' + semanaDe(d) + '</div></div>';
    }
    return '<div class="card"><h2>🍽 Refeições de hoje</h2>' + (macrosTxt(c) ? '<div class="sub">Meta do dia: ' + macrosTxt(c) + '</div>' : '') + '<div class="sub">Toque na opção que você comeu.</div>' + blocos + '</div>' + cardAgua() +
      ((c.orientacoes || []).length ? '<div class="card"><h2>📖 Orientações</h2>' + c.orientacoes.map(o => '<div class="sub" style="margin-bottom:6px">' + esc(o) + '</div>').join('') + '</div>' : '') +
      '<div class="card"><h2>📅 Feitas como no plano</h2><div style="display:flex;gap:4px">' + barras + '</div></div>';
  }
  function marcarRefeicao(i, dados) {
    const nome = refeicoes()[i].nome, m = S.dieta.find(d => d.dia === S.hoje && d.refeicao === nome) || { id: 'd|' + S.hoje + '|' + nome, dia: S.hoje, refeicao: nome };
    if (!dados) return registrar('dieta', m, true);
    return registrar('dieta', Object.assign({}, m, { opcao: '', obs: '', hora: hhmm(Date.now()) }, dados));
  }
  A.comi = p => { const x = p.split(':').map(Number); marcarRefeicao(x[0], { situacao: 'feita', opcao: refeicoes()[x[0]].opcoes[x[1]].nome }); };
  A.troquei = p => { const t = prompt('O que você comeu no lugar?'); if (t != null) marcarRefeicao(Number(p), { situacao: 'trocada', obs: t.trim() }); };
  A.pulei = p => marcarRefeicao(Number(p), { situacao: 'pulada' });
  A.desmarcar = p => marcarRefeicao(Number(p), null);

  /* ---------- Evolução ---------- */
  let grafMed = 'peso', grafEx = null;
  function grafico(pts, un) { // pts: [{dia, v}]
    if (pts.length < 2) return '<div class="sub">O gráfico aparece a partir do segundo registro.' + (pts.length ? ' Atual: <b>' + N.fmt(pts[0].v) + ' ' + un + '</b>' : '') + '</div>';
    const W = 340, H = 170, pl = 40, pr = 12, pt = 12, pb = 26, vs = pts.map(p => p.v), t0 = Date.parse(pts[0].dia), t1 = Date.parse(pts[pts.length - 1].dia);
    let mn = Math.min(...vs), mx = Math.max(...vs); if (mx - mn < 2) { mn -= 1; mx += 1; }
    const x = p => pl + (W - pl - pr) * (Date.parse(p.dia) - t0) / (t1 - t0 || 1), y = v => pt + (H - pt - pb) * (1 - (v - mn) / (mx - mn));
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Gráfico de ' + un + ' ao longo do tempo">' +
      [mn, (mn + mx) / 2, mx].map(v => '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#24314f"/><text x="' + (pl - 5) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + N.fmt(Math.round(v * 10) / 10) + '</text>').join('') +
      '<text x="' + pl + '" y="' + (H - 6) + '">' + N.br(pts[0].dia) + '</text><text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + N.br(pts[pts.length - 1].dia) + '</text>' +
      '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + x(p).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ') + '" fill="none" stroke="#22c55e" stroke-width="2.5"/>' +
      pts.map(p => '<circle cx="' + x(p).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="3.5" fill="#22c55e"><title>' + N.brAno(p.dia) + ': ' + N.fmt(p.v) + ' ' + un + '</title></circle>').join('') + '</svg><div class="sub">' + N.br(pts[0].dia) + ': <b>' + N.fmt(pts[0].v) + '</b> → ' + N.br(pts[pts.length - 1].dia) + ': <b>' + N.fmt(pts[pts.length - 1].v) + ' ' + un + '</b></div>';
  }
  const opcoes = (l, sel) => l.map(o => '<option value="' + esc(o[0]) + '"' + (o[0] === sel ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
  function telaEvolucao() {
    const M = N.MEDIDAS, campo = M.find(c => c[0] === grafMed), hojeM = S.medidas.find(m => m.dia === S.hoje) || {};
    const exs = {}; S.series.forEach(s => { if (s.carga != null) exs[N.norm(s.exercicio)] = s.exercicio; });
    const nomes = Object.keys(exs).sort(); if (!exs[grafEx]) grafEx = nomes[0];
    const porDia = {}; S.series.forEach(s => { if (N.norm(s.exercicio) === grafEx && s.carga != null) porDia[s.dia] = Math.max(porDia[s.dia] || 0, s.carga); });
    const ini = S.treino && S.treino.inicio || '', ses = S.sessoes.filter(s => s.saida && s.dia >= ini), comp = M.map(c => {
      const v = S.medidas.filter(m => m[c[0]] != null); if (!v.length) return '';
      const a = v[0][c[0]], b = v[v.length - 1][c[0]], d = Math.round((b - a) * 10) / 10;
      return '<tr><td>' + c[1] + '</td><td>' + N.fmt(a) + '</td><td>' + N.fmt(b) + '</td><td>' + (d > 0 ? '+' : '') + N.fmt(d) + '</td></tr>';
    }).join('');
    return '<div class="card"><h2>🏆 Ciclo atual</h2><div class="grade"><div class="kpi"><b>' + ses.length + '</b><span>treinos</span></div><div class="kpi"><b>' + fmtMin(ses.length ? Math.round(ses.reduce((t, s) => t + (s.min || 0), 0) / ses.length) : 0) + '</b><span>por treino</span></div><div class="kpi"><b>' + S.cardios.filter(c => c.dia >= ini).reduce((t, c) => t + (c.min || 0), 0) + '</b><span>min de cardio</span></div></div></div>' +
      '<div class="card"><h2>⚖️ Medidas</h2><select data-muda="grafMed">' + opcoes(M, grafMed) + '</select><div class="esp"></div>' + grafico(S.medidas.filter(m => m[grafMed] != null).map(m => ({ dia: m.dia, v: m[grafMed] })), campo[2]) + '</div>' +
      '<div class="card"><h2>🏋️ Maior carga por treino</h2>' + (nomes.length ? '<select data-muda="grafEx">' + opcoes(nomes.map(k => [k, exs[k]]), grafEx) + '</select><div class="esp"></div>' + grafico(Object.keys(porDia).sort().map(d => ({ dia: d, v: porDia[d] })), 'kg') : '<div class="sub">Aparece quando você registrar séries com carga.</div>') + '</div>' +
      (comp ? '<div class="card"><h2>📏 Primeira e última</h2><table><tr><th>Medida</th><th>Primeira</th><th>Última</th><th>Dif.</th></tr>' + comp + '</table></div>' : '') +
      '<div class="card"><h2>➕ Medidas de hoje</h2><div class="sub">Preencha só o que mediu. Lançar de novo hoje corrige.</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">' +
      M.map(c => '<div><label>' + c[1] + ' (' + c[2] + ')</label><input inputmode="decimal" data-form="m_' + c[0] + '" placeholder="' + N.fmt(hojeM[c[0]]) + '"></div>').join('') + '</div><label>Observação</label><input data-form="m_obs" placeholder="' + esc(hojeM.obs || '') + '"><div class="esp"></div>' + bt('medidas', 'Salvar', 'btn-grande btn-verde') + '</div>' +
      '<div class="card"><h2>Histórico</h2>' + (S.medidas.slice().reverse().slice(0, 15).map(m => '<div class="hist"><span>' + diaBr(m.dia) + '</span><span class="sub" style="text-align:right">' + M.filter(c => m[c[0]] != null).map(c => c[1] + ' <b style="color:var(--txt)">' + N.fmt(m[c[0]]) + '</b>').join(' · ') + '</span></div>').join('') || '<div class="sub">Nenhuma medida lançada ainda.</div>') + '</div>';
  }
  A.grafMed = v => { grafMed = v; desenhar(); };
  A.grafEx = v => { grafEx = v; desenhar(); };
  A.medidas = () => {
    const r = Object.assign({ id: 'm|' + S.hoje, dia: S.hoje }, S.medidas.find(m => m.dia === S.hoje)); let n = 0;
    for (const c of N.MEDIDAS) { const v = N.numero(form['m_' + c[0]]); if (v == null) continue; if (!(v > 0 && v < 500)) return toast('Confira o valor de ' + c[1] + '.', true); r[c[0]] = v; n++; }
    if ((form.m_obs || '').trim()) r.obs = form.m_obs.trim();
    if (!n) return toast('Preencha pelo menos uma medida.', true);
    Object.keys(form).forEach(k => { if (k.startsWith('m_')) delete form[k]; });
    if (registrar('medidas', r)) toast('Medidas salvas ✅');
  };

  /* ---------- Mais ---------- */
  const voltar = (p, rot) => bt('ir', '‹ ' + (rot || 'Mais'), 'voltar', p || 'mais');
  const SUBS = { menu: () => '<div class="menu">' + [['protocolos', '📋', 'Protocolos', 'Treinos e dietas: rascunho, ativo e encerrado'], ['ia', '🤖', 'Novo ciclo com IA', 'Gerar o pedido e importar a resposta'], ['biblioteca', '📁', 'Biblioteca', 'Seus arquivos no Google Drive'], ['saude', '🩺', 'Restrições de saúde', N.saudePreenchida(S.saude) ? 'Preenchidas' : '⚠️ Falta preencher'], ['ajustes', '⚙️', 'Ajustes', 'Metas, sincronização, cópia e chave']]
    .map(m => bt('ir', '<span style="font-size:26px">' + m[1] + '</span><span>' + m[2] + '<small>' + m[3] + '</small></span>', '', 'mais/' + m[0])).join('') + '</div>' };

  /* protocolos: lista e detalhe */
  const SIT = { ativo: ['verde', 'Ativo'], rascunho: ['laranja', 'Rascunho'], encerrado: ['', 'Encerrado'] };
  const periodo = p => (p.inicio ? N.brAno(p.inicio) + (p.fim ? ' a ' + N.brAno(p.fim) : '') : 'Sem data de início') + (p.semanas ? ' · ' + p.semanas + ' semanas' : '');
  SUBS.protocolos = () => voltar() + (E ? '<div class="aviso">Você tem uma edição não salva: <b>' + esc(E.nome || 'sem nome') + '</b><div class="esp"></div><div class="linha2">' + bt('ir', 'Continuar', 'btn-verde', 'mais/editar') + bt('descartar', 'Descartar') + '</div></div>' : '') +
    ['treino', 'dieta'].map(t => '<div class="card"><h2>' + (t === 'treino' ? '🏋️ Treino' : '🥗 Dieta') + '</h2>' +
      ['ativo', 'rascunho', 'encerrado'].map(s => S.protocolos.filter(p => p.tipo === t && p.situacao === s).reverse().map(p => bt('ir', '<div style="display:flex;justify-content:space-between;gap:8px"><b style="color:var(--txt)">' + esc(p.nome) + '</b><span class="chip ' + SIT[s][0] + '">' + SIT[s][1] + '</span></div><div class="nota">' + periodo(p) + '</div>', 'op', 'mais/ver:' + p.id)).join('')).join('') +
      bt('novoProt', '+ Criar ' + (t === 'treino' ? 'treino' : 'dieta'), 'min', t) + '</div>').join('') + bt('ir', '📥 Importar JSON', '', 'mais/importar');

  function conteudoHtml(p) {
    const c = p.conteudo;
    return (c.objetivo ? '<div class="sub"><b>Objetivo:</b> ' + esc(c.objetivo) + '</div>' : '') +
      (p.tipo === 'treino' ? (c.dias || []).map(d => '<div class="ref"><div class="tit">' + esc(d.nome) + (d.grupo ? ' · ' + esc(d.grupo) : '') + '</div>' + d.exercicios.map((e, i) => '<div style="margin:8px 0">' + (i + 1) + '. <b>' + esc(e.nome) + '</b><div class="nota">' + esc(prescricao(e)) + (e.tecnica ? ' · Técnica: ' + esc(e.tecnica) : '') + '</div>' + (e.obs ? '<div class="nota">' + esc(e.obs) + '</div>' : '') + (N.linkOk(e.video) ? '<a class="nota" target="_blank" rel="noopener" href="' + esc(e.video) + '">Vídeo</a>' : '') + '</div>').join('') + '</div>').join('')
        : (macrosTxt(c) ? '<div class="sub"><b>Dia:</b> ' + macrosTxt(c) + '</div>' : '') + (c.refeicoes || []).map(r => '<div class="ref"><div class="tit">' + esc(r.nome) + (r.horario ? ' · ' + esc(r.horario) : '') + '</div>' + r.opcoes.map(o => '<div class="bloco"><b>' + esc(o.nome) + '</b>' + alimentosHtml(o) + '<div class="nota">' + macrosTxt(o) + '</div>' + (o.obs ? '<div class="nota">' + esc(o.obs) + '</div>' : '') + '</div>').join('') + '</div>').join('')) +
      ((c.orientacoes || []).length ? '<div class="ref"><div class="tit">Orientações</div><ul>' + c.orientacoes.map(o => '<li>' + esc(o) + '</li>').join('') + '</ul></div>' : '');
  }
  const decisoesHtml = c => ((c.faltantes || []).length ? '<div class="aviso"><b>Dados que a IA disse que faltam:</b><ul>' + c.faltantes.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' : '') +
    ((c.decisoes || []).length ? '<div class="card"><h2>Por que cada decisão</h2>' + c.decisoes.map(d => '<div class="dif"><b>' + esc(d.decisao || '') + '</b><div class="nota">' + esc(d.motivo || '') + '</div><div class="nota">📄 ' + esc(d.arquivo || 'sem arquivo citado') + '</div></div>').join('') + '</div>' : '');
  function comparacaoHtml(tipo, conteudo) {
    const at = tipo === 'treino' ? S.treino : S.dietaP;
    if (!at) return '<div class="card"><h2>Comparação</h2><div class="sub">Não há ' + (tipo === 'treino' ? 'treino' : 'dieta') + ' ativo para comparar.</div></div>';
    const l = N.comparar(tipo, conteudo, at.conteudo);
    return '<div class="card"><h2>Mudanças em relação a “' + esc(at.nome) + '”</h2>' + (l.length ? l.map(x => '<div class="dif ' + { '+': 'mais', '-': 'menos', '~': 'muda' }[x.s] + '">' + { '+': '➕ Entra: ', '-': '➖ Sai: ', '~': '✏️ Muda: ' }[x.s] + esc(x.t) + '</div>').join('') : '<div class="sub">Nenhuma diferença.</div>') + '</div>';
  }
  const bloqueioHtml = c => { const r = N.proibidos(c, S.saude); return r.length ? '<div class="erroCx">⛔ <b>Ativação bloqueada.</b> Exercício proibido:<ul>' + r.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : ''; };

  SUBS.ver = id => {
    const p = S.protocolos.find(x => x.id === id);
    if (!p) return voltar('mais/protocolos', 'Protocolos') + '<div class="card">Protocolo não encontrado.</div>';
    const bloq = bloqueioHtml(p.conteudo), saudeOk = N.saudePreenchida(S.saude), at = p.tipo === 'treino' ? S.treino : S.dietaP;
    let acoes = '';
    if (p.erro) acoes = '<div class="erroCx">' + esc(p.erro) + '</div>';
    else if (p.situacao !== 'ativo') {
      const rot = p.situacao === 'encerrado' ? '↩️ Voltar a este' : '✅ Ativar';
      if (!saudeOk) acoes += '<div class="aviso">Antes de ativar, preencha as restrições de saúde ou confirme que não há.<div class="esp"></div>' + bt('ir', 'Preencher', '', 'mais/saude') + '</div>';
      else if (bloq) acoes += bloq;
      else if (ativando === id) acoes += '<div class="card"><h2>Confirmar</h2><div class="sub">' + (at ? '“' + esc(at.nome) + '” será encerrado e continua guardado. Você pode voltar a ele depois.' : 'Este protocolo passa a valer.') + '</div><label>Data de início</label><input type="date" id="dtInicio" value="' + (p.situacao === 'encerrado' && p.inicio || S.hoje) + '"><div class="esp"></div><div class="linha2">' + bt('cancelarAtivar', 'Cancelar') + bt('ativar', 'Confirmar', 'btn-verde', id) + '</div></div>';
      else acoes += bt('querAtivar', rot, 'btn-grande btn-verde', id) + '<div class="esp"></div>';
    }
    return voltar('mais/protocolos', 'Protocolos') + '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><h3>' + esc(p.nome) + '</h3><span class="chip ' + SIT[p.situacao][0] + '">' + SIT[p.situacao][1] + '</span></div><div class="sub">' + periodo(p) + '</div></div>' + acoes +
      (p.situacao !== 'ativo' ? comparacaoHtml(p.tipo, p.conteudo) : bloq.replace('Ativação bloqueada.', 'Atenção.')) + decisoesHtml(p.conteudo) + '<div class="card">' + conteudoHtml(p) + '</div>' +
      '<div class="linha2">' + (p.situacao !== 'encerrado' && !p.erro ? bt('editar', '✏️ Editar', '', id) : '') + (!p.erro ? bt('copiar', '📄 Fazer cópia', '', id) : '') + '</div><div class="esp"></div>' +
      (p.situacao === 'rascunho' ? bt('apagarRascunho', 'Apagar rascunho', 'btn-vermelho', id) : p.situacao === 'ativo' ? bt('encerrar', 'Encerrar protocolo', '', id) : '');
  };
  A.querAtivar = p => { ativando = p; desenhar(); };
  A.cancelarAtivar = () => { ativando = null; desenhar(); };
  A.ativar = async (p, b) => { const r = await pedirEstado('ativar', { id: p, inicio: $('dtInicio').value }, b); if (r) { ativando = null; diaSel = null; exSel = null; desenhar(); toast('Protocolo ativado ✅'); } };
  A.encerrar = async (p, b) => { if (confirm('Encerrar este protocolo? Ele continua guardado.') && await pedirEstado('encerrar', { id: p }, b)) toast('Protocolo encerrado.'); };
  A.apagarRascunho = async (p, b) => { if (confirm('Apagar este rascunho de vez?') && await pedirEstado('apagarRascunho', { id: p }, b)) irPara('mais', 'protocolos'); };

  /* protocolos: edição */
  const clonar = o => JSON.parse(JSON.stringify(o));
  const NOVO = { dia: n => ({ nome: 'Treino ' + n, grupo: '', exercicios: [{ nome: '' }] }), refeicao: n => ({ nome: 'Refeição ' + n, opcoes: [{ nome: 'A', alimentos: [{ alimento: '' }] }] }), exercicio: () => ({ nome: '' }), opcao: n => ({ nome: 'ABCDEFGHIJ'[n - 1] || String(n), alimentos: [{ alimento: '' }] }), alimento: () => ({ alimento: '' }) };
  function salvarEdicao() { if (E) ls.set('edicao', JSON.stringify(E)); else ls.del('edicao'); }
  function comecarEdicao(o) {
    if (E && !confirm('Há uma edição não salva de “' + (E.nome || 'sem nome') + '”. Descartar e começar outra?')) return;
    E = o; salvarEdicao(); abertos.clear(); irPara('mais', 'editar');
  }
  // Caminhos "nome"/"semanas" ficam no protocolo; os outros, no conteúdo.
  const alvo = c => /^(nome|semanas)$/.test(c) ? E : E.conteudo;
  function porCaminho(o, c, v) { const p = c.split('.'), u = p.pop(); p.forEach(k => { o = o[k]; }); o[u] = u === 'orientacoes' ? v.split('\n') : v; }
  const lerCaminho = c => c.split('.').reduce((o, k) => o == null ? o : o[k], alvo(c));
  const inp = (c, rot, tipo) => { const v = lerCaminho(c) || ''; return '<label>' + rot + '</label>' + (tipo === 'area' ? '<textarea data-path="' + c + '">' + esc(Array.isArray(v) ? v.join('\n') : v) + '</textarea>' : tipo === 'preparo' ? '<select data-path="' + c + '">' + ['', 'cru', 'cozido'].map(o => '<option value="' + o + '"' + (o === v ? ' selected' : '') + '>' + (o || 'não informado') + '</option>').join('') + (v && !/^(cru|cozido)$/.test(v) ? '<option selected>' + esc(v) + '</option>' : '') + '</select>' : '<input data-path="' + c + '" value="' + esc(v) + '"' + (tipo ? ' inputmode="' + tipo + '"' : '') + '>'); };
  const dois = (a, b) => '<div class="linha2"><div>' + a + '</div><div>' + (b || '') + '</div></div>';
  const ordem = (c, i, n) => '<div class="linha2" style="margin-top:10px">' + (i ? bt('mover', '↑ Subir', 'min', c + '.' + i + ':-1') : '') + (i < n - 1 ? bt('mover', '↓ Descer', 'min', c + '.' + i + ':1') : '') + bt('remover', 'Remover', 'min', c + '.' + i) + '</div>';
  const dobra = (c, tit, corpo) => '<details class="bloco" data-abre="' + c + '"' + (abertos.has(c) ? ' open' : '') + '><summary>' + tit + '</summary>' + corpo + '</details>';
  const macrosInp = c => dois(inp(c + 'kcal', 'Calorias', 'decimal'), inp(c + 'proteina', 'Proteína (g)', 'decimal')) + dois(inp(c + 'carbo', 'Carboidrato (g)', 'decimal'), inp(c + 'gordura', 'Gordura (g)', 'decimal'));
  SUBS.editar = () => {
    if (!E) return voltar('mais/protocolos', 'Protocolos') + '<div class="card">Nada em edição.</div>';
    const c = E.conteudo, corpo = E.tipo === 'treino'
      ? c.dias.map((d, i) => { const k = 'dias.' + i; return dobra(k, esc(d.nome || 'Dia ' + (i + 1)) + ' <span class="sub">(' + d.exercicios.length + ' exercícios)</span>', inp(k + '.nome', 'Nome do dia') + inp(k + '.grupo', 'Grupo muscular') +
        d.exercicios.map((e, j) => { const x = k + '.exercicios.' + j; return dobra(x, (j + 1) + '. ' + esc(e.nome || 'novo exercício'), inp(x + '.nome', 'Exercício') + dois(inp(x + '.series', 'Séries'), inp(x + '.repeticoes', 'Repetições')) + dois(inp(x + '.carga', 'Carga'), inp(x + '.descanso', 'Descanso')) + dois(inp(x + '.rir', 'RIR'), inp(x + '.tecnica', 'Técnica')) + inp(x + '.video', 'Vídeo (link)', 'url') + inp(x + '.obs', 'Observações', 'area') + ordem(k + '.exercicios', j, d.exercicios.length)); }).join('') +
        bt('incluir', '+ Exercício', 'min', k + '.exercicios:exercicio') + ordem('dias', i, c.dias.length)); }).join('') + bt('incluir', '+ Dia de treino', '', 'dias:dia')
      : '<div class="bloco"><b>Total do dia</b>' + macrosInp('') + '</div>' + c.refeicoes.map((r, i) => { const k = 'refeicoes.' + i; return dobra(k, esc(r.nome || 'Refeição'), dois(inp(k + '.nome', 'Nome'), inp(k + '.horario', 'Horário')) +
        r.opcoes.map((o, j) => { const x = k + '.opcoes.' + j; return dobra(x, 'Opção ' + esc(o.nome), inp(x + '.nome', 'Nome da opção') + o.alimentos.map((a, n) => { const y = x + '.alimentos.' + n; return '<div class="bloco">' + inp(y + '.alimento', 'Alimento') + dois(inp(y + '.quantidade', 'Quantidade'), inp(y + '.preparo', 'Cru ou cozido', 'preparo')) + inp(y + '.substituicoes', 'Substituições') + ordem(x + '.alimentos', n, o.alimentos.length) + '</div>'; }).join('') +
          bt('incluir', '+ Alimento', 'min', x + '.alimentos:alimento') + macrosInp(x + '.') + inp(x + '.obs', 'Observação') + ordem(k + '.opcoes', j, r.opcoes.length)); }).join('') +
        bt('incluir', '+ Opção', 'min', k + '.opcoes:opcao') + ordem('refeicoes', i, c.refeicoes.length)); }).join('') + bt('incluir', '+ Refeição', '', 'refeicoes:refeicao');
    return voltar('mais/protocolos', 'Protocolos') + '<div class="card"><h2>' + (E.situacao === 'ativo' ? 'Editar protocolo ativo' : 'Rascunho') + '</h2>' + inp('nome', 'Nome do protocolo') + inp('semanas', 'Semanas', 'numeric') + inp('objetivo', 'Objetivo') + inp('orientacoes', 'Orientações (uma por linha)', 'area') + '</div>' + corpo + '<div class="esp"></div>' + bt('salvarProt', 'Salvar', 'btn-grande btn-verde') + '<div style="text-align:center">' + bt('descartar', 'Descartar alterações', 'link') + '</div>';
  };
  A.novoProt = t => comecarEdicao({ id: uuid(), tipo: t, nome: '', semanas: '', situacao: 'rascunho', origem: 'app', conteudo: t === 'treino' ? { orientacoes: [], dias: [NOVO.dia(1)] } : { orientacoes: [], refeicoes: [NOVO.refeicao(1)] } });
  A.editar = id => comecarEdicao(clonar(S.protocolos.find(p => p.id === id)));
  A.copiar = id => { const p = clonar(S.protocolos.find(x => x.id === id)); delete p.conteudo.decisoes; delete p.conteudo.faltantes; comecarEdicao({ id: uuid(), tipo: p.tipo, nome: p.nome + ' (cópia)', semanas: p.semanas, situacao: 'rascunho', origem: 'app', conteudo: p.conteudo }); };
  A.descartar = () => { if (confirm('Descartar as alterações não salvas?')) { E = null; salvarEdicao(); irPara('mais', 'protocolos'); } };
  A.incluir = p => { const x = p.split(':'), l = lerCaminho(x[0]); l.push(NOVO[x[1]](l.length + 1)); abertos.add(x[0] + '.' + (l.length - 1)); salvarEdicao(); desenhar(); };
  A.remover = c => { if (!confirm('Remover este item?')) return; const p = c.split('.'), i = Number(p.pop()); lerCaminho(p.join('.')).splice(i, 1); abertos.clear(); p.forEach((k, n) => abertos.add(p.slice(0, n + 1).join('.'))); salvarEdicao(); desenhar(); };
  A.mover = c => { const x = c.split(':'), p = x[0].split('.'), i = Number(p.pop()), l = lerCaminho(p.join('.')), j = i + Number(x[1]); [l[i], l[j]] = [l[j], l[i]]; const a = p.join('.') + '.' + i, b = p.join('.') + '.' + j, ta = abertos.has(a), tb = abertos.has(b); abertos[ta ? 'add' : 'delete'](b); abertos[tb ? 'add' : 'delete'](a); salvarEdicao(); desenhar(); };
  A.salvarProt = async (p, b) => {
    const v = N.validarCiclo(JSON.stringify({ formato: 'treino-app-v1', [E.tipo]: Object.assign({}, E.conteudo, { semanas: E.semanas === '' ? null : E.semanas }) }), S.hoje);
    if (!String(E.nome || '').trim()) return toast('Dê um nome ao protocolo.', true);
    if (v.erros.length) return toast(v.erros[0], true);
    const novo = v.protocolos[0], id = E.id;
    ['decisoes', 'faltantes'].forEach(k => { if (E.conteudo[k]) novo.conteudo[k] = E.conteudo[k]; });
    const r = await pedir('salvarProtocolo', { protocolo: { id: id, tipo: E.tipo, nome: E.nome, semanas: novo.semanas, origem: E.origem, conteudo: novo.conteudo } }, b);
    if (r) { E = null; salvarEdicao(); receber(r); irPara('mais', 'ver:' + id); toast('Protocolo salvo ✅'); }
  };

  /* importar */
  SUBS.importar = () => {
    let r = voltar('mais/protocolos', 'Protocolos') + '<div class="card"><h2>📥 Importar ciclo</h2><div class="sub">Cole a resposta inteira do Claude. Nada é ativado agora: entra como rascunho.</div><div class="esp"></div><textarea data-form="json" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Cole aqui"></textarea><div class="esp"></div>' + bt('conferir', 'Conferir', 'btn-grande btn-azul') + '</div>';
    if (!imp) return r;
    if (imp.erros.length) return r + '<div class="erroCx"><b>Não dá para importar:</b><ul>' + imp.erros.slice(0, 20).map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
    r += '<div class="okCx">✅ Formato certo: ' + imp.protocolos.map(p => esc(p.nome)).join(' e ') + '.</div>' + (imp.avisos.length ? '<div class="aviso"><b>Confira:</b><ul>' + imp.avisos.slice(0, 30).map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>' : '');
    imp.protocolos.forEach(p => { r += bloqueioHtml(p.conteudo) + comparacaoHtml(p.tipo, p.conteudo); });
    return r + decisoesHtml({ decisoes: imp.decisoes, faltantes: imp.faltantes }) + bt('salvarImp', 'Salvar como rascunho', 'btn-grande btn-verde');
  };
  A.conferir = () => { imp = N.validarCiclo(form.json, S.hoje); imp.protocolos.forEach(p => { p.id = uuid(); }); desenhar(); };
  A.salvarImp = async (x, b) => {
    for (const p of imp.protocolos) { const r = await pedirEstado('salvarProtocolo', { protocolo: Object.assign({ origem: 'ia' }, p) }, b); if (!r) return; }
    const id = imp.protocolos.length === 1 ? 'ver:' + imp.protocolos[0].id : 'protocolos';
    imp = null; delete form.json; irPara('mais', id); toast('Salvo como rascunho ✅');
  };

  /* novo ciclo com IA */
  let marcados = null, pedido = '';
  SUBS.ia = () => {
    if (!N.saudePreenchida(S.saude)) return voltar() + '<div class="aviso">🩺 As restrições de saúde entram em todo pedido à IA. Preencha, ou confirme que não há.<div class="esp"></div>' + bt('ir', 'Preencher agora', 'btn-verde', 'mais/saude') + '</div>';
    if (!biblio) carregarBiblio();
    const arqs = biblio ? biblio.arquivos : [];
    if (biblio && !marcados) marcados = new Set();
    return voltar() + '<div class="card"><h2>1. Monte o pedido</h2><label>O que você quer</label><select data-form="ia_tipo">' + opcoes([['ambos', 'Treino e dieta'], ['treino', 'Só treino'], ['dieta', 'Só dieta']], form.ia_tipo || 'ambos') + '</select><label>Objetivo</label><textarea data-form="ia_obj" placeholder="Ex.: ganhar massa mantendo a cintura"></textarea><label>Outras informações (dias por semana, tempo, equipamentos)</label><textarea data-form="ia_det"></textarea>' +
      '<label>Arquivos que você vai anexar no Claude</label>' + (biblio ? arqs.map(a => '<label class="arq"><input type="checkbox" data-muda="marcar" value="' + esc(a.id) + '"' + (marcados.has(a.id) ? ' checked' : '') + '><div>' + esc(a.nome) + '<div class="nota">' + esc(a.cat) + '</div></div></label>').join('') || '<div class="sub">A biblioteca está vazia.</div>' : '<div class="sub">Buscando sua biblioteca… (precisa de internet)</div>') +
      '<div class="esp"></div>' + bt('gerar', 'Gerar texto', 'btn-grande btn-verde') + '</div>' +
      (pedido ? '<div class="card"><h2>2. Leve ao Claude</h2><div class="sub">O texto leva suas restrições de saúde e seu histórico. Copie, cole no Claude e anexe os arquivos marcados.</div><div class="esp"></div><textarea id="txPedido" readonly style="min-height:200px;font-size:14px">' + esc(pedido) + '</textarea><div class="esp"></div>' + bt('copiarPedido', '📋 Copiar texto', 'btn-grande btn-azul') +
        ([...(marcados || [])].length ? '<div class="esp"></div><b>Anexe:</b>' + arqs.filter(a => marcados.has(a.id)).map(linkArq).join('') : '') + '</div>' : '') +
      '<div class="card"><h2>3. Traga a resposta</h2>' + bt('ir', '📥 Importar resposta', 'btn-grande', 'mais/importar') + '</div>';
  };
  A.marcar = (v, el) => { marcados[el.checked ? 'add' : 'delete'](v); };
  A.gerar = () => {
    if (!(form.ia_obj || '').trim()) return toast('Escreva seu objetivo.', true);
    pedido = N.montarPedido(S, { tipo: form.ia_tipo || 'ambos', objetivo: form.ia_obj.trim(), detalhes: (form.ia_det || '').trim(), arquivos: biblio ? biblio.arquivos.filter(a => marcados.has(a.id)) : [] });
    desenhar(); $('txPedido').scrollIntoView({ block: 'center' });
  };
  A.copiarPedido = async () => {
    try { await navigator.clipboard.writeText(pedido); toast('Texto copiado ✅'); }
    catch (e) { const t = $('txPedido'); t.focus(); t.setSelectionRange(0, pedido.length); toast(document.execCommand('copy') ? 'Texto copiado ✅' : 'Segure no texto e toque em Copiar.'); }
  };

  /* biblioteca */
  async function carregarBiblio(b) { if (carregarBiblio.em) return; carregarBiblio.em = true; const r = await pedir('arquivos', {}, b, 60000); carregarBiblio.em = false; if (r) { biblio = r; redesenharSePuder(); } else if (sub === 'biblioteca') { biblioErro = true; redesenharSePuder(); } }
  let biblioErro = false;
  const linkArq = a => '<a class="arq" target="_blank" rel="noopener" href="' + (/^https:\/\/(drive|docs)\.google\.com\//.test(a.url) ? esc(a.url) : '#') + '"><span style="font-size:24px">📄</span><div>' + esc(a.nome) + '<div class="nota">' + esc(a.cat) + ' · ' + N.brAno(a.dia) + (a.tam ? ' · ' + (a.tam > 1048576 ? N.fmt(Math.round(a.tam / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(a.tam / 1024)) + ' KB') : '') + '</div></div></a>';
  function listaArquivos() {
    const q = N.norm(busca).split(' ').filter(Boolean), l = biblio.arquivos.filter(a => (!form.b_filtro || a.cat === form.b_filtro) && q.every(p => N.norm(a.nome + ' ' + a.cat).includes(p)));
    return l.length ? l.map(linkArq).join('') : '<div class="sub" style="padding:12px 0">Nenhum arquivo encontrado.</div>';
  }
  SUBS.biblioteca = () => {
    if (!biblio) {
      if (biblioErro) { biblioErro = false; return voltar() + '<div class="card">Não consegui abrir a biblioteca. Ela precisa de internet.<div class="esp"></div>' + bt('ir', 'Tentar de novo', '', 'mais/biblioteca') + '</div>'; }
      carregarBiblio(); return voltar() + '<div class="carregando">Abrindo sua pasta do Drive…</div>';
    }
    const cats = biblio.categorias.map(c => [c, c]);
    return voltar() + '<div class="card"><h2>📁 Meus arquivos</h2><input data-busca type="search" placeholder="Buscar pelo nome" value="' + esc(busca) + '"><div class="esp"></div><select data-form="b_filtro" data-muda="filtrar">' + opcoes([['', 'Todas as categorias']].concat(cats), form.b_filtro || '') + '</select><div id="listaArq">' + listaArquivos() + '</div></div>' +
      '<div class="card"><h2>⬆️ Enviar arquivo</h2><label>Categoria</label><select data-form="b_cat">' + opcoes(cats, form.b_cat || biblio.categorias[0]) + '</select><label>Arquivo (até ' + biblio.limiteMb + ' MB)</label><input type="file" id="arqNovo"><div class="esp"></div>' + bt('enviar', 'Enviar', 'btn-grande btn-verde') +
      '<div class="esp"></div><div class="sub">Maior que ' + biblio.limiteMb + ' MB? Abra a pasta no Drive, entre na categoria e envie por lá (toque em +). Ele aparece aqui sozinho.</div><div class="esp"></div><a target="_blank" rel="noopener" href="' + esc(biblio.pasta) + '">Abrir a pasta no Drive</a></div>';
  };
  A.filtrar = v => { form.b_filtro = v; $('listaArq').innerHTML = listaArquivos(); };
  A.enviar = async (x, b) => {
    const f = $('arqNovo').files[0], cat = form.b_cat || biblio.categorias[0];
    if (!f) return toast('Escolha um arquivo.', true);
    if (f.size > biblio.limiteMb * 1048576) return toast('Este arquivo tem ' + N.fmt(Math.round(f.size / 104857.6) / 10) + ' MB. O limite é ' + biblio.limiteMb + ' MB: envie pela pasta do Drive.', true);
    b.textContent = 'Enviando…';
    const b64 = await new Promise((ok, ruim) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1] || ''); l.onerror = () => ruim(l.error); l.readAsDataURL(f); }).catch(() => null);
    if (!b64) { b.textContent = 'Enviar'; return toast('Não consegui ler o arquivo.', true); }
    const r = await pedir('enviarArquivo', { nome: f.name, tipo: f.type, categoria: cat, base64: b64 }, b, 240000);
    b.textContent = 'Enviar';
    if (r) { biblio = r; desenhar(); toast('Arquivo enviado ✅'); }
  };

  /* restrições de saúde */
  const CS = [['lesoes', 'Lesões e dores', 'Ex.: dor no ombro direito'], ['proibidos', 'Exercícios proibidos (um por linha)', 'Ex.: supino reto'], ['medicamentos', 'Medicamentos em uso', ''], ['liberacoes', 'Liberações médicas', 'Ex.: liberado para musculação em 01/2026']];
  SUBS.saude = () => {
    CS.forEach(c => { if (form['h_' + c[0]] == null) form['h_' + c[0]] = S.saude[c[0]] || ''; });
    return voltar() + (S.saude.semRestricoes ? '<div class="okCx">Você confirmou que não há restrições (' + N.brAno(S.saude.atualizado) + ').</div>' : '') +
      '<div class="card"><h2>🩺 Restrições de saúde</h2><div class="sub">Entram em todo pedido à IA. Um ciclo com exercício proibido não pode ser ativado. Fica na sua planilha, nunca no GitHub.</div>' + CS.map(c => '<label>' + c[1] + '</label><textarea data-form="h_' + c[0] + '" placeholder="' + c[2] + '"></textarea>').join('') + '<div class="sub">O bloqueio procura as palavras no nome do exercício. “Supino” bloqueia todos os supinos; “supino reto”, só o reto.</div><div class="esp"></div>' + bt('salvarSaude', 'Salvar', 'btn-grande btn-verde') + '<div class="esp"></div>' + bt('semRestricoes', 'Confirmo que não tenho restrições', 'btn-grande') + '</div>';
  };
  async function gravarSaude(s, b) {
    const r = await pedir('salvarSaude', { saude: s }, b); if (!r) return;
    CS.forEach(c => delete form['h_' + c[0]]); receber(r); desenhar();
    const ruim = S.treino ? N.proibidos(S.treino.conteudo, S.saude) : [];
    if (ruim.length) alert('Atenção: seu treino ATIVO tem exercício proibido:\n\n' + ruim.join('\n') + '\n\nEdite o protocolo para trocar.'); else toast('Salvo ✅');
  }
  A.salvarSaude = (p, b) => { const s = {}; CS.forEach(c => { s[c[0]] = (form['h_' + c[0]] || '').trim(); }); if (!Object.values(s).some(Boolean)) return toast('Está tudo vazio. Preencha ou use o botão de confirmação.', true); gravarSaude(s, b); };
  A.semRestricoes = (p, b) => { if (CS.some(c => (form['h_' + c[0]] || '').trim())) return toast('Há campos preenchidos. Apague-os antes de confirmar.', true); if (confirm('Confirma que não tem lesões, exercícios proibidos, medicamentos nem orientação médica a respeitar?')) gravarSaude({ semRestricoes: 'sim' }, b); };

  /* ajustes */
  SUBS.ajustes = () => {
    const n = Object.keys(fila).length, rec = ls.json('recusados', []), c = S.config;
    [['c_agua', c.metaAgua], ['c_cha', c.metaCha], ['c_desc', c.descanso]].forEach(x => { if (form[x[0]] == null) form[x[0]] = String(x[1]); });
    return voltar() + '<div class="card"><h2>🔄 Sincronização</h2><div>' + (n ? '📵 ' + n + ' registro(s) guardado(s) no aparelho, esperando internet.' : '✅ Tudo salvo na planilha.') + '</div>' + (n && erroRede ? '<div class="sub">' + esc(erroRede) + '</div>' : '') + (rec.length ? '<div class="erroCx" style="margin-top:8px">' + rec.length + ' registro(s) recusado(s). Eles estão na cópia abaixo.</div>' : '') + '<div class="esp"></div>' + bt('sincAgora', 'Sincronizar agora') + '</div>' +
      '<div class="card"><h2>🎯 Metas</h2><label>Água por dia (ml)</label><input data-form="c_agua" inputmode="numeric"><label>Chá por dia (ml)</label><input data-form="c_cha" inputmode="numeric"><label>Descanso padrão (segundos)</label><input data-form="c_desc" inputmode="numeric"><div class="esp"></div>' + bt('salvarConfig', 'Salvar metas', 'btn-verde') + '</div>' +
      '<div class="card"><h2>💾 Cópia dos dados</h2><div class="sub">Baixa um arquivo com o que está neste aparelho (registros recentes e protocolos). O histórico completo fica na planilha.</div><div class="esp"></div>' + bt('copia', 'Baixar cópia') + '</div>' +
      '<div class="card"><h2>🔑 Chave</h2><div class="sub">Para trocar: no computador, abra a planilha, menu <b>App Treino → Gerar chave de acesso</b>. A antiga para de funcionar e o app pede a nova.</div><div class="sub" style="margin-top:8px">Outro aparelho: abra o app nele e cole a mesma chave.</div><div class="esp"></div>' + bt('esquecer', 'Remover a chave deste aparelho') + '</div>';
  };
  A.sincAgora = async (p, b) => { b.disabled = true; b.textContent = 'Sincronizando…'; await atualizar(); desenhar(); if (S) toast(Object.keys(fila).length ? (erroRede || 'Ainda há registros por enviar.') : 'Tudo sincronizado ✅', !!Object.keys(fila).length); };
  A.salvarConfig = async (p, b) => { const c = { metaAgua: N.numero(form.c_agua), metaCha: N.numero(form.c_cha), descanso: N.numero(form.c_desc) }; if (Object.values(c).some(v => !(v > 0))) return toast('Use números maiores que zero.', true); const r = await pedirEstado('salvarConfig', { config: c }, b); if (r) { ls.del('descanso'); toast('Metas salvas ✅'); } };
  A.copia = () => {
    const f = new File([JSON.stringify({ feitaEm: new Date().toISOString(), base: base, porEnviar: fila, recusados: ls.json('recusados', []) }, null, 1)], 'copia-treino-' + S.hoje + '.json', { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  A.esquecer = () => {
    const n = Object.keys(fila).length;
    if (n) return toast('Há ' + n + ' registro(s) por enviar. Sincronize antes.', true);
    if (confirm('Remover a chave e a cópia dos dados deste aparelho? A planilha não muda.')) { ls.del('chave'); ls.del('base'); base = null; S = null; biblio = null; pedirChave(); }
  };

  /* ---------- relógio e volta ao app ---------- */
  function tic() {
    document.querySelectorAll('[data-desde]').forEach(el => { el.textContent = hms(Date.now() - Number(el.dataset.desde)); });
    dMostrar();
  }
  setInterval(tic, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S) { if (S.hoje !== N.hoje()) { derivar(); redesenharSePuder(); } atualizar(); } });
  window.addEventListener('online', () => sincronizar());

  /* ---------- início ---------- */
  if (!TESTE) try { localStorage.removeItem('treino_senha'); localStorage.removeItem('treino_cache'); } catch (e) { /* sobras da versão antiga */ }
  if (lerChave()) {
    derivar(); desenhar();
    atualizar().then(() => {
      if (S || !lerChave()) return;
      $('conteudo').innerHTML = '<div class="card">Não consegui buscar seus dados. ' + esc(erroRede) + '<div class="esp"></div><button id="btDeNovo" class="btn-grande btn-verde">Tentar de novo</button></div>';
      $('btDeNovo').onclick = () => location.reload();
    });
  } else pedirChave();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* opcional */ }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
