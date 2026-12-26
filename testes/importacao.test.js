import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { importar } from '../src/importacao.js';
import { lerJsonc } from '../src/jsonc.js';
import { desempenho, detalharConcurso, listarSuspeitas, marcarFavorita, marcarSuspeita, montarSessao, responder } from '../src/estudo.js';
import { exemplo, json, pacote, questao } from './apoio.js';

const gravar = (db, p) => { const r = importar(db, typeof p === 'string' ? p : json(p), { confirmar: true }); assert.deepEqual(r.erros, []); return r; };

test('JSONC aceita comentários, vírgulas finais, cercas de Markdown e // dentro de textos', () => {
  const { valor, linhas } = lerJsonc('```json\n// oi\n{ "a": [1, 2,], /* x\n */ "b": "http://x", }\n```');
  assert.deepEqual(valor, { a: [1, 2], b: 'http://x' });
  assert.equal(linhas.get('b'), 4);
});

test('erro de sintaxe informa a linha', () => {
  const db = abrirBanco(':memory:');
  const r = importar(db, '{\n  "versaoFormato": 1\n  "concurso": {}\n}');
  assert.equal(r.erros.length, 1);
  assert.equal(r.erros[0].linha, 3);
});

test('o arquivo de exemplo é importado sem erros nem avisos', () => {
  const db = abrirBanco(':memory:');
  assert.deepEqual(gravar(db, exemplo('pacote-exemplo.jsonc')).avisos, []);
});

test('CA-01: a prévia não grava e a confirmação grava as mesmas quantidades', () => {
  const db = abrirBanco(':memory:');
  const previa = importar(db, json(pacote()));
  assert.equal(db.prepare('SELECT count(*) n FROM concursos').get().n, 0);
  assert.equal(previa.concurso.novo, true);
  assert.deepEqual(previa.blocos.questoes, { novos: 2, alterados: 0, iguais: 0 });
  assert.deepEqual(gravar(db, pacote()).blocos, previa.blocos);
  assert.equal(detalharConcurso(db, 'c1').disciplinas[0].topicos[0].questoes, 2);
});

test('CA-02: um gabarito inexistente é localizado e nada é gravado', () => {
  const db = abrirBanco(':memory:');
  const questoes = Array.from({ length: 50 }, (_, n) => questao(`q${n}`));
  questoes[30] = questao('q30', { tipo: 'multipla_escolha', alternativas: [{ id: 'a', texto: 'A' }, { id: 'b', texto: 'B' }], gabarito: 'z' });
  const texto = json(pacote({ questoes }));
  const r = importar(db, texto, { confirmar: true });
  assert.equal(r.erros.length, 1);
  assert.match(r.erros[0].local, /questoes\[30\]\.gabarito \(id "q30"\)/);
  assert.match(texto.split('\n')[r.erros[0].linha - 1], /"gabarito": "z"/);
  assert.equal(db.prepare('SELECT count(*) n FROM concursos').get().n, 0);
});

test('todos os erros do arquivo são listados de uma vez', () => {
  const db = abrirBanco(':memory:');
  const r = importar(db, json(pacote({
    questoes: [questao('q1', { gabarito: 'C' }), questao('q1'), questao('q3', { topicoId: 'nada' }), questao('q4', { textoApoioId: 'nada' }), { id: 'q5' }, null, questao('q6', { tipo: 'multipla_escolha' })],
  })));
  const mensagens = r.erros.map((e) => e.mensagem).join('\n');
  for (const trecho of ['"certo" ou "errado"', 'repetido', 'tópico "nada"', 'texto de apoio "nada"', '"enunciado" é obrigatório', 'Deve ser um objeto', 'exige "alternativas"']) assert.ok(mensagens.includes(trecho), trecho);
});

test('disciplinas precisam de parte válida quando a prova tem partes', () => {
  const db = abrirBanco(':memory:');
  const base = pacote();
  base.concurso.prova.partes = [{ id: 'p1', nome: 'P1' }];
  assert.match(importar(db, json(base)).erros[0].mensagem, /precisa de "parteId"/);
  base.disciplinas[0].parteId = 'p9';
  assert.match(importar(db, json(base)).erros[0].mensagem, /não existe/);
});

test('um arquivo só com questões usa os tópicos já gravados e mantém os dados do concurso', () => {
  const db = abrirBanco(':memory:');
  gravar(db, pacote());
  gravar(db, { versaoFormato: 1, concurso: { id: 'c1' }, questoes: [questao('q3')] });
  const c = detalharConcurso(db, 'c1');
  assert.equal(c.nome, 'Concurso 1');
  assert.equal(c.disciplinas[0].topicos[0].questoes, 3);
});

test('CA-03: reimportar atualiza o conteúdo, preserva histórico e favoritos e libera suspeitas', () => {
  const db = abrirBanco(':memory:');
  gravar(db, pacote());
  responder(db, 'c1', 'q1', { resposta: 'certo' });
  marcarFavorita(db, 'c1', 'q1', true);
  marcarSuspeita(db, 'c1', 'q1', 'explicação ruim');
  assert.equal(listarSuspeitas(db, 'c1').length, 1);
  const r = gravar(db, pacote({ questoes: [questao('q1', { explicacao: 'Corrigida.' })] }));
  assert.deepEqual(r.blocos.questoes, { novos: 0, alterados: 1, iguais: 0 });
  const [q] = montarSessao(db, 'c1', { situacao: 'favoritas' });
  assert.equal(q.explicacao, 'Corrigida.');
  assert.equal(desempenho(db, 'c1').geral.acertos, 1);
  assert.equal(detalharConcurso(db, 'c1').disciplinas[0].topicos[0].questoes, 2, 'q2 não foi apagada');
});

test('RN-08: mudar o gabarito avisa e refaz as tentativas, sem tocar nas em branco', () => {
  const db = abrirBanco(':memory:');
  gravar(db, pacote());
  responder(db, 'c1', 'q1', { resposta: 'certo' });
  responder(db, 'c1', 'q1', { resposta: null });
  const r = gravar(db, pacote({ questoes: [questao('q1', { gabarito: 'errado' })] }));
  assert.deepEqual(r.gabaritosAlterados, ['q1']);
  const { acertos, erros, brancos } = desempenho(db, 'c1').geral;
  assert.deepEqual({ acertos, erros, brancos }, { acertos: 0, erros: 1, brancos: 1 });
});

test('CA-04: concursos com ids iguais não se misturam', () => {
  const db = abrirBanco(':memory:');
  gravar(db, pacote());
  gravar(db, pacote({ concurso: { id: 'c2', nome: 'Concurso 2' } }));
  responder(db, 'c1', 'q1', { resposta: 'errado' });
  marcarFavorita(db, 'c1', 'q1', true);
  assert.equal(desempenho(db, 'c2').geral.total, 0);
  assert.equal(montarSessao(db, 'c2', { situacao: 'favoritas' }).length, 0);
  assert.equal(montarSessao(db, 'c2', { situacao: 'ineditas' }).length, 2);
});

test('RNF-03: importa 1.000 questões e consulta 10.000 no tempo previsto', () => {
  const db = abrirBanco(':memory:');
  for (let lote = 0; lote < 10; lote++) {
    const texto = json(pacote({ questoes: Array.from({ length: 1000 }, (_, n) => questao(`l${lote}-${n}`)) }));
    const inicio = performance.now();
    importar(db, texto, { confirmar: true });
    assert.ok(performance.now() - inicio < 5000);
  }
  const inicio = performance.now();
  detalharConcurso(db, 'c1'); desempenho(db, 'c1'); montarSessao(db, 'c1', { quantidade: 50 });
  assert.ok(performance.now() - inicio < 1000);
});
