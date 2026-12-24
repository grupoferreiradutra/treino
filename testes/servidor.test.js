// Testa o Codigo.gs de verdade contra uma planilha falsa. Rodar: node testes/servidor.test.js
const fs = require('fs'), path = require('path'), N = require('../nucleo.js');
const { criarGoogleFalso, planilhaInventada } = require('./planilha-falsa.js');
const codigo = fs.readFileSync(path.join(__dirname, '../servidor/Codigo.gs'), 'utf8');
function ligar(G) { const n = Object.keys(G).filter(k => k !== 'D'); return new Function(...n, codigo + '\nreturn { doPost, novaChave_, embaralha_, proibidosNo_ };')(...n.map(k => G[k])); }
module.exports = { ligar };
if (require.main === module) {
  let falhas = 0; const ok = (c, n) => { console.log((c ? 'OK    ' : 'FALHA ') + n); if (!c) falhas++; };
  const G = criarGoogleFalso(), srv = ligar(G); planilhaInventada(G);
  const chave = srv.novaChave_(), bruto = p => JSON.parse(srv.doPost({ postData: { contents: JSON.stringify(p) } }).texto);
  const antes = JSON.stringify(['Treinos', 'Dieta', 'Orientações', 'Config'].map(a => G.D.abas[a].l));
  ok(/^([A-HJKMNP-Z1-9]{4}-){7}[A-HJKMNP-Z1-9]{4}$/.test(chave), 'chave tem 32 letras e números');
  ok(!bruto({ acao: 'estado', chave }).ok, 'sem chave cadastrada: recusa tudo');
  G.PropertiesService.getScriptProperties().setProperty('CHAVE', srv.embaralha_(chave));
  const acoes = ['estado', 'arquivos', 'gravar', 'salvarProtocolo', 'ativar', 'encerrar', 'apagarRascunho', 'salvarSaude', 'salvarConfig', 'enviarArquivo'];
  ok(acoes.every(a => [undefined, '', null, 'errada', [], true, {}].every(c => { const r = bruto({ acao: a, chave: c }); return !r.ok && r.erro === 'Chave inválida.' && !r.dados; })), 'sem chave certa: as ' + acoes.length + ' ações são recusadas');
  ok(!JSON.stringify(G.D.props).includes(chave), 'a chave não fica escrita na planilha nem nas propriedades');
  const p = (acao, d) => { const r = bruto(Object.assign({ acao, chave }, d)); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const erro = (acao, d) => { try { p(acao, d); return ''; } catch (e) { return e.message; } };
  ok(bruto({ acao: 'estado', chave: chave.toLowerCase().replace(/-/g, ' ') }).ok, 'chave aceita minúsculas e espaços');
  let e = p('estado'); const T = e.protocolos.find(x => x.tipo === 'treino'), Di = e.protocolos.find(x => x.tipo === 'dieta');
  ok(T.situacao === 'ativo' && T.conteudo.dias[1].exercicios.map(x => x.nome).join() === 'Exercício Gama,Exercício Delta' && T.conteudo.dias[0].exercicios[0].obs === 'Observação de teste' && T.semanas === 4, 'protocolo da planilha: trazido na ordem certa');
  ok(Di.conteudo.refeicoes.length === 2 && Di.conteudo.refeicoes[0].opcoes[1].alimentos[0].alimento === 'Comida de teste B' && Di.conteudo.orientacoes[0] === 'Dica: Dica de teste', 'dieta da planilha: trazida com as dicas');
  ok(JSON.stringify(['Treinos', 'Dieta', 'Orientações', 'Config'].map(a => G.D.abas[a].l)) === antes, 'abas originais ficam iguais');
  ok(!JSON.stringify(e).includes('nao-pode-vazar'), 'senha antiga não é enviada ao app');
  ok(p('estado').protocolos.length === 2, 'abrir de novo não duplica o protocolo');
  const hoje = N.hoje(), s1 = { t: 'series', id: 'r1', at: 10, dia: hoje, treino: 'Treino 1', exercicio: 'Exercício Alfa', serie: 1, carga: 22.5, reps: 10, rir: 0 };
  p('gravar', { registros: [s1] }); p('gravar', { registros: [s1] });
  e = p('estado'); const g = e.registros.series;
  ok(g.length === 1 && g[0].carga === 22.5 && g[0].rir === 0 && g[0].dia === hoje, 'mesmo registro enviado 2 vezes: grava 1 (RIR 0 preservado)');
  p('gravar', { registros: [Object.assign({}, s1, { at: 20, carga: 25 })] }); p('gravar', { registros: [s1] });
  ok(p('estado').registros.series[0].carga === 25, 'reenvio antigo não desfaz correção nova');
  const ent = Date.now() - 3600000, r1 = p('gravar', { registros: [{ t: 'sessoes', id: 's1', at: 1, dia: hoje, treino: 'Treino 1', entrada: ent, saida: ent + 3000000, min: 50 }, { t: 'agua', id: 'a|' + hoje, at: 1, dia: hoje, agua: 750, cha: 0 }, { t: 'dieta', id: 'd|' + hoje + '|Refeição 1', at: 1, dia: hoje, refeicao: 'Refeição 1', situacao: 'trocada', obs: '8-12', opcao: '', hora: '08:30' }, { t: 'medidas', id: 'm|' + hoje, at: 1, dia: hoje, peso: 80.5, obs: '=1+1' }] });
  e = p('estado');
  ok(e.registros.sessoes[0].entrada === ent && e.registros.sessoes[0].min === 50, 'treino: horários voltam iguais');
  ok(r1.estado && r1.estado.protocolos.every(x => x.inicio === hoje && x.fim === N.somaDias(hoje, 27)), 'primeiro treino e refeição marcam o início do protocolo');
  ok(e.registros.dieta[0].obs === '8-12' && e.registros.dieta[0].hora === '08:30' && e.registros.medidas[0].obs.trim() === '=1+1', 'textos como "8-12" e "=1+1" não viram data nem fórmula');
  p('gravar', { registros: [{ t: 'series', id: 'r1', at: 30, x: 1, dia: hoje }] });
  ok(!p('estado').registros.series.length, 'apagar série funciona');
  G.D.abas['Medidas'].l.push(['01/02/2026', 79]); p('gravar', { registros: [{ t: 'medidas', id: 'm|2026-02-01', at: 5, dia: '2026-02-01', peso: 78 }] });
  ok(p('estado').registros.medidas.filter(m => m.dia === '2026-02-01').length === 1, 'linha digitada à mão na planilha não duplica');
  ok(p('gravar', { registros: [{ t: 'nada', id: 'z', at: 1 }, null] }).recusados.length === 2, 'registro inválido é recusado sem travar os outros');
  // protocolos
  const novo = { id: 'n1', tipo: 'treino', nome: 'Novo', semanas: 6, conteudo: { dias: [{ nome: 'A', exercicios: [{ nome: 'Supino reto com halteres', series: '4', repeticoes: '8-12' }] }] } };
  p('salvarProtocolo', { protocolo: Object.assign({ situacao: 'ativo' }, novo) });
  ok(p('estado').protocolos.find(x => x.id === 'n1').situacao === 'rascunho', 'protocolo novo sempre entra como rascunho');
  ok(/restrições de saúde/.test(erro('ativar', { id: 'n1' })), 'saúde vazia: não ativa');
  p('salvarSaude', { saude: { proibidos: 'supinos retos' } });
  ok(/Bloqueado/.test(erro('ativar', { id: 'n1' })), 'exercício proibido: servidor bloqueia a ativação');
  p('salvarSaude', { saude: { lesoes: 'nenhuma ativa', proibidos: 'terra' } }); e = p('ativar', { id: 'n1', inicio: '2026-01-05' });
  const at = e.protocolos.filter(x => x.tipo === 'treino' && x.situacao === 'ativo');
  ok(at.length === 1 && at[0].id === 'n1' && at[0].fim === '2026-02-15' && e.protocolos.find(x => x.id === T.id).situacao === 'encerrado', 'só um treino ativo; o anterior foi encerrado');
  ok(e.protocolos.find(x => x.id === Di.id).situacao === 'ativo', 'ativar treino não mexe na dieta');
  ok(/encerrado/.test(erro('salvarProtocolo', { protocolo: Object.assign({}, novo, { id: T.id }) })) && /rascunho/.test(erro('apagarRascunho', { id: T.id })), 'encerrado não pode ser alterado nem apagado');
  e = p('ativar', { id: T.id, inicio: T.inicio }); ok(e.protocolos.filter(x => x.situacao === 'ativo' && x.tipo === 'treino').map(x => x.id).join() === T.id, 'voltar ao anterior funciona');
  ok(/Bloqueado/.test((p('salvarSaude', { saude: { proibidos: 'supino' } }), p('encerrar', { id: T.id }), erro('ativar', { id: 'n1' }))), 'sem ativo e com proibido: continua bloqueado');
  const grande = { id: 'g', tipo: 'treino', nome: 'Grande', conteudo: { dias: [{ nome: 'A', exercicios: Array.from({ length: 700 }, (x, i) => ({ nome: 'Ex ' + i, video: 'https://www.youtube.com/watch?v==========', obs: '=ção "aspas" ' + 'x'.repeat(i % 90) })) }] } };
  p('salvarProtocolo', { protocolo: grande }); ok(JSON.stringify(p('estado').protocolos.find(x => x.id === 'g').conteudo) === JSON.stringify(grande.conteudo), 'protocolo de ' + Math.round(JSON.stringify(grande.conteudo).length / 1000) + ' mil letras volta idêntico');
  // proibidos: app e servidor iguais
  const casos = [['agachamento', 'Agachamento hack', 1], ['agachamento livre', 'Agachamento hack', 0], ['extensões lombares', 'Extensão lombar', 1], ['halteres', 'Rosca com halter', 1], ['leg press', 'Leg press 45', 1], ['terra', 'Levantamento terra', 1], ['remada', 'Rosca direta', 0], ['de', 'Rosca de punho', 0]];
  ok(casos.every(c => { const x = [{ dias: [{ nome: 'A', exercicios: [{ nome: c[1] }] }] }, { proibidos: c[0] }]; return N.proibidos(...x).length === c[2] && srv.proibidosNo_(...x).length === c[2]; }), 'regra de proibidos: app e servidor concordam em ' + casos.length + ' casos');
  p('salvarConfig', { config: { metaAgua: 3500 } }); ok(p('estado').config.metaAgua === 3500 && G.D.abas.Config.l[1][1] === 'nao-pode-vazar', 'metas: muda só a linha certa');
  const env = { nome: 'livro.pdf', tipo: 'application/pdf', categoria: 'Artigos', base64: 'AAAA' }; p('enviarArquivo', env);
  ok(p('enviarArquivo', env).arquivos.length === 1, 'arquivo reenviado não duplica'); ok(/maior/.test(erro('enviarArquivo', Object.assign({}, env, { base64: 'A'.repeat(21 * 1048576) }))), 'arquivo acima do limite é recusado');
  console.log(falhas ? falhas + ' falha(s)' : 'Tudo certo'); process.exit(falhas ? 1 : 0);
}
