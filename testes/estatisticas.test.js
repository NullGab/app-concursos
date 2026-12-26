import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { calcularSequencia, montarSerie, painelDesempenho, ritmoRecente } from '../src/estatisticas.js';
import { marcarSuspeita, responder } from '../src/estudo.js';
import { importar } from '../src/importacao.js';
import { json, pacote, questao } from './apoio.js';

const em = (dia, hora = '10:00') => new Date(`${dia}T${hora}:00`);
const PROVA = { pontosPorAcerto: 1, descontoPorErro: 1 };
function banco(mudancas) {
  const db = abrirBanco(':memory:');
  assert.deepEqual(importar(db, json(pacote(mudancas)), { confirmar: true }).erros, []);
  return db;
}

test('RF-34: sequência atual, recorde e dia ainda sem estudo', () => {
  const dias = ['2027-02-26', '2027-02-27', '2027-02-28', '2027-03-01', '2027-03-04', '2027-03-05'];
  assert.deepEqual(calcularSequencia(dias, '2027-03-05'), { atual: 2, recorde: 4, hoje: true });
  assert.deepEqual(calcularSequencia(dias, '2027-03-06'), { atual: 2, recorde: 4, hoje: false });
  assert.equal(calcularSequencia(dias, '2027-03-07').atual, 0);
  assert.deepEqual(calcularSequencia([], '2027-03-07'), { atual: 0, recorde: 0, hoje: false });
});

test('a série cobre o período inteiro, sem buracos nem sobreposição', () => {
  assert.equal(montarSerie([], '2027-01-01', '2027-01-31', PROVA).pontos.length, 31);
  const semanas = montarSerie([], '2027-01-01', '2027-03-31', PROVA);
  assert.equal(semanas.unidade, 'semana');
  // 01/01/2027 é sexta: a primeira semana termina no domingo.
  assert.deepEqual([semanas.pontos[0].fim, semanas.pontos[1].inicio, semanas.pontos.at(-1).fim], ['2027-01-03', '2027-01-04', '2027-03-31']);
  const meses = montarSerie([], '2026-06-15', '2027-02-10', PROVA);
  assert.deepEqual([meses.unidade, meses.pontos.length, meses.pontos[0].fim, meses.pontos.at(-1).fim], ['mes', 9, '2026-06-30', '2027-02-10']);
});

test('RF-40: o período filtra os números e compara com o anterior', () => {
  const db = banco();
  responder(db, 'c1', 'q1', { resposta: 'errado', tempoMs: 20_000 }, em('2027-01-01', '00:10'));
  responder(db, 'c1', 'q1', { resposta: 'certo', tempoMs: 40_000 }, em('2027-01-08', '00:10'));
  responder(db, 'c1', 'q2', { resposta: 'errado', tempoMs: 9_000_000 }, em('2027-01-14', '23:50'));
  const semana = painelDesempenho(db, 'c1', { dias: 7 }, em('2027-01-14', '23:55'));
  assert.deepEqual([semana.periodo.de, semana.geral.total, semana.geral.acertos, semana.partes[0].total], ['2027-01-08', 2, 2, 2]);
  assert.deepEqual([semana.anterior.total, semana.anterior.acertos], [1, 0]);
  assert.equal(semana.geral.tempoMs, 640_000, 'o tempo de uma resposta é limitado a 10 minutos');
  assert.deepEqual(semana.contato.map((x) => x.total), [1, 1]);
  assert.equal(semana.serie.pontos.reduce((s, p) => s + p.total, 0), 2);
  const tudo = painelDesempenho(db, 'c1', {}, em('2027-01-14', '23:55'));
  assert.deepEqual([tudo.geral.total, tudo.anterior, tudo.serie.pontos.length], [3, null, 14]);
  assert.throws(() => painelDesempenho(db, 'c1', { dias: 5 }), /Período/);
});

test('RF-41: a projeção exige amostra e usa pontuação e peso', () => {
  const prova = { ...PROVA, notaMinimaTotal: 10, partes: [{ id: 'p1', nome: 'P1', itens: 50, notaMinima: 10 }, { id: 'p2', nome: 'P2', itens: 70 }] };
  const db = banco({
    concurso: { id: 'c1', nome: 'C', prova },
    disciplinas: [{ id: 'd1', parteId: 'p1', nome: 'D1', peso: 2, topicos: [{ id: 't1', nome: 'T1' }] }, { id: 'd2', parteId: 'p2', nome: 'D2', topicos: [{ id: 't2', nome: 'T2' }] }],
    questoes: Array.from({ length: 30 }, (_, n) => questao(`q${n}`)),
  });
  const quando = em('2027-01-02');
  for (let n = 0; n < 29; n++) responder(db, 'c1', `q${n}`, { resposta: n < 20 ? 'certo' : n < 25 ? 'errado' : null }, quando);
  assert.equal(painelDesempenho(db, 'c1', {}, quando).projecao.partes[0].nota, null);
  responder(db, 'c1', 'q29', {}, quando);
  const { partes, total } = painelDesempenho(db, 'c1', {}, quando).projecao;
  assert.deepEqual([partes[0].nota, partes[0].maximo, partes[1].nota, total], [50, 100, null, null]);
});

test('RF-42: previsão de revisões, cobertura e suspeitas fora das estatísticas', () => {
  const db = banco();
  responder(db, 'c1', 'q1', { resposta: 'certo' }, em('2027-01-01'));
  responder(db, 'c1', 'q2', { resposta: 'certo' }, em('2027-01-04'));
  let p = painelDesempenho(db, 'c1', {}, em('2027-01-04'));
  assert.deepEqual(p.memoria.previsao.slice(0, 3).map((x) => x.questoes), [1, 1, 0]);
  assert.equal(p.memoria.niveis[0].questoes, 2);
  assert.deepEqual([p.partes[0].questoes, p.partes[0].vistas], [2, 2]);
  marcarSuspeita(db, 'c1', 'q2', 'dúvida');
  p = painelDesempenho(db, 'c1', {}, em('2027-01-04'));
  assert.deepEqual([p.geral.total, p.partes[0].questoes, p.memoria.niveis[0].questoes, p.habito.calendario.length], [1, 1, 1, 1]);
  const ritmo = ritmoRecente(db, 'c1', em('2027-01-02'));
  assert.deepEqual([ritmo.dias.length, ritmo.dias.at(-2).total, ritmo.sequencia.atual], [14, 1, 1]);
});
