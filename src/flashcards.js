import { transacao } from './banco.js';
import { hoje } from './datas.js';
import { concursoOuErro, ErroPedido, reagendar, revisoesPendentes } from './estudo.js';

const colunas = (tabela) => `f.id, f.conteudo, t.id topicoId, t.nome topico, d.id disciplinaId, d.nome disciplina
  FROM ${tabela} f
  JOIN topicos t ON t.concurso_id = f.concurso_id AND t.id = f.topico_id
  JOIN disciplinas d ON d.concurso_id = f.concurso_id AND d.id = t.disciplina_id
  WHERE f.concurso_id = ?`;
const montar = ({ conteudo, ...l }) => ({ ...JSON.parse(conteudo), ...l });

export function contar(db, id, dia = hoje()) {
  const c = concursoOuErro(db, id);
  const vencidos = new Set(revisoesPendentes(db, c, dia, 'flashcards').map((r) => r.id));
  const vistos = new Set(db.prepare('SELECT flashcard_id id FROM revisoes_flashcards WHERE concurso_id = ?').all(id).map((r) => r.id));
  const topicos = new Map();
  for (const f of db.prepare(`SELECT ${colunas('flashcards')} ORDER BY d.ordem, t.ordem`).all(id)) {
    if (!topicos.has(f.topicoId)) topicos.set(f.topicoId, { id: f.topicoId, nome: f.topico, disciplina: f.disciplina, total: 0, novos: 0, vencidos: 0 });
    const t = topicos.get(f.topicoId);
    t.total++;
    if (!vistos.has(f.id)) t.novos++;
    if (vencidos.has(f.id)) t.vencidos++;
  }
  return [...topicos.values()];
}

// Vencidos primeiro e, depois, os que nunca foram vistos. "todos" ignora o agendamento.
export function montarSessao(db, id, { topico = '', quantidade = 20, todos = false } = {}, dia = hoje()) {
  const c = concursoOuErro(db, id);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 500) throw new ErroPedido('A quantidade deve ser de 1 a 500.');
  const cartoes = db.prepare(`SELECT ${colunas('flashcards')} ${topico ? 'AND t.id = ?' : ''} ORDER BY random()`).all(id, ...(topico ? [String(topico)] : [])).map(montar);
  if (todos) return cartoes.slice(0, quantidade);
  const ordem = new Map(revisoesPendentes(db, c, dia, 'flashcards').map((r, n) => [r.id, n]));
  const vistos = new Set(db.prepare('SELECT flashcard_id id FROM revisoes_flashcards WHERE concurso_id = ?').all(id).map((r) => r.id));
  const vencidos = cartoes.filter((f) => ordem.has(f.id)).sort((a, b) => ordem.get(a.id) - ordem.get(b.id));
  return [...vencidos, ...cartoes.filter((f) => !vistos.has(f.id))].slice(0, quantidade);
}

const AVALIACOES = { errei: 'erro', dificil: 'dificil', acertei: 'acerto' };

export function avaliar(db, id, flashcardId, avaliacao, agora = new Date()) {
  const c = concursoOuErro(db, id);
  if (!Object.hasOwn(AVALIACOES, avaliacao ?? '')) throw new ErroPedido('Avaliação desconhecida.');
  if (!db.prepare('SELECT 1 FROM flashcards WHERE concurso_id = ? AND id = ?').get(id, flashcardId)) throw new ErroPedido('Flashcard não encontrado.', 404);
  return { proximaRevisao: transacao(db, () => reagendar(db, c, 'flashcards', flashcardId, AVALIACOES[avaliacao], agora)) };
}

export function listarResumos(db, id) {
  concursoOuErro(db, id);
  return db.prepare(`SELECT ${colunas('resumos')} ORDER BY d.ordem, t.ordem, f.id`).all(id).map(montar).map(({ conteudo, ...r }) => r);
}

export function abrirResumo(db, id, resumoId) {
  concursoOuErro(db, id);
  const r = db.prepare(`SELECT ${colunas('resumos')} AND f.id = ?`).get(id, resumoId);
  if (!r) throw new ErroPedido('Resumo não encontrado.', 404);
  return montar(r);
}
