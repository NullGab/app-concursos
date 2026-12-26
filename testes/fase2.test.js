import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirBanco } from '../src/banco.js';
import { importar } from '../src/importacao.js';
import * as estudo from '../src/estudo.js';
import * as flashcards from '../src/flashcards.js';
import * as simulados from '../src/simulados.js';
import { proximaRevisao } from '../src/revisao.js';
import { VERSAO } from '../publico/versao.js';
import { json, pacote, questao } from './apoio.js';

const PROVA = { duracaoMinutos: 60, pontosPorAcerto: 1, descontoPorErro: 1, notaMinimaTotal: 36, partes: [{ id: 'p1', nome: 'P1', itens: 50, notaMinima: 10 }, { id: 'p2', nome: 'P2', itens: 70, notaMinima: 21 }] };
const gravar = (db, p) => { const r = importar(db, json(p), { confirmar: true }); assert.deepEqual(r.erros, []); return r; };
function banco(p = pacote()) { const db = abrirBanco(':memory:'); gravar(db, p); return db; }
const as = (hora) => new Date(`2027-01-01T${hora}:00`);
const itens = (parteId, a, e, b, extra = {}) => [['acerto', a], ['erro', e], ['branco', b]].flatMap(([resultado, n]) => Array.from({ length: n }, () => ({ parteId, disciplina: parteId, peso: 1, resultado, ...extra })));

function comSimulado() {
  const db = banco(pacote({
    concurso: { id: 'c1', nome: 'C', dataProva: '2027-04-18', prova: { ...PROVA, notaMinimaTotal: 2, partes: [{ id: 'p1', nome: 'P1', itens: 4, notaMinima: 1 }, { id: 'p2', nome: 'P2', itens: 2 }] } },
    disciplinas: [{ id: 'd1', parteId: 'p1', nome: 'D1', topicos: [{ id: 't1', nome: 'T1' }] }, { id: 'd2', parteId: 'p2', nome: 'D2', topicos: [{ id: 't2', nome: 'T2' }] }],
    questoes: [1, 2, 3, 4].map((n) => questao(`q${n}`)).concat([5, 6].map((n) => questao(`q${n}`, { topicoId: 't2', tipo: 'multipla_escolha', gabarito: 'a', alternativas: ['a', 'b', 'c'].map((id) => ({ id, texto: id, comentario: 'segredo' })) }))),
  }));
  return { db, id: simulados.criar(db, 'c1', { duracaoMinutos: 60, quantidades: [4, 2] }, as('10:00')).id };
}

test('a versão do pacote e a da página são a mesma', () => {
  assert.equal(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')).version, VERSAO);
});

test('CA-06: mínimos por parte e total', () => {
  const r = simulados.calcularNota([...itens('p1', 35, 10, 5), ...itens('p2', 40, 20, 10)], PROVA);
  assert.deepEqual([r.partes[0].nota, r.partes[1].nota, r.nota], [25, 20, 45]);
  assert.deepEqual([r.partes[0].atingiu, r.partes[1].atingiu, r.atingiu, r.atingiuTodos], [true, false, true, false]);
  assert.equal(simulados.calcularNota([...itens('p1', 35, 10, 5), ...itens('p2', 41, 20, 9)], PROVA).atingiuTodos, true);
});

test('peso, nota negativa, anuladas e simulado incompleto', () => {
  const prova = { pontosPorAcerto: 1, descontoPorErro: 1 };
  assert.equal(simulados.calcularNota([...itens(null, 1, 3, 0, { peso: 2 })], prova).nota, -4);
  assert.equal(simulados.calcularNota(itens(null, 1, 0, 0), prova).atingiuTodos, null);
  const r = simulados.calcularNota([...itens('p1', 5, 0, 0), ...itens('p1', 0, 1, 0, { anulada: true })], PROVA);
  assert.deepEqual([r.nota, r.anuladas, r.completo, r.partes[0].atingiu, r.atingiuTodos], [5, 1, false, null, null]);
});

test('a distribuição segue o edital e redistribui o que falta', () => {
  const d = (id, disponiveis, questoesNaProva) => ({ id, disponiveis, questoesNaProva });
  assert.deepEqual([...simulados.distribuir(10, [d('a', 99, 6), d('b', 99), d('c', 1)]).values()], [6, 3, 1]);
  assert.deepEqual([...simulados.distribuir(10, [d('a', 3), d('b', 2)]).values()], [3, 2]);
  assert.deepEqual([...simulados.distribuir(6, [d('a', 99, 3), d('b', 0, 3)]).values()], [6, 0]);
});

test('simulado: esconde o gabarito, guarda respostas, retoma e registra tudo ao finalizar', () => {
  const { db, id } = comSimulado();
  const aberto = simulados.abrir(db, 'c1', id, as('10:30'));
  assert.equal(aberto.restanteMs, 30 * 60_000);
  assert.doesNotMatch(JSON.stringify(aberto), /gabarito|explicacao|segredo/);
  assert.deepEqual(aberto.questoes.map((q) => q.parte), ['P1', 'P1', 'P1', 'P1', 'P2', 'P2']);
  assert.throws(() => simulados.criar(db, 'c1', { duracaoMinutos: 60, quantidades: [1, 1] }), /em andamento/);
  simulados.marcar(db, 'c1', id, 'q1', { resposta: 'certo', chute: true, tempoMs: 5 }, as('10:31'));
  simulados.marcar(db, 'c1', id, 'q2', { resposta: 'errado' }, as('10:31'));
  simulados.marcar(db, 'c1', id, 'q5', { resposta: 'a' }, as('10:31'));
  assert.throws(() => simulados.marcar(db, 'c1', id, 'q5', { resposta: 'z' }, as('10:31')), /inválida/);
  assert.equal(estudo.desempenho(db, 'c1').geral.total, 0, 'nada conta antes do fim');
  const ordem = simulados.abrir(db, 'c1', id).questoes.map((q) => q.alternativas?.map((a) => a.id));
  simulados.finalizar(db, 'c1', id, as('10:40'));
  simulados.finalizar(db, 'c1', id, as('10:41'));
  const fim = simulados.abrir(db, 'c1', id);
  assert.deepEqual(fim.questoes.map((q) => q.alternativas?.map((a) => a.id)), ordem);
  assert.deepEqual([fim.resultado.acertos, fim.resultado.erros, fim.resultado.brancos, fim.resultado.nota], [2, 1, 3, 1]);
  const d = estudo.desempenho(db, 'c1');
  assert.equal(d.geral.total, 6);
  assert.deepEqual(d.chutes, { acertos: 1, erros: 0, saldo: 1 });
  assert.equal(simulados.listar(db, 'c1').realizados[0].atingiuTodos, false);
  assert.throws(() => simulados.marcar(db, 'c1', id, 'q1', { resposta: null }), /finalizado/);
  assert.throws(() => simulados.descartar(db, 'c1', id), /descartar/);
});

test('simulado: o tempo esgotado bloqueia respostas e vale como horário do fim', () => {
  const { db, id } = comSimulado();
  assert.throws(() => simulados.marcar(db, 'c1', id, 'q1', { resposta: 'certo' }, as('11:01')), /acabou/);
  simulados.finalizar(db, 'c1', id, as('15:00'));
  assert.equal(simulados.abrir(db, 'c1', id).fim, as('11:00').toISOString());
});

test('descartar um simulado não deixa histórico', () => {
  const { db, id } = comSimulado();
  simulados.marcar(db, 'c1', id, 'q1', { resposta: 'certo' }, as('10:01'));
  simulados.descartar(db, 'c1', id);
  assert.equal(estudo.desempenho(db, 'c1').geral.total, 0);
  assert.equal(simulados.listar(db, 'c1').aberto, null);
});

test('RF-22: chute certo repete o intervalo e chute errado recomeça', () => {
  const atual = { nivel: 2, vence: '2027-01-10', ultima: '2027-01-03' };
  assert.equal(proximaRevisao(atual, 'dificil', '2027-01-10').vence, '2027-01-17');
  const db = banco();
  estudo.responder(db, 'c1', 'q1', { resposta: 'certo', chute: true });
  estudo.responder(db, 'c1', 'q2', { resposta: 'certo', chute: true });
  estudo.responder(db, 'c1', 'q2', { resposta: null, chute: true });
  assert.deepEqual(estudo.desempenho(db, 'c1').chutes, { acertos: 1, erros: 1, saldo: 0 });
});

test('RF-28: flashcards vencidos vêm primeiro, depois os novos, e a avaliação reagenda', () => {
  const cartao = (id) => ({ id, topicoId: 't1', frente: 'F', verso: 'V' });
  const db = banco(pacote({ flashcards: ['a', 'b', 'c'].map(cartao) }));
  assert.equal(flashcards.avaliar(db, 'c1', 'a', 'errei', as('10:00')).proximaRevisao, '2027-01-02');
  assert.deepEqual(flashcards.montarSessao(db, 'c1', {}, '2027-01-01').map((f) => f.id).sort(), ['b', 'c']);
  assert.equal(flashcards.montarSessao(db, 'c1', {}, '2027-01-02')[0].id, 'a');
  assert.equal(flashcards.montarSessao(db, 'c1', { todos: true }, '2027-01-01').length, 3);
  assert.deepEqual(flashcards.contar(db, 'c1', '2027-01-02').map(({ total, novos, vencidos }) => [total, novos, vencidos]), [[3, 2, 1]]);
  assert.equal(estudo.detalharConcurso(db, 'c1', '2027-01-02').flashcardsPendentes, 1);
  assert.equal(flashcards.avaliar(db, 'c1', 'a', 'acertei', new Date('2027-01-02T10:00:00')).proximaRevisao, '2027-01-05');
  assert.throws(() => flashcards.avaliar(db, 'c1', 'a', 'toString'), /desconhecida/);
  gravar(db, pacote({ flashcards: [{ ...cartao('a'), verso: 'Novo' }] }));
  assert.equal(flashcards.contar(db, 'c1', '2027-01-05')[0].vencidos, 1, 'reimportar mantém o agendamento');
});

test('RF-29: resumos por tópico', () => {
  const db = banco(pacote({ resumos: [{ id: 'r', topicoId: 't1', titulo: 'T', conteudo: '# X' }] }));
  assert.equal(flashcards.listarResumos(db, 'c1')[0].conteudo, undefined);
  assert.equal(flashcards.abrirResumo(db, 'c1', 'r').conteudo, '# X');
  assert.throws(() => flashcards.abrirResumo(db, 'c1', 'x'), /não encontrado/);
});

test('RF-13: enunciados idênticos com outro id geram alerta, sem impedir a importação', () => {
  const db = banco();
  const r = importar(db, json(pacote({ questoes: [questao('q9', { enunciado: '  ENUNCIADO **q1** ' }), questao('q1'), questao('q8', { enunciado: 'x' }), questao('q7', { enunciado: 'X' })] })));
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.duplicadas, [{ id: 'q9', igualA: 'q1' }, { id: 'q7', igualA: 'q8' }]);
});

test('RF-20: editar valida, refaz o histórico, libera a suspeita e avisa se a importação desfizer a edição', () => {
  const db = banco();
  estudo.responder(db, 'c1', 'q1', { resposta: 'certo' });
  estudo.marcarSuspeita(db, 'c1', 'q1', 'x');
  assert.throws(() => estudo.editarQuestao(db, 'c1', 'q1', { enunciado: ' ' }), /vazio/);
  assert.throws(() => estudo.editarQuestao(db, 'c1', 'q1', { gabarito: 'talvez' }), /certo/);
  const r = estudo.editarQuestao(db, 'c1', 'q1', { gabarito: 'errado', fonte: 'Lei X' });
  assert.deepEqual([r.gabaritoAlterado, r.questao.fonte, r.questao.suspeita], [true, 'Lei X', null]);
  assert.equal(estudo.desempenho(db, 'c1').geral.erros, 1);
  assert.deepEqual(importar(db, json(pacote())).edicoesSubstituidas, ['q1']);
  assert.equal(estudo.editarQuestao(db, 'c1', 'q1', { fonte: '' }).questao.fonte, undefined);
});

test('RF-05: editar o concurso valida, permite limpar campos e muda o limite das revisões', () => {
  const db = banco();
  estudo.responder(db, 'c1', 'q1', { resposta: 'certo' }, as('10:00'));
  const dados = { nome: 'Novo', dataProva: '2027-01-02', prova: { pontosPorAcerto: 1, descontoPorErro: 0.5 } };
  estudo.editarConcurso(db, 'c1', dados);
  const c = estudo.detalharConcurso(db, 'c1', '2027-01-02');
  assert.deepEqual([c.nome, c.banca, c.prova.descontoPorErro, c.revisoesPendentes], ['Novo', null, 0.5, 0]);
  estudo.editarConcurso(db, 'c1', { ...dados, dataProva: '' });
  assert.equal(estudo.detalharConcurso(db, 'c1', '2027-01-02').revisoesPendentes, 1);
  assert.throws(() => estudo.editarConcurso(db, 'c1', { ...dados, dataProva: '2027-02-30' }), /data válida/);
  assert.throws(() => estudo.editarConcurso(db, 'c1', { ...dados, nome: '' }), /nome/);
});
