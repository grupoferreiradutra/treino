// Testa as telas com servidor falso e dados inventados. Rodar: node testes/app.test.js
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), CHAVE = 'chave-de-teste-123', FOTOS = process.env.FOTOS;
const dorme = ms => new Promise(r => setTimeout(r, ms));
let falhas = 0;
const ok = (c, nome) => { console.log((c ? 'OK    ' : 'FALHA ') + nome); if (!c) falhas++; };

function servidorFalso() {
  const f = { chave: CHAVE, pedidos: [], emCurso: 0, maxEmCurso: 0, cair: false, atraso: 150, agua: 0, sessao: null, refeicao: null };
  f.estado = () => ({
    agora: Date.now(), hoje: '2026-01-05', semana: 1, proximo: 'Treino A',
    config: { semanas: 4, metaAgua: 3000, metaCha: 500, descanso: 60, inicioProtocolo: '2026-01-05' },
    treinos: [{ nome: 'Treino A', grupo: 'Teste', exercicios: [{ nome: 'Exercício inventado', obs: 'obs', video: '' }] }],
    orientacoes: ['Orientação inventada'], plano: [{ refeicao: 'Refeição 1', opcoes: [{ opcao: 'A', texto: 'Comida inventada' }] }],
    sessoes: [], cardios: [], medidas: [], agua: [{ dia: '2026-01-05', agua: f.agua, cha: 0 }],
    dietaFeita: f.refeicao ? [{ dia: '2026-01-05', refeicao: 'Refeição 1', opcao: 'A', hora: '08:00' }] : [],
    sessaoAberta: f.sessao, cardioAberto: null,
  });
  f.tratar = async rota => {
    if (f.cair) return rota.abort();
    const p = JSON.parse(rota.request().postData()); f.pedidos.push(p);
    f.emCurso++; f.maxEmCurso = Math.max(f.maxEmCurso, f.emCurso); await dorme(f.atraso); f.emCurso--;
    let r;
    if (p.senha !== f.chave) r = { ok: false, erro: 'Senha incorreta.' };
    else {
      if (p.acao === 'agua') f.agua += p.ml;
      if (p.acao === 'chegar') f.sessao = { treino: p.treino, entrada: Date.now() };
      if (p.acao === 'refeicao') f.refeicao = f.refeicao ? null : 'A';
      r = { ok: true, dados: f.estado() };
    }
    await rota.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(r) });
  };
  return f;
}

(async () => {
  const srv = http.createServer((q, s) => {
    const arq = path.join(raiz, q.url.split('?')[0]);
    if (!fs.existsSync(arq)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': arq.endsWith('.html') ? 'text/html' : 'text/javascript' }); s.end(fs.readFileSync(arq));
  }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/index.html';
  const nav = await chromium.launch();
  async function abrir(inicial) {
    const ctx = await nav.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    const f = servidorFalso(), pg = await ctx.newPage();
    f.erros = []; pg.on('pageerror', e => f.erros.push(e.message));
    await ctx.route('https://script.google.com/**', f.tratar);
    if (inicial) await ctx.addInitScript(i => { if (!sessionStorage.x) { sessionStorage.x = 1; for (const k in i) localStorage.setItem(k, i[k]); } }, inicial);
    await pg.goto(url);
    const foto = n => FOTOS && pg.screenshot({ path: path.join(FOTOS, n + '.png') });
    const local = k => pg.evaluate(k => localStorage.getItem(k), k);
    return { f, pg, foto, local, fechar: () => ctx.close() };
  }

  await Promise.all([
    (async () => { // aparelho novo
      const { f, pg, foto, local, fechar } = await abrir();
      await pg.waitForSelector('#chave');
      ok(f.pedidos.length === 0, 'sem chave: nenhum pedido é feito ao servidor');
      await foto('1-colar-chave');
      await pg.fill('#chave', 'errada'); await pg.click('#btChave'); await pg.waitForSelector('text=Chave recusada');
      ok(await local('treino_chave') === null, 'chave errada: recusada e não fica salva');
      await pg.fill('#chave', '  ' + CHAVE + ' '); await pg.click('#btChave'); await pg.waitForSelector('#btChegar');
      ok(true, 'chave certa (com espaços sobrando): abre na aba Hoje');
      await foto('2-hoje');
      await pg.reload(); await pg.waitForSelector('#btChegar');
      ok(await pg.locator('#chave').count() === 0, 'reabrir: não pede a chave de novo');
      ok(!f.erros.length, 'aparelho novo: sem erro interno ' + f.erros); await fechar();
    })(),
    (async () => { // toques e abas
      const { f, pg, foto, fechar } = await abrir({ treino_senha: CHAVE });
      await pg.waitForSelector('#btChegar'); await dorme(300);
      ok(true, 'aparelho que já usava a senha: continua entrando sozinho');
      f.maxEmCurso = 0;
      await pg.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelector('[data-agua=agua][data-ml="250"]').click(); });
      await dorme(1200);
      ok(f.agua === 1000 && f.maxEmCurso === 1, '4 toques rápidos em +250 ml: soma 1000 (deu ' + f.agua + ')');
      await pg.evaluate(() => { const b = document.getElementById('btChegar'); b.onclick(); b.onclick(); });
      await pg.waitForSelector('#btSair'); await dorme(300);
      ok(f.pedidos.filter(p => p.acao === 'chegar').length === 1, 'toque duplo em "Cheguei": registra uma vez');
      for (const a of ['treino', 'dieta', 'evolucao']) { await pg.click('[data-aba=' + a + ']'); await foto('3-' + a); }
      ok(await pg.locator('#btMedidas').count() === 1, 'as quatro abas abrem');
      await pg.click('[data-aba=dieta]');
      await pg.evaluate(() => { const b = document.querySelector('[data-ref]'); b.onclick(); b.onclick(); }); await dorme(600);
      ok(f.refeicao === 'A', 'toque duplo na refeição: não desmarca sem querer');
      await pg.click('[data-aba=treino]');
      const h = await pg.evaluate(() => Math.min(...[...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => b.offsetHeight)));
      ok(h >= 44, 'botões com pelo menos 44 px de altura (menor: ' + h + ')');
      ok(await pg.evaluate(() => !/maximum-scale|user-scalable/.test(document.querySelector('meta[name=viewport]').content)), 'zoom liberado');
      ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nada estoura a largura da tela');
      ok(!f.erros.length, 'toques e abas: sem erro interno ' + f.erros); await fechar();
    })(),
    (async () => { // sem internet e troca de chave
      const { f, pg, local, fechar } = await abrir({ treino_chave: CHAVE });
      await pg.waitForSelector('#btChegar'); await dorme(300);
      f.cair = true; await pg.click('[data-agua=agua][data-ml="250"]'); await pg.waitForSelector('#toast.erro');
      ok(/Sem conexão/.test(await pg.textContent('#toast')) && await local('treino_chave') === CHAVE, 'sem internet: avisa e mantém a chave');
      f.cair = false; f.chave = 'nova'; await pg.click('[data-agua=agua][data-ml="250"]'); await pg.waitForSelector('text=Chave recusada');
      ok(await local('treino_chave') === null && await local('treino_cache') === null, 'chave trocada: aparelho antigo perde acesso e cópia dos dados');
      ok(!f.erros.length, 'troca de chave: sem erro interno ' + f.erros); await fechar();
    })(),
  ]);
  await nav.close(); srv.close();
  console.log(falhas ? falhas + ' falha(s)' : 'Tudo certo'); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
