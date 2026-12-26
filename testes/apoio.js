import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const exemplo = (nome) => readFileSync(join(import.meta.dirname, '..', 'exemplos', nome), 'utf8');

export function pacote(mudancas = {}) {
  return {
    versaoFormato: 1,
    concurso: { id: 'c1', nome: 'Concurso 1', dataProva: '2027-04-18', prova: { pontosPorAcerto: 1, descontoPorErro: 1 } },
    disciplinas: [{ id: 'd1', nome: 'Disciplina', topicos: [{ id: 't1', nome: 'Tópico' }] }],
    questoes: [questao('q1'), questao('q2', { gabarito: 'errado' })],
    ...mudancas,
  };
}

export const questao = (id, mudancas = {}) => ({ id, topicoId: 't1', tipo: 'certo_errado', enunciado: `Enunciado ${id}`, gabarito: 'certo', explicacao: 'Porque sim.', ...mudancas });
export const json = (v) => JSON.stringify(v, null, 2);
