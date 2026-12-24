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
