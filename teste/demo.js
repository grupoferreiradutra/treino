// Gerado por testes/gerar-teste.sh: demonstração com dados inventados, só no aparelho.
(function () {
// Imita as partes do Google que o servidor usa (planilha, Drive, propriedades), para testar o Codigo.gs de verdade.
// memoria: { ler(), gravar(texto) } guarda tudo entre aberturas (usado na demonstração).
function criarGoogleFalso(memoria) {
  let D = { abas: {}, props: {}, arqs: [], n: 1 };
  const vai = (k, v) => v && v.$d != null ? new Date(v.$d) : v;
  if (memoria && memoria.ler()) D = JSON.parse(memoria.ler(), vai);
  const salvar = () => { if (memoria) memoria.gravar(JSON.stringify(D, function (k, v) { return this[k] instanceof Date ? { $d: this[k].getTime() } : v; })); };
  // A planilha real converte textos como "8-12" e "10/12" em data ou número, se a célula não for "texto".
  function converte(v, fmt) {
    if (typeof v !== 'string' || fmt === '@') return v;
    if (/^=/.test(v)) return '#FORMULA!';
    if (/^\d+([.,]\d+)?$/.test(v)) return Number(v.replace(',', '.'));
    if (/^\d{1,2}[\/-]\d{1,2}([\/-]\d{2,4})?$/.test(v)) return new Date(2026, 0, 1);
    return v;
  }
  function Aba(nome) {
    const a = D.abas[nome], ultima = () => { let n = a.l.length; while (n && a.l[n - 1].every(v => v === '')) n--; return n; };
    const cel = (r, c) => { while (a.l.length < r) a.l.push([]); const l = a.l[r - 1]; while (l.length < c) l.push(''); return l; };
    const larg = () => Math.max(1, ...a.l.map(l => l.length));
    return {
      getLastRow: ultima, getMaxRows: () => a.max, getMaxColumns: () => 26, setFrozenRows() {}, insertRowsAfter(x, n) { a.max += n; }, insertColumnsAfter() {},
      deleteRow(n) { a.l.splice(n - 1, 1); (a.f || []).splice(n - 1, 1); salvar(); },
      getDataRange: () => ({ getValues: () => { const w = larg(); return a.l.slice(0, ultima()).map(l => { const x = l.slice(); while (x.length < w) x.push(''); return x; }); } }),
      getRange(r, c, nr, nc) {
        if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > a.max) throw new Error('Intervalo fora da planilha: ' + [r, c, nr, nc]);
        a.f = a.f || [];
        return {
          setNumberFormat(f) { for (let i = 0; i < nr; i++) { while (a.f.length < r + i) a.f.push([]); for (let j = 0; j < nc; j++) a.f[r + i - 1][c + j - 1] = f; } return this; },
          setValues(v) { if (v.length !== nr || v.some(l => l.length !== nc)) throw new Error('Tamanho errado em setValues'); v.forEach((l, i) => l.forEach((x, j) => { if (typeof x === 'string' && x.length > 50000) throw new Error('Célula com mais de 50 mil letras'); cel(r + i, c + j)[c + j - 1] = converte(x == null ? '' : x, (a.f[r + i - 1] || [])[c + j - 1]); })); salvar(); return this; },
        };
      },
    };
  }
  const ss = {
    getSheetByName: n => D.abas[n] ? Aba(n) : null, getSheets: () => Object.keys(D.abas),
    insertSheet(n) { D.abas[n] = { l: [], max: 1000 }; return Aba(n); },
  };
  const iter = l => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const Arq = a => ({ getId: () => a.id, getName: () => a.nome, getSize: () => a.tam, getLastUpdated: () => new Date(a.em), getUrl: () => 'https://drive.google.com/file/d/' + a.id + '/view' });
  const Pasta = p => ({
    getId: () => p.id, isTrashed: () => false, getUrl: () => 'https://drive.google.com/drive/folders/' + p.id,
    createFolder(n) { const x = { id: 'p' + D.n++, nome: n, pai: p.id, pasta: true }; D.arqs.push(x); salvar(); return Pasta(x); },
    getFoldersByName: n => iter(D.arqs.filter(x => x.pasta && x.pai === p.id && x.nome === n).map(Pasta)),
    getFiles: () => iter(D.arqs.filter(x => !x.pasta && x.pai === p.id).map(Arq)),
    getFilesByName: n => iter(D.arqs.filter(x => !x.pasta && x.pai === p.id && x.nome === n).map(Arq)),
    createFile(b) { const x = { id: 'a' + D.n++, nome: b.nome, tam: b.bytes.length, pai: p.id, em: Date.now() }; D.arqs.push(x); salvar(); return Arq(x); },
  });
  const props = { getProperty: k => k in D.props ? D.props[k] : null, setProperty(k, v) { D.props[k] = v; salvar(); } };
  return {
    D, SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => props },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ texto: t, setMimeType() { return this; } }) },
    HtmlService: {},
    DriveApp: { createFolder: n => Pasta({ id: 'raiz' }).createFolder(n), getFolderById(id) { const p = D.arqs.find(x => x.id === id); if (!p) throw new Error('não existe'); return Pasta(p); } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 },
      computeDigest(x, t) { const r = []; for (let i = 0; i < 32; i++) { let h = 2166136261 ^ i; for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; r.push(((h >>> 0) % 256) - 128); } return r; },
      getUuid: () => Array.from({ length: 4 }, () => Math.random().toString(16).slice(2)).join('-'),
      formatDate(d, f, p) { const x = {}; new Intl.DateTimeFormat('en-GB', { timeZone: f, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach(q => { x[q.type] = q.value; }); return p.replace('yyyy', x.year).replace('MM', x.month).replace('dd', x.day).replace('HH', x.hour).replace('mm', x.minute); },
      parseDate: d => new Date(d + 'T00:00:00-03:00'),
      base64Decode: b => ({ length: Math.floor(b.replace(/=+$/, '').length * 3 / 4) }),
      newBlob: (bytes, tipo, nome) => ({ bytes, tipo, nome }),
    },
  };
}
// Planilha inventada, no mesmo desenho da planilha real.
function planilhaInventada(G) {
  const poe = (n, l) => { G.D.abas[n] = { l: l, max: 1000 }; };
  poe('Treinos', [['Treino', 'Grupo muscular', 'Ordem', 'Exercício', 'Observação', 'Vídeo (link)'], ['Treino 1', 'Exemplo A', 1, 'Exercício Alfa', 'Observação de teste', ''], ['Treino 1', 'Exemplo A', 2, 'Exercício Beta', '', ''], ['Treino 2', 'Exemplo B', 2, 'Exercício Delta', '', ''], ['Treino 2', 'Exemplo B', 1, 'Exercício Gama', '', '']]);
  poe('Orientações', [['Orientação'], ['Orientação de teste.']]);
  poe('Dieta', [['Refeição', 'Opção', 'O que comer', 'Observação'], ['Dica', '—', 'Dica de teste', ''], ['Refeição 1', 'A', 'Comida de teste A', ''], ['Refeição 1', 'B', 'Comida de teste B', 'obs B'], ['Refeição 2', 'A', 'Comida de teste C', '']]);
  poe('Sessões', [['Data', 'Treino', 'Entrada', 'Saída', 'Duração (min)', 'Observação']]);
  poe('Cardio', [['Data', 'Tipo', 'Início', 'Fim', 'Minutos', 'Observação']]);
  poe('Dieta feita', [['Data', 'Refeição', 'Opção', 'Hora']]);
  poe('Água', [['Data', 'Água (ml)', 'Chá (ml)']]);
  poe('Medidas', [['Data', 'Peso (kg)', 'Cintura (cm)', 'Abdômen (cm)', 'Peito (cm)', 'Braço (cm)', 'Coxa (cm)', 'Quadril (cm)', 'Panturrilha (cm)', 'Observação']]);
  poe('Config', [['Parâmetro', '', ''], ['Senha do app', 'nao-pode-vazar', ''], ['Início do protocolo', '', ''], ['Semanas do protocolo', 4, ''], ['Meta de água (ml)', 3000, ''], ['Meta de chá (ml)', 500, ''], ['Descanso padrão (s)', 60, '']]);
}
if (typeof module !== 'undefined') module.exports = { criarGoogleFalso, planilhaInventada };
// Servidor do app Treino e Dieta. Fica no Apps Script da planilha (Extensões > Apps Script).
// Não contém senha nem dado pessoal: a chave fica guardada, embaralhada, nas propriedades do script.

const VERSAO = 1;
const FUSO = 'America/Sao_Paulo';
const CATEGORIAS = ['Protocolos', 'Periodização', 'Exercícios', 'Dieta', 'Exames', 'Artigos'];
const LIMITE_MB = 15;
const TAM_CELULA = 45000; // o Google aceita até 50 mil letras por célula

// Abas de registro: [campo no app, título da coluna, tipo]. d = dia, h = dia e hora, n = número, t = texto
const ABAS = {
  sessoes: { aba: 'Sessões', campos: [['dia', 'Data', 'd'], ['treino', 'Treino', 't'], ['entrada', 'Entrada', 'h'], ['saida', 'Saída', 'h'], ['min', 'Duração (min)', 'n'], ['obs', 'Observação', 't']] },
  cardios: { aba: 'Cardio', campos: [['dia', 'Data', 'd'], ['tipo', 'Tipo', 't'], ['inicio', 'Início', 'h'], ['fim', 'Fim', 'h'], ['min', 'Minutos', 'n'], ['obs', 'Observação', 't']] },
  dieta: { aba: 'Dieta feita', dias: 180, campos: [['dia', 'Data', 'd'], ['refeicao', 'Refeição', 't'], ['opcao', 'Opção', 't'], ['hora', 'Hora', 't'], ['situacao', 'Situação', 't'], ['obs', 'O que comi', 't']] },
  agua: { aba: 'Água', dias: 180, campos: [['dia', 'Data', 'd'], ['agua', 'Água (ml)', 'n'], ['cha', 'Chá (ml)', 'n']] },
  medidas: { aba: 'Medidas', campos: [['dia', 'Data', 'd'], ['peso', 'Peso (kg)', 'n'], ['cintura', 'Cintura (cm)', 'n'], ['abdomen', 'Abdômen (cm)', 'n'], ['peito', 'Peito (cm)', 'n'], ['braco', 'Braço (cm)', 'n'], ['coxa', 'Coxa (cm)', 'n'], ['quadril', 'Quadril (cm)', 'n'], ['panturrilha', 'Panturrilha (cm)', 'n'], ['obs', 'Observação', 't']] },
  series: { aba: 'Séries', dias: 180, campos: [['dia', 'Data', 'd'], ['treino', 'Treino', 't'], ['exercicio', 'Exercício', 't'], ['serie', 'Série', 'n'], ['carga', 'Carga (kg)', 'n'], ['reps', 'Repetições', 'n'], ['rir', 'RIR', 'n'], ['obs', 'Observação', 't']] },
};
const FIXOS = [['id', 'ID', 't'], ['at', 'Atualizado', 'n']];
const PROT = { aba: 'Protocolos', campos: [['id', 'ID', 't'], ['tipo', 'Tipo', 't'], ['nome', 'Nome', 't'], ['situacao', 'Situação', 't'], ['inicio', 'Início', 'd'], ['fim', 'Fim', 'd'], ['semanas', 'Semanas', 'n'], ['criado', 'Criado em', 'd'], ['origem', 'Origem', 't'], ['c1', 'Conteúdo 1', 't'], ['c2', 'Conteúdo 2', 't'], ['c3', 'Conteúdo 3', 't'], ['c4', 'Conteúdo 4', 't']] };
const SAUDE = ['lesoes', 'proibidos', 'medicamentos', 'liberacoes', 'semRestricoes', 'atualizado'];
const METAS = { metaAgua: ['Meta de água (ml)', 4000], metaCha: ['Meta de chá (ml)', 1000], descanso: ['Descanso padrão (s)', 90] };
const FORMATO = { d: 'dd/mm/yyyy', h: 'dd/mm/yyyy hh:mm', n: 'General', t: '@' };

/* ---------- entrada ---------- */
function doGet() { return ContentService.createTextOutput('Servidor do app de treino funcionando.'); }

function doPost(e) {
  let r;
  try {
    const p = JSON.parse(e.postData.contents);
    if (!chaveOk_(p.chave)) throw new Error('Chave inválida.');
    r = { ok: true, dados: executar_(p) };
  } catch (err) {
    r = { ok: false, erro: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function executar_(p) {
  if (p.acao === 'estado') return estado_();
  if (p.acao === 'arquivos') return arquivos_();
  const acoes = {
    gravar: () => gravar_(p.registros || []),
    salvarProtocolo: () => { salvarProtocolo_(p.protocolo); return estado_(); },
    ativar: () => { ativar_(p.id, p.inicio); return estado_(); },
    encerrar: () => { encerrar_(p.id); return estado_(); },
    apagarRascunho: () => { apagarRascunho_(p.id); return estado_(); },
    salvarSaude: () => { salvarSaude_(p.saude || {}); return estado_(); },
    salvarConfig: () => { salvarConfig_(p.config || {}); return estado_(); },
    enviarArquivo: () => enviarArquivo_(p),
  };
  if (!acoes[p.acao]) throw new Error('Ação desconhecida: ' + p.acao);
  return comTrava_(acoes[p.acao]);
}

// Uma gravação por vez, para nada se misturar.
function comTrava_(fn) {
  const t = LockService.getScriptLock();
  t.waitLock(25000);
  try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { t.releaseLock(); }
}

/* ---------- chave ---------- */
const limpaChave_ = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function embaralha_(c) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, limpaChave_(c)).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}
function chaveOk_(c) {
  const h = PropertiesService.getScriptProperties().getProperty('CHAVE');
  if (!h) throw new Error('Servidor ainda sem chave. Na planilha, use o menu App Treino > Gerar chave de acesso.');
  return !!limpaChave_(c) && embaralha_(c) === h;
}
function novaChave_() {
  const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ123456789'; // sem I, L, O e 0, que confundem
  const acaso = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
  return acaso.map(b => letras[(b + 256) % 32]).join('').match(/.{4}/g).join('-');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('App Treino').addItem('🔑 Gerar chave de acesso', 'gerarChave').addToUi();
}
function gerarChave() {
  const ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties();
  if (props.getProperty('CHAVE')) {
    const r = ui.alert('Trocar a chave?', 'A chave atual para de funcionar em todos os aparelhos. Seus dados não mudam.', ui.ButtonSet.OK_CANCEL);
    if (r !== ui.Button.OK) return;
  }
  comTrava_(preparar_);
  pasta_();
  const c = novaChave_();
  props.setProperty('CHAVE', embaralha_(c));
  const html = '<div style="font:16px sans-serif"><p>Cole esta chave no app. Ela <b>só aparece agora</b>; se perder, gere outra.</p>' +
    '<textarea id="c" readonly style="width:100%;height:60px;font:16px monospace">' + c + '</textarea>' +
    '<p><button style="font-size:16px;padding:10px 16px" onclick="document.getElementById(\'c\').select();document.execCommand(\'copy\');this.textContent=\'Copiada!\'">Copiar chave</button></p></div>';
  ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(440).setHeight(250), 'Chave de acesso');
}

/* ---------- planilha ---------- */
const ehData_ = v => Object.prototype.toString.call(v) === '[object Date]';
const hoje_ = () => Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd');
const paraData_ = dia => Utilities.parseDate(dia, FUSO, 'yyyy-MM-dd');
function somaDias_(dia, n) {
  const p = dia.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
}

function deCelula_(v, tipo, dia) {
  if (v === '' || v == null) return tipo === 't' ? '' : null;
  if (tipo === 'd') {
    if (ehData_(v)) return Utilities.formatDate(v, FUSO, 'yyyy-MM-dd');
    const s = String(v).trim(), br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (br) return br[3] + '-' + br[2].padStart(2, '0') + '-' + br[1].padStart(2, '0');
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  }
  if (tipo === 'h') {
    if (ehData_(v) && v.getFullYear() > 1950) return v.getTime();
    const hm = ehData_(v) ? Utilities.formatDate(v, FUSO, 'HH:mm') : (String(v).match(/\d{1,2}:\d{2}/) || [])[0];
    if (!hm || !dia) return null;
    const p = hm.split(':').map(Number);
    return paraData_(dia).getTime() + (p[0] * 60 + p[1]) * 60000;
  }
  if (tipo === 'n') { const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
  if (ehData_(v)) return Utilities.formatDate(v, FUSO, v.getFullYear() > 1950 ? 'dd/MM/yyyy' : 'HH:mm');
  return String(v);
}
function paraCelula_(v, tipo) {
  if (v === '' || v == null) return '';
  if (tipo === 'd') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? paraData_(v) : '';
  if (tipo === 'h') return isNaN(Number(v)) ? '' : new Date(Number(v));
  if (tipo === 'n') { const n = Number(String(v).replace(',', '.')); return isNaN(n) ? '' : n; }
  return String(v).replace(/^=/, ' ='); // nunca vira fórmula
}

// Abre a aba (cria se faltar) e completa as colunas que faltam, sem mexer nas que existem.
function abrir_(def, fixos) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), campos = def.campos.concat(fixos || []);
  let sh = ss.getSheetByName(def.aba);
  if (!sh) { sh = ss.insertSheet(def.aba, ss.getSheets().length); sh.setFrozenRows(1); }
  let dados = sh.getLastRow() ? sh.getDataRange().getValues() : [[]];
  const cab = dados[0].map(String);
  while (cab.length && !cab[cab.length - 1]) cab.pop();
  const faltam = campos.map(c => c[1]).filter(t => cab.indexOf(t) < 0);
  if (faltam.length) {
    const sobra = cab.length + faltam.length - sh.getMaxColumns();
    if (sobra > 0) sh.insertColumnsAfter(sh.getMaxColumns(), sobra);
    sh.getRange(1, cab.length + 1, 1, faltam.length).setValues([faltam]);
    faltam.forEach(t => cab.push(t));
  }
  dados = dados.slice(1).map(l => { l = l.slice(0, cab.length); while (l.length < cab.length) l.push(''); return l; });
  return { sh: sh, campos: campos.map(c => ({ campo: c[0], tipo: c[2], i: cab.indexOf(c[1]) })), dados: dados, largura: cab.length };
}
function linhaParaObj_(a, l) {
  const o = {};
  a.campos.forEach(c => { o[c.campo] = deCelula_(l[c.i], c.tipo, o.dia); });
  return o;
}
function objParaLinha_(a, o, velha) {
  const l = velha ? velha.slice() : new Array(a.largura).fill('');
  a.campos.forEach(c => { l[c.i] = paraCelula_(o[c.campo], c.tipo); });
  return l;
}
function escrever_(a, linha, linhas) {
  if (!linhas.length) return;
  const falta = linha + linhas.length - 1 - a.sh.getMaxRows();
  if (falta > 0) a.sh.insertRowsAfter(a.sh.getMaxRows(), falta);
  const fmt = new Array(a.largura).fill('General');
  a.campos.forEach(c => { fmt[c.i] = c.campo === 'at' ? '0' : FORMATO[c.tipo]; });
  a.campos.forEach(c => a.sh.getRange(linha, c.i + 1, linhas.length, 1).setNumberFormat(fmt[c.i])); // formato antes, senão "8-12" vira data
  a.sh.getRange(linha, 1, linhas.length, a.largura).setValues(linhas);
}
const vazia_ = l => l.every(v => v === '' || v == null);

/* ---------- registros diários ---------- */
function semAcento_(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
// Linha digitada à mão na planilha não tem ID: usa o mesmo que o app usaria, para não duplicar.
function idDe_(t, o) {
  if (o.id) return o.id;
  if (t === 'agua') return 'a|' + o.dia;
  if (t === 'medidas') return 'm|' + o.dia;
  if (t === 'dieta') return 'd|' + o.dia + '|' + o.refeicao;
  if (t === 'series') return 'r|' + o.dia + '|' + o.treino + '|' + semAcento_(o.exercicio) + '|' + o.serie;
  return t[0] + '|' + (o.entrada || o.inicio || o.dia);
}
function lerRegistros_(t) {
  const def = ABAS[t], a = abrir_(def, FIXOS), desde = def.dias ? somaDias_(hoje_(), -def.dias) : '';
  return a.dados.filter(l => !vazia_(l)).map(l => linhaParaObj_(a, l)).filter(o => o.dia && o.dia >= desde).map(o => {
    o.id = idDe_(t, o); if (!o.at) o.at = 0;
    if (t === 'dieta' && !o.situacao) o.situacao = 'feita';
    return o;
  });
}
// Cada registro tem um ID único: mandar duas vezes grava uma vez só.
function gravar_(regs) {
  const porAba = {}, recusados = [];
  regs.forEach(r => {
    if (!r || !ABAS[r.t] || !r.id || !/^\d{4}-\d{2}-\d{2}$/.test(r.dia || '')) recusados.push(r && r.id);
    else (porAba[r.t] = porAba[r.t] || {})[r.id] = r;
  });
  Object.keys(porAba).forEach(t => {
    const a = abrir_(ABAS[t], FIXOS), onde = {}, novas = [], apagar = [];
    a.dados.forEach((l, i) => { if (!vazia_(l)) { const o = linhaParaObj_(a, l), id = idDe_(t, o); if (!(id in onde)) onde[id] = { i: i, at: o.at || 0 }; } });
    Object.keys(porAba[t]).forEach(id => {
      const r = porAba[t][id], v = onde[id];
      if (!v) { if (!r.x) novas.push(objParaLinha_(a, r)); return; }
      if (v.at > r.at) return; // a planilha já tem algo mais novo
      if (r.x) apagar.push(v.i + 2); else escrever_(a, v.i + 2, [objParaLinha_(a, r, a.dados[v.i])]);
    });
    escrever_(a, a.sh.getLastRow() + 1, novas);
    apagar.sort((x, y) => y - x).forEach(n => a.sh.deleteRow(n));
  });
  // Primeiro treino ou refeição do protocolo ativo marca o início dele.
  const mudou = marcarInicio_('treino', porAba.sessoes) | marcarInicio_('dieta', porAba.dieta);
  return { recusados: recusados, estado: mudou ? estado_() : null };
}
function marcarInicio_(tipo, regs) {
  const dias = Object.keys(regs || {}).filter(k => !regs[k].x).map(k => regs[k].dia).sort();
  if (!dias.length) return false;
  const a = abrir_(PROT);
  return a.dados.some((l, i) => {
    const o = linhaParaObj_(a, l);
    if (o.tipo !== tipo || o.situacao !== 'ativo' || o.inicio) return false;
    o.inicio = dias[0]; o.fim = fim_(o);
    escrever_(a, i + 2, [objParaLinha_(a, o, l)]);
    return true;
  });
}

/* ---------- estado ---------- */
function estado_() {
  if (!PropertiesService.getScriptProperties().getProperty('PREPARADO')) preparar_();
  const r = { versao: VERSAO, agora: Date.now(), config: lerConfig_(), saude: lerSaude_(), protocolos: lerProtocolos_(), registros: {} };
  Object.keys(ABAS).forEach(t => { r.registros[t] = lerRegistros_(t); });
  return r;
}

/* ---------- metas (aba Config) ---------- */
function linhasConfig_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Config');
  return { sh: sh, dados: sh && sh.getLastRow() ? sh.getDataRange().getValues() : [] };
}
function valorConfig_(nome) { const l = linhasConfig_().dados.filter(x => x[0] === nome)[0]; return l ? l[1] : ''; }
function lerConfig_() {
  const c = {};
  Object.keys(METAS).forEach(k => { c[k] = Number(valorConfig_(METAS[k][0])) || METAS[k][1]; });
  return c;
}
function salvarConfig_(novo) {
  Object.keys(METAS).forEach(k => {
    const v = Number(novo[k]);
    if (!(v > 0)) return;
    const c = linhasConfig_(), sh = c.sh || SpreadsheetApp.getActiveSpreadsheet().insertSheet('Config');
    const i = c.dados.map(l => l[0]).indexOf(METAS[k][0]);
    if (i >= 0) sh.getRange(i + 1, 2, 1, 1).setValues([[v]]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 2).setValues([[METAS[k][0], v]]);
  });
}

/* ---------- restrições de saúde ---------- */
function abaSaude_() {
  return { aba: 'Saúde', campos: [['campo', 'Campo', 't'], ['valor', 'Valor', 't']] };
}
function lerSaude_() {
  const a = abrir_(abaSaude_()), s = {};
  SAUDE.forEach(k => { s[k] = ''; });
  a.dados.forEach(l => { const o = linhaParaObj_(a, l); if (SAUDE.indexOf(o.campo) >= 0) s[o.campo] = o.valor; });
  return s;
}
function salvarSaude_(novo) {
  const a = abrir_(abaSaude_());
  novo.atualizado = hoje_();
  if (novo.lesoes || novo.proibidos || novo.medicamentos || novo.liberacoes) novo.semRestricoes = '';
  escrever_(a, 2, SAUDE.map(k => objParaLinha_(a, { campo: k, valor: novo[k] || '' })));
}
const saudePreenchida_ = s => !!(s.lesoes || s.proibidos || s.medicamentos || s.liberacoes || s.semRestricoes);

// Um exercício é proibido quando o nome contém todas as palavras do termo proibido.
function palavras_(s) {
  return semAcento_(s).split(' ').filter(p => p && ['de', 'da', 'do', 'com', 'na', 'no', 'em', 'a', 'o', 'e'].indexOf(p) < 0)
    .map(p => p.length < 4 ? p : p.replace(/oes$/, 'ao').replace(/([rz])es$/, '$1').replace(/s$/, ''));
}
function proibidosNo_(conteudo, saude) {
  const termos = String(saude.proibidos || '').split(/[\n;,]+/).map(t => t.trim()).filter(t => palavras_(t).length), r = [];
  (conteudo.dias || []).forEach(d => (d.exercicios || []).forEach(e => {
    const p = palavras_(e.nome);
    termos.forEach(t => { if (palavras_(t).every(x => p.indexOf(x) >= 0)) r.push(d.nome + ': ' + e.nome + ' (proibido: ' + t + ')'); });
  }));
  return r;
}

/* ---------- protocolos ---------- */
function lerProtocolos_() {
  const a = abrir_(PROT);
  return a.dados.map((l, i) => {
    const o = linhaParaObj_(a, l);
    if (!o.id) return null;
    try { o.conteudo = JSON.parse([o.c1, o.c2, o.c3, o.c4].map(t => t.replace(/^§/, '')).join('')); } catch (e) { o.conteudo = {}; o.erro = 'Conteúdo danificado na planilha.'; }
    delete o.c1; delete o.c2; delete o.c3; delete o.c4;
    return o;
  }).filter(Boolean);
}
const fim_ = p => p.inicio && p.semanas ? somaDias_(p.inicio, p.semanas * 7 - 1) : null;
function protocolo_(id) {
  const p = lerProtocolos_().filter(x => x.id === id)[0];
  if (!p) throw new Error('Protocolo não encontrado.');
  return p;
}
function gravarProtocolo_(p) {
  const a = abrir_(PROT), txt = JSON.stringify(p.conteudo);
  if (txt.length > TAM_CELULA * 4) throw new Error('Protocolo grande demais para salvar.');
  const o = Object.assign({}, p);
  [0, 1, 2, 3].forEach(i => { const t = txt.slice(i * TAM_CELULA, (i + 1) * TAM_CELULA); o['c' + (i + 1)] = t && '§' + t; }); // § evita que um pedaço comece com "=" e vire fórmula
  let i = -1;
  a.dados.forEach((l, n) => { if (linhaParaObj_(a, l).id === p.id) i = n; });
  escrever_(a, i < 0 ? a.sh.getLastRow() + 1 : i + 2, [objParaLinha_(a, o)]);
}
function salvarProtocolo_(p) {
  if (!p || !p.id || ['treino', 'dieta'].indexOf(p.tipo) < 0 || !p.conteudo) throw new Error('Protocolo incompleto.');
  if (!String(p.nome || '').trim()) throw new Error('Dê um nome ao protocolo.');
  const velho = lerProtocolos_().filter(x => x.id === p.id)[0];
  if (velho && velho.situacao === 'encerrado') throw new Error('Protocolo encerrado não pode ser alterado. Faça uma cópia.');
  if (velho && velho.situacao === 'ativo') exigirPermitido_(p.conteudo, lerSaude_());
  const novo = { id: p.id, tipo: p.tipo, nome: String(p.nome).trim(), semanas: Number(p.semanas) || null, origem: p.origem || 'app', conteudo: p.conteudo,
    situacao: velho ? velho.situacao : 'rascunho', inicio: velho ? velho.inicio : null, criado: velho ? velho.criado : hoje_() };
  novo.fim = fim_(novo);
  gravarProtocolo_(novo);
}
function exigirPermitido_(conteudo, saude) {
  const ruins = proibidosNo_(conteudo, saude);
  if (ruins.length) throw new Error('Bloqueado: há exercício proibido. ' + ruins.join('; '));
}
// Troca tudo numa gravação só: nunca ficam dois ativos do mesmo tipo.
function mudarSituacoes_(muda) {
  const a = abrir_(PROT);
  if (!a.dados.length) return;
  escrever_(a, 2, a.dados.map(l => {
    if (vazia_(l)) return l;
    const o = linhaParaObj_(a, l), m = muda(o);
    return m ? objParaLinha_(a, Object.assign(o, m), l) : l;
  }));
}
function ativar_(id, inicio) {
  const p = protocolo_(id), saude = lerSaude_();
  if (p.erro) throw new Error(p.erro);
  if (!saudePreenchida_(saude)) throw new Error('Preencha as restrições de saúde (ou confirme que não há) antes de ativar.');
  exigirPermitido_(p.conteudo, saude);
  const ini = /^\d{4}-\d{2}-\d{2}$/.test(inicio || '') ? inicio : hoje_();
  mudarSituacoes_(o => {
    if (o.id === id) return { situacao: 'ativo', inicio: ini, fim: fim_({ inicio: ini, semanas: o.semanas }) };
    if (o.tipo === p.tipo && o.situacao === 'ativo') return { situacao: 'encerrado', fim: hoje_() };
    return null;
  });
}
function encerrar_(id) { mudarSituacoes_(o => o.id === id && o.situacao === 'ativo' ? { situacao: 'encerrado', fim: hoje_() } : null); }
function apagarRascunho_(id) {
  if (protocolo_(id).situacao !== 'rascunho') throw new Error('Só rascunho pode ser apagado.');
  const a = abrir_(PROT);
  for (let i = a.dados.length - 1; i >= 0; i--) if (linhaParaObj_(a, a.dados[i]).id === id) a.sh.deleteRow(i + 2);
}

/* ---------- primeira vez: cria abas e traz o protocolo que já estava na planilha ---------- */
function preparar_() {
  const props = PropertiesService.getScriptProperties();
  Object.keys(ABAS).forEach(t => abrir_(ABAS[t], FIXOS));
  abrir_(PROT); abrir_(abaSaude_());
  if (props.getProperty('PREPARADO')) return;
  if (!lerProtocolos_().length) {
    const ini = deCelula_(valorConfig_('Início do protocolo'), 'd'), semanas = Number(valorConfig_('Semanas do protocolo')) || null;
    const base = { situacao: 'ativo', inicio: ini, semanas: semanas, criado: hoje_(), origem: 'planilha' };
    base.fim = fim_(base);
    const orient = tabela_('Orientações').map(l => l[0]).filter(Boolean);
    const treino = conteudoTreino_(tabela_('Treinos'), orient), dieta = conteudoDieta_(tabela_('Dieta'));
    if (treino.dias.length) gravarProtocolo_(Object.assign({ id: 'planilha-treino', tipo: 'treino', nome: 'Treino da planilha', conteudo: treino }, base));
    if (dieta.refeicoes.length) gravarProtocolo_(Object.assign({ id: 'planilha-dieta', tipo: 'dieta', nome: 'Dieta da planilha', conteudo: dieta }, base));
  }
  props.setProperty('PREPARADO', 'sim');
}
function tabela_(nome) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  return sh && sh.getLastRow() > 1 ? sh.getDataRange().getValues().slice(1).map(l => l.map(v => deCelula_(v, 't'))) : [];
}
function conteudoTreino_(linhas, orientacoes) { // Treino | Grupo | Ordem | Exercício | Observação | Vídeo
  const dias = [];
  linhas.filter(l => l[0] && l[3]).forEach(l => {
    let d = dias.filter(x => x.nome === l[0])[0];
    if (!d) dias.push(d = { nome: l[0], grupo: l[1], exercicios: [] });
    d.exercicios.push({ ordem: Number(l[2]) || 999, nome: l[3], obs: l[4] || '', video: l[5] || '' });
  });
  dias.forEach(d => { d.exercicios.sort((a, b) => a.ordem - b.ordem); d.exercicios.forEach(e => { delete e.ordem; }); });
  return { orientacoes: orientacoes, dias: dias };
}
function conteudoDieta_(linhas) { // Refeição | Opção | O que comer | Observação
  const refeicoes = [], orientacoes = [];
  linhas.filter(l => l[0]).forEach(l => {
    if (!l[1] || l[1] === '—') { orientacoes.push(l[0] + ': ' + l[2] + (l[3] ? ' (' + l[3] + ')' : '')); return; }
    let r = refeicoes.filter(x => x.nome === l[0])[0];
    if (!r) refeicoes.push(r = { nome: l[0], opcoes: [] });
    r.opcoes.push({ nome: l[1], obs: l[3] || '', alimentos: [{ alimento: l[2] }] });
  });
  return { orientacoes: orientacoes, refeicoes: refeicoes };
}

/* ---------- biblioteca (pasta privada no Drive) ---------- */
function pasta_() {
  const props = PropertiesService.getScriptProperties(), id = props.getProperty('PASTA');
  if (id) { try { const p = DriveApp.getFolderById(id); if (!p.isTrashed()) return p; } catch (e) { /* foi apagada: cria outra */ } }
  const nova = DriveApp.createFolder('App Treino - Biblioteca');
  CATEGORIAS.forEach(c => nova.createFolder(c));
  props.setProperty('PASTA', nova.getId());
  return nova;
}
function subpasta_(cat) {
  const p = pasta_(), it = p.getFoldersByName(cat);
  return it.hasNext() ? it.next() : p.createFolder(cat);
}
const arquivo_ = (f, cat) => ({ id: f.getId(), nome: f.getName(), cat: cat, tam: f.getSize(), dia: Utilities.formatDate(f.getLastUpdated(), FUSO, 'yyyy-MM-dd'), url: f.getUrl() });
function arquivos_() {
  const lista = [];
  CATEGORIAS.forEach(cat => { const it = subpasta_(cat).getFiles(); while (it.hasNext() && lista.length < 1000) lista.push(arquivo_(it.next(), cat)); });
  return { pasta: pasta_().getUrl(), limiteMb: LIMITE_MB, categorias: CATEGORIAS, arquivos: lista };
}
function enviarArquivo_(p) {
  if (CATEGORIAS.indexOf(p.categoria) < 0) throw new Error('Escolha uma categoria.');
  const bytes = Utilities.base64Decode(p.base64 || '');
  if (!bytes.length) throw new Error('Arquivo vazio.');
  if (bytes.length > LIMITE_MB * 1048576) throw new Error('Arquivo maior que ' + LIMITE_MB + ' MB. Envie direto pela pasta do Drive.');
  const sub = subpasta_(p.categoria), nome = String(p.nome || 'arquivo').slice(0, 200), iguais = sub.getFilesByName(nome);
  while (iguais.hasNext()) if (iguais.next().getSize() === bytes.length) return arquivos_(); // já tinha chegado
  sub.createFile(Utilities.newBlob(bytes, p.tipo || 'application/octet-stream', nome));
  return arquivos_();
}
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
})();
