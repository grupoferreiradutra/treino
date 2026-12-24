// App completo num iPhone simulado, falando com o Codigo.gs de verdade sobre planilha inventada. Rodar: node testes/app.test.js
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { criarGoogleFalso, planilhaInventada } = require('./planilha-falsa.js'), { ligar } = require('./servidor.test.js');
const raiz = path.join(__dirname, '..'), FOTOS = process.env.FOTOS, dorme = ms => new Promise(r => setTimeout(r, ms));
let falhas = 0; const ok = (c, n) => { console.log((c ? 'OK    ' : 'FALHA ') + n); if (!c) falhas++; };
(async () => {
  const srv = http.createServer((q, s) => { const a = path.join(raiz, q.url.split('?')[0]); if (!fs.existsSync(a)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': a.endsWith('.html') ? 'text/html' : 'text/javascript' }); s.end(fs.readFileSync(a)); }).listen(0);
  const nav = await chromium.launch();
  async function abrir(comChave) {
    const G = criarGoogleFalso(), gs = ligar(G); planilhaInventada(G);
    const chave = gs.novaChave_(), f = { G, gs, chave, modo: 'normal', pedidos: [], erros: [] };
    f.usarChave = c => G.PropertiesService.getScriptProperties().setProperty('CHAVE', gs.embaralha_(c)); f.usarChave(chave);
    const ctx = await nav.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] }), pg = await ctx.newPage();
    pg.setDefaultTimeout(6000);
    f.dialogo = ''; pg.on('dialog', d => d.type() === 'prompt' ? d.accept(f.dialogo) : d.accept()); pg.on('pageerror', e => f.erros.push(e.message));
    await ctx.route('https://script.google.com/**', async rota => {
      const corpo = rota.request().postData(); f.pedidos.push(JSON.parse(corpo));
      if (f.modo === 'cair') return rota.abort();
      await dorme(60); const r = gs.doPost({ postData: { contents: corpo } }).texto;
      if (f.modo === 'perder') return rota.abort(); // gravou, mas a resposta não voltou
      await rota.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: r });
    });
    if (comChave) await ctx.addInitScript(c => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.treino3_chave = c; } }, chave);
    await pg.goto('http://localhost:' + srv.address().port + '/index.html');
    const ac = (a, p) => pg.locator('[data-a="' + a + '"]' + (p != null ? '[data-p="' + p + '"]' : '')).first();
    return Object.assign(f, { pg, ctx, ac, aba: a => pg.click('nav [data-aba=' + a + ']'), foto: n => FOTOS && pg.screenshot({ path: path.join(FOTOS, n + '.png'), fullPage: false }),
      linhas: a => (G.D.abas[a] ? G.D.abas[a].l.slice(1).filter(l => l.some(x => x !== '')) : []), fila: () => pg.evaluate(() => Object.keys(JSON.parse(localStorage.treino3_fila || '{}')).length),
      enviado: () => pg.waitForFunction(() => !Object.keys(JSON.parse(localStorage.treino3_fila || '{}')).length, null, { timeout: 8000 }) });
  }
  const larguras = async f => { const r = []; for (const a of ['hoje', 'treino', 'dieta', 'evolucao', 'mais']) { await f.aba(a); r.push(await f.pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('button')].filter(b => b.offsetParent).every(b => b.offsetHeight >= 43.5))); } return r.every(Boolean); };

  const partes = {
    async acesso() {
      const f = await abrir(); await f.pg.waitForSelector('#chave'); ok(!f.pedidos.length, 'sem chave: não pede nada ao servidor');
      await f.pg.fill('#chave', 'errada'); await f.pg.click('#btChave'); await f.pg.waitForSelector('text=Chave recusada'); ok(await f.pg.evaluate(() => !localStorage.treino3_chave), 'chave errada: recusada e não salva');
      await f.pg.fill('#chave', ' ' + f.chave.toLowerCase() + ' '); await f.pg.click('#btChave'); await f.ac('chegar').waitFor(); await f.foto('hoje');
      await f.pg.reload(); await f.ac('chegar').waitFor(); ok(!await f.pg.locator('#chave').count(), 'reabrir: entra direto em Hoje');
      ok(await larguras(f), 'cinco abas: nada estoura a tela e todo botão tem 44 px ou mais');
      f.modo = 'cair'; await f.aba('hoje'); await f.ac('agua', 'agua:250').click(); await dorme(1200); f.usarChave('outra'); f.modo = 'normal';
      await f.pg.reload(); await f.pg.waitForSelector('text=Chave recusada'); ok(await f.pg.evaluate(() => !localStorage.treino3_base) && await f.fila() === 1, 'chave trocada: dados somem do aparelho, registro não enviado fica guardado');
      await f.pg.fill('#chave', 'outra'); await f.pg.click('#btChave'); await f.enviado(); ok(f.linhas('Água')[0][1] === 250, 'com a chave nova, o registro guardado chega à planilha'); return f;
    },
    async treino() {
      const f = await abrir(true); await f.ac('chegar').click(); await f.aba('treino'); await f.ac('abrirEx', 0).click();
      await f.pg.fill('[data-form=s_carga]', '22,5'); await f.pg.fill('[data-form=s_reps]', '10'); await f.ac('salvarSerie').click();
      ok(await f.pg.inputValue('[data-form=s_carga]') === '22,5' && await f.pg.textContent('#dAcao') === 'Parar', 'série salva: repete os valores na próxima e inicia o descanso');
      await f.ac('passo', 'carga:2.5').click(); await f.ac('passo', 'reps:-1').click(); await f.ac('salvarSerie').click(); await f.foto('treino');
      await f.enviado(); let l = f.linhas('Séries'); ok(l.length === 2 && l[0][4] === 22.5 && l[1][4] === 25 && l[1][5] === 9, 'séries na planilha: 22,5×10 e 25×9');
      await f.ac('editarSerie', 1).click(); await f.pg.fill('[data-form=s_reps]', '12'); await f.ac('salvarSerie').click(); await f.enviado(); l = f.linhas('Séries'); ok(l.length === 2 && l[0][5] === 12, 'corrigir série: atualiza sem duplicar');
      await f.aba('hoje'); await f.ac('sair').click(); await f.pg.waitForSelector('text=Treino feito hoje'); await f.enviado(); ok(f.linhas('Sessões').length === 1 && f.linhas('Sessões')[0][4] === 1, 'chegada e saída: uma linha com a duração');
      // vira ontem: aparece como "última vez"
      f.G.D.abas['Séries'].l.slice(1).forEach(x => { x[0] = new Date(x[0].getTime() - 86400000 * 2); x[8] = 'velho' + x[3]; }); await f.pg.evaluate(() => localStorage.removeItem('treino3_base')); await f.pg.reload(); await f.ac('chegar').waitFor(); await f.aba('treino'); await f.ac('verDia', 'Treino 1').click();
      await f.ac('abrirEx', 0).click(); await f.foto('treino-ultima'); ok(/22,5 kg × 12 \| 25 kg × 9/.test(await f.pg.textContent('.ult')) && await f.pg.inputValue('[data-form=s_reps]') === '12', 'último resultado ao lado e já preenchido');
      await f.ac('salvarSerie').click(); await f.enviado(); ok(f.linhas('Séries').length === 3, 'repetir a última série: um toque'); return f;
    },
    async semInternet() {
      const f = await abrir(true); await f.ac('chegar').waitFor(); f.modo = 'cair'; f.dialogo = 'tapioca';
      await f.pg.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelector('[data-p="agua:250"]').click(); }); await f.ac('chegar').click(); await f.aba('dieta'); await f.ac('comi', '0:1').click(); await f.ac('troquei', 1).click();
      await f.aba('evolucao'); await f.pg.fill('[data-form=m_peso]', '80,5'); await f.ac('medidas').click(); await dorme(1000);
      ok(await f.fila() === 5 && !f.linhas('Água').length, 'sem internet: 5 registros guardados no aparelho'); await f.foto('sem-internet');
      await f.pg.reload(); await f.pg.waitForSelector('text=1 / 3 L'); ok(await f.ac('sair').count() === 1, 'fechar e reabrir sem internet: nada se perde');
      f.modo = 'perder'; await f.pg.evaluate(() => dispatchEvent(new Event('online'))); await dorme(500); ok(await f.fila() === 5, 'resposta perdida no caminho: o app mantém os registros');
      f.modo = 'normal'; await f.pg.evaluate(() => dispatchEvent(new Event('online'))); await f.enviado(); const d = f.linhas('Dieta feita');
      ok(f.linhas('Água').length === 1 && f.linhas('Água')[0][1] === 1000 && f.linhas('Sessões').length === 1 && f.linhas('Medidas').length === 1 && f.linhas('Medidas')[0][1] === 80.5, 'internet volta e reenvia: nada duplicado, 4 toques = 1000 ml');
      ok(d.length === 2 && d[0][4] === 'feita' && d[0][2] === 'B' && d[1][4] === 'trocada' && d[1][5] === 'tapioca', 'refeição feita e trocada na planilha');
      await f.aba('dieta'); await f.ac('pulei', 0).click(); await f.enviado(); ok(f.linhas('Dieta feita').length === 2 && f.linhas('Dieta feita')[0][4] === 'pulada', 'mudar para pulada: atualiza a mesma linha'); await f.foto('dieta'); return f;
    },
    async ciclo() {
      const f = await abrir(true); await f.ac('chegar').waitFor(); await f.aba('mais'); await f.ac('ir', 'mais/ia').click(); ok(await f.pg.locator('text=As restrições de saúde entram').count() === 1, 'IA: exige restrições de saúde antes');
      await f.ac('ir', 'mais/saude').click(); await f.pg.fill('[data-form=h_lesoes]', 'ombro direito'); await f.pg.fill('[data-form=h_proibidos]', 'Exercício Ômega'); await f.pg.fill('[data-form=h_medicamentos]', 'remédio inventado'); await f.ac('salvarSaude').click(); await f.pg.waitForSelector('text=Salvo ✅'); await f.foto('saude');
      f.gs.doPost({ postData: { contents: JSON.stringify({ chave: f.chave, acao: 'enviarArquivo', nome: 'livro.pdf', categoria: 'Periodização', base64: 'AAAA' }) } });
      await f.aba('mais'); await f.ac('ir', 'mais/ia').click(); await f.pg.waitForSelector('text=livro.pdf'); await f.pg.fill('[data-form=ia_obj]', 'ganhar força'); await f.pg.check('input[type=checkbox]'); await f.ac('gerar').click(); await f.ac('copiarPedido').click(); await dorme(200);
      const t = await f.pg.evaluate(() => navigator.clipboard.readText()); fs.writeFileSync(path.join(FOTOS || require('os').tmpdir(), 'pedido.txt'), t);
      ok(['ganhar força', 'ombro direito', 'Exercício Ômega', 'remédio inventado', 'Exercício Alfa', 'livro.pdf (Periodização)', 'Não prescreva', 'dados_faltantes', 'treino-app-v1', 'HISTÓRICO', 'EVOLUÇÃO'].every(x => t.includes(x)) && !t.includes(f.chave), 'texto para a IA: tem tudo que você pediu e não leva a chave');
      const ciclo = ex => 'Claro! Aqui está:\n```json\n' + JSON.stringify({ formato: 'treino-app-v1', treino: { nome: 'Ciclo novo', semanas: 6, orientacoes: ['Subir carga'], dias: [{ nome: 'Treino 1', grupo: 'Exemplo A', exercicios: [{ nome: 'Exercício Alfa', series: '4', repeticoes: '6 a 8', descanso: '2 min', rir: '2', video: 'javascript:alert(1)' }, { nome: ex, series: '3', repeticoes: '12' }] }] }, dieta: null, decisoes: [{ decisao: 'Força', motivo: 'm <img src=x onerror=alert(1)>', arquivo: 'livro.pdf' }], dados_faltantes: ['Horas de sono'] }) + '\n```';
      const importar = async x => { await f.aba('mais'); await f.ac('ir', 'mais/protocolos').click(); await f.ac('ir', 'mais/importar').click(); await f.pg.fill('[data-form=json]', x); await f.ac('conferir').click(); };
      await importar('nada aqui'); ok(await f.pg.locator('text=Não dá para importar').count() === 1 && !await f.ac('salvarImp').count(), 'resposta sem JSON: não importa');
      await importar(ciclo('')); ok(await f.pg.locator('text=falta o nome').count() === 1, 'exercício sem nome: não importa');
      await importar(ciclo('Exercício Omega')); const tela = await f.pg.textContent('#conteudo'); await f.foto('importar');
      ok(/Ativação bloqueada/.test(tela) && /Sai: Treino 2/.test(tela) && /Entra: Treino 1 · Exercício Omega/.test(tela) && /Repetições: vazio → 6 a 8/.test(tela) && /Horas de sono/.test(tela) && /link de vídeo inválido/.test(tela), 'importar: mostra diferenças, dados que faltam e exercício proibido');
      ok(!await f.pg.locator('#conteudo img').count(), 'texto malicioso no JSON não vira código');
      await f.ac('salvarImp').click(); await f.pg.waitForSelector('.chip:text("Rascunho")'); ok(!await f.ac('querAtivar').count() && f.linhas('Protocolos').filter(l => l[3] === 'ativo').length === 2, 'rascunho com proibido: sem botão de ativar, ciclo atual intacto');
      await f.ac('editar').click(); await f.pg.click('summary >> text=Treino 1'); await f.pg.click('summary >> text=Exercício Omega'); await f.pg.fill('[data-path="dias.0.exercicios.1.nome"]', 'Exercício Sigma'); await f.foto('editar'); await f.pg.reload(); await f.ac('chegar').waitFor(); await f.aba('mais'); await f.ac('ir', 'mais/protocolos').click();
      ok(await f.pg.locator('text=edição não salva').count() === 1, 'edição interrompida: dá para continuar'); await f.ac('ir', 'mais/editar').click(); await f.ac('salvarProt').click(); await f.ac('querAtivar').click(); await f.ac('ativar').click(); await f.pg.waitForSelector('text=Protocolo ativado');
      await f.aba('treino'); ok(/Exercício Sigma/.test(await f.pg.textContent('#conteudo')) && f.linhas('Protocolos').filter(l => l[1] === 'treino' && l[3] === 'ativo').length === 1, 'trocou o exercício, ativou: treino novo na tela e só um ativo'); await f.ac('abrirEx', 0).click(); await f.foto('treino-novo');
      await f.aba('mais'); await f.ac('ir', 'mais/protocolos').click(); await f.foto('protocolos'); await f.pg.click('text=Treino da planilha'); await f.ac('querAtivar').click(); await f.ac('ativar').click(); await f.pg.waitForSelector('.chip:text-is("Ativo")'); await f.aba('treino'); const at = f.linhas('Protocolos').filter(l => l[1] === 'treino' && l[3] === 'ativo'); ok(await f.ac('verDia', 'Treino 2').count() === 1 && at.length === 1 && at[0][2] === 'Treino da planilha', 'voltar ao ciclo anterior: funciona'); return f;
    },
    async resto() {
      const f = await abrir(true); await f.ac('chegar').waitFor(); await f.aba('mais'); await f.foto('mais'); await f.ac('ir', 'mais/biblioteca').click(); await f.pg.waitForSelector('#arqNovo');
      await f.pg.selectOption('[data-form=b_cat]', 'Exames'); await f.pg.setInputFiles('#arqNovo', { name: 'Exame de sangue.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(3000, 1) }); await f.pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await dorme(500); await f.ac('enviar').click(); await f.pg.waitForSelector('text=Arquivo enviado');
      ok(f.G.D.arqs.some(a => a.nome === 'Exame de sangue.pdf' && a.tam === 3000), 'biblioteca: arquivo chega inteiro ao Drive'); await f.pg.fill('[data-busca]', 'sangue EXAME'); ok(await f.pg.locator('#listaArq a').count() === 1, 'biblioteca: busca acha'); await f.foto('biblioteca'); await f.pg.fill('[data-busca]', 'xyz'); ok(!await f.pg.locator('#listaArq a').count(), 'biblioteca: busca filtra');
      await f.pg.setInputFiles('#arqNovo', { name: 'grande.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(16 * 1048576) }); await f.ac('enviar').click(); await f.pg.waitForSelector('text=O limite é 15 MB'); ok(true, 'biblioteca: arquivo grande recebe aviso com alternativa');
      await f.aba('mais'); await f.ac('ir', 'mais/saude').click(); await f.ac('semRestricoes').click(); await f.pg.waitForSelector('text=confirmou que não há'); ok(true, 'saúde: dá para confirmar que não há restrições');
      await f.aba('mais'); await f.ac('ir', 'mais/ajustes').click(); await f.pg.fill('[data-form=c_agua]', '3500'); await f.ac('salvarConfig').click(); await f.pg.waitForSelector('text=Metas salvas'); await f.aba('hoje'); ok(await f.pg.locator('text=/ 3,5 L').count() === 1, 'ajustes: meta de água muda'); await f.foto('hoje2');
      await f.aba('mais'); await f.ac('ir', 'mais/protocolos').click(); await f.ac('novoProt', 'dieta').click(); await f.pg.fill('[data-path=nome]', 'Dieta nova'); await f.pg.fill('[data-path=kcal]', '2500'); await f.pg.click('summary >> text=Refeição 1'); await f.pg.click('summary >> text=Opção A'); await f.pg.fill('[data-path$="alimentos.0.alimento"]', 'arroz'); await f.pg.fill('[data-path$="alimentos.0.quantidade"]', '100 g'); await f.pg.selectOption('[data-path$="alimentos.0.preparo"]', 'cozido'); await f.ac('salvarProt').click(); await f.pg.waitForSelector('text=100 g arroz (cozido)'); ok(true, 'criar dieta à mão: alimento, quantidade, cozido e calorias');
      f.G.D.abas.Medidas.l.push(...[[-60, 84], [-30, 82], [0, 80.5]].map(x => [new Date(Date.now() + x[0] * 864e5), x[1]])); await f.pg.reload(); await f.ac('chegar').waitFor(); await dorme(500); await f.aba('evolucao'); ok(await f.pg.locator('svg circle').count() === 3, 'gráfico de peso aparece'); await f.foto('evolucao'); return f;
    },
  };
  await Promise.all(Object.keys(partes).map(async k => { try { const f = await partes[k](); ok(!f.erros.length, k + ': sem erro interno ' + f.erros.join()); } catch (e) { ok(false, k + ' parou: ' + e.message.split('\n').slice(0, 4).join(' ')); } }));
  await nav.close(); srv.close(); console.log(falhas ? falhas + ' falha(s)' : 'Tudo certo'); process.exit(falhas ? 1 : 0);
})();
