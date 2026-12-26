import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { importar } from '../src/importacao.js';
import { proximaRevisao, vencimentoEfetivo } from '../src/revisao.js';
import { calcularIndicadores, desempenho, excluirConcurso, listarConcursos, marcarSuspeita, montarSessao, responder } from '../src/estudo.js';
import { json, pacote, questao } from './apoio.js';

function banco(p = pacote()) {
  const db = abrirBanco(':memory:');
  assert.deepEqual(importar(db, json(p), { confirmar: true }).erros, []);
  return db;
}
const meioDia = (dia) => new Date(`${dia}T12:00:00`);

test('CA-05: do nível de 7 dias, acertar leva a 15 e errar ou deixar em branco leva a 1', () => {
  const atual = { nivel: 2, vence: '2027-01-10', ultima: '2027-01-03' };
  assert.equal(proximaRevisao(atual, 'acerto', '2027-01-10').vence, '2027-01-25');
  assert.equal(proximaRevisao(atual, 'erro', '2027-01-10').vence, '2027-01-11');
  assert.equal(proximaRevisao(atual, 'branco', '2027-01-10').vence, '2027-01-11');
});

test('a primeira resposta agenda para 1 dia, acertar antes da hora não avança e 60 dias é o teto', () => {
  const primeira = proximaRevisao(null, 'acerto', '2027-01-01');
  assert.deepEqual(primeira, { nivel: 0, vence: '2027-01-02', ultima: '2027-01-01' });
  assert.equal(proximaRevisao(primeira, 'acerto', '2027-01-01').vence, '2027-01-02');
  assert.equal(proximaRevisao({ nivel: 5, vence: '2027-01-01', ultima: '2026-11-02' }, 'acerto', '2027-01-01').vence, '2027-03-02');
});

test('RN-06: revisões que cairiam na prova ou depois vão para a véspera, uma única vez', () => {
  const r = { nivel: 3, vence: '2027-04-25', ultima: '2027-04-10' };
  assert.equal(vencimentoEfetivo(r, '2027-04-18'), '2027-04-17');
  assert.equal(vencimentoEfetivo({ ...r, ultima: '2027-04-17' }, '2027-04-18'), null);
  assert.equal(vencimentoEfetivo(r, '2027-06-01'), '2027-04-25');
  assert.equal(vencimentoEfetivo(r, null), '2027-04-25');
});

test('a fila traz só o que venceu e esvazia depois da resposta', () => {
  const db = banco();
  responder(db, 'c1', 'q1', { resposta: 'certo' }, meioDia('2027-01-01'));
  assert.equal(montarSessao(db, 'c1', { revisao: true }, '2027-01-01').length, 0);
  assert.equal(montarSessao(db, 'c1', { revisao: true }, '2027-01-02').length, 1);
  assert.equal(listarConcursos(db, '2027-01-02')[0].revisoesPendentes, 1);
  assert.equal(responder(db, 'c1', 'q1', { resposta: 'certo' }, meioDia('2027-01-02')).proximaRevisao, '2027-01-05');
  assert.equal(montarSessao(db, 'c1', { revisao: true }, '2027-01-02').length, 0);
});

test('RF-18: questão suspeita sai das sessões, da fila e das estatísticas, e volta ao ser liberada', () => {
  const db = banco();
  responder(db, 'c1', 'q1', { resposta: 'errado' }, meioDia('2027-01-01'));
  marcarSuspeita(db, 'c1', 'q1', 'gabarito duvidoso');
  assert.deepEqual(montarSessao(db, 'c1').map((q) => q.id), ['q2']);
  assert.equal(montarSessao(db, 'c1', { revisao: true }, '2027-01-05').length, 0);
  assert.equal(desempenho(db, 'c1').geral.total, 0);
  marcarSuspeita(db, 'c1', 'q1', null);
  assert.equal(desempenho(db, 'c1').geral.total, 1);
  assert.throws(() => marcarSuspeita(db, 'c1', 'q1', '  '), /motivo/);
});

test('filtros de sessão e textos de apoio agrupados', () => {
  const p = pacote({ textosApoio: [{ id: 'x', texto: 'Apoio' }], questoes: Array.from({ length: 20 }, (_, n) => questao(`q${n}`, n % 4 ? { dificuldade: 'facil' } : { textoApoioId: 'x', dificuldade: 'dificil' })) });
  const db = banco(p);
  assert.equal(montarSessao(db, 'c1', { quantidade: 3 }).length, 3);
  assert.equal(montarSessao(db, 'c1', { dificuldade: 'dificil' }).length, 5);
  assert.equal(montarSessao(db, 'c1', { topico: 'outro' }).length, 0);
  const posicoes = montarSessao(db, 'c1').flatMap((q, i) => (q.textoApoio ? [i] : []));
  assert.equal(posicoes.at(-1) - posicoes[0], 4);
  responder(db, 'c1', 'q1', { resposta: 'errado' });
  assert.deepEqual(montarSessao(db, 'c1', { situacao: 'erradas' }).map((q) => q.id), ['q1']);
  responder(db, 'c1', 'q1', { resposta: 'certo' });
  assert.equal(montarSessao(db, 'c1', { situacao: 'erradas' }).length, 0);
  assert.throws(() => responder(db, 'c1', 'q1', { resposta: 'a' }), /inválida/);
});

test('RN-09 e RN-11: aproveitamento líquido e ponto fraco', () => {
  const prova = { pontosPorAcerto: 1, descontoPorErro: 1 };
  assert.equal(calcularIndicadores({ acertos: 60, erros: 20, brancos: 20 }, prova).liquido, 0.4);
  assert.equal(calcularIndicadores({ acertos: 60, erros: 20, brancos: 20 }, { ...prova, descontoPorErro: 0 }).liquido, 0.6);
  assert.equal(calcularIndicadores({ acertos: 6, erros: 3, brancos: 1 }, prova).pontoFraco, true);
  assert.equal(calcularIndicadores({ acertos: 7, erros: 3, brancos: 0 }, prova).pontoFraco, false);
  assert.equal(calcularIndicadores({ acertos: 0, erros: 9, brancos: 0 }, prova).pontoFraco, false);
  assert.equal(calcularIndicadores({ acertos: 0, erros: 0, brancos: 0 }, prova).liquido, null);
});

test('excluir um concurso remove tudo dele e nada dos outros', () => {
  const db = banco();
  importar(db, json(pacote({ concurso: { id: 'c2', nome: 'Concurso 2' } })), { confirmar: true });
  responder(db, 'c1', 'q1', { resposta: 'certo' });
  responder(db, 'c2', 'q1', { resposta: 'certo' });
  excluirConcurso(db, 'c1');
  for (const tabela of ['disciplinas', 'topicos', 'questoes', 'tentativas', 'revisoes']) {
    assert.equal(db.prepare(`SELECT count(*) n FROM ${tabela} WHERE concurso_id = 'c1'`).get().n, 0, tabela);
    assert.ok(db.prepare(`SELECT count(*) n FROM ${tabela} WHERE concurso_id = 'c2'`).get().n > 0, tabela);
  }
});
