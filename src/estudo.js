import { transacao } from './banco.js';
import { diasEntre, hoje } from './datas.js';
import { corrigir, importar, lerExistente } from './importacao.js';
import { validar } from './validacao.js';
import { proximaRevisao, vencimentoEfetivo } from './revisao.js';

export class ErroPedido extends Error {
  constructor(mensagem, status = 400) { super(mensagem); this.status = status; }
}

export const PONTO_FRACO = { minimo: 10, acerto: 0.7 };

export function concursoOuErro(db, id) {
  const c = db.prepare('SELECT * FROM concursos WHERE id = ?').get(id);
  if (!c) throw new ErroPedido('Concurso não encontrado.', 404);
  return { ...c, prova: { pontosPorAcerto: 1, descontoPorErro: 0, ...(c.prova ? JSON.parse(c.prova) : {}) } };
}

const REVISOES = {
  questoes: `SELECT r.questao_id id, r.vence, r.ultima FROM revisoes r JOIN questoes q ON q.concurso_id = r.concurso_id AND q.id = r.questao_id
    WHERE r.concurso_id = ? AND q.suspeita IS NULL`,
  flashcards: 'SELECT flashcard_id id, vence, ultima FROM revisoes_flashcards WHERE concurso_id = ?',
};

export function revisoesPendentes(db, concurso, dia, tipo = 'questoes') {
  return db.prepare(REVISOES[tipo]).all(concurso.id)
    .map((r) => ({ id: r.id, vence: vencimentoEfetivo(r, concurso.data_prova) }))
    .filter((r) => r.vence && r.vence <= dia)
    .sort((a, b) => a.vence.localeCompare(b.vence));
}

const apresentar = (c, dia) => ({
  id: c.id, nome: c.nome, orgao: c.orgao, banca: c.banca, cargo: c.cargo, contexto: c.contexto, prova: c.prova,
  dataProva: c.data_prova, diasAteProva: c.data_prova ? diasEntre(dia, c.data_prova) : null,
});

export function listarConcursos(db, dia = hoje()) {
  const contar = db.prepare('SELECT count(*) n FROM questoes WHERE concurso_id = ?');
  return db.prepare('SELECT id FROM concursos ORDER BY data_prova IS NULL, data_prova, nome').all().map(({ id }) => {
    const c = concursoOuErro(db, id);
    return { ...apresentar(c, dia), questoes: contar.get(id).n, revisoesPendentes: revisoesPendentes(db, c, dia).length, flashcardsPendentes: revisoesPendentes(db, c, dia, 'flashcards').length };
  });
}

export function detalharConcurso(db, id, dia = hoje()) {
  const c = concursoOuErro(db, id);
  const topicos = db.prepare(`SELECT t.id, t.nome, t.disciplina_id,
      count(q.id) questoes,
      coalesce(sum(q.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tentativas x WHERE x.concurso_id = q.concurso_id AND x.questao_id = q.id)), 0) ineditas
    FROM topicos t LEFT JOIN questoes q ON q.concurso_id = t.concurso_id AND q.topico_id = t.id AND q.suspeita IS NULL
    WHERE t.concurso_id = ? GROUP BY t.id ORDER BY t.ordem`).all(id);
  const contar = (sql) => db.prepare(`SELECT count(*) n FROM ${sql}`).get(id).n;
  return {
    ...apresentar(c, dia),
    revisoesPendentes: revisoesPendentes(db, c, dia).length,
    flashcardsPendentes: revisoesPendentes(db, c, dia, 'flashcards').length,
    suspeitas: contar('questoes WHERE concurso_id = ? AND suspeita IS NOT NULL'),
    flashcards: contar('flashcards WHERE concurso_id = ?'),
    resumos: contar('resumos WHERE concurso_id = ?'),
    disciplinas: db.prepare('SELECT id, nome, parte_id parteId, peso FROM disciplinas WHERE concurso_id = ? ORDER BY ordem').all(id)
      .map((d) => ({ ...d, topicos: topicos.filter((t) => t.disciplina_id === d.id).map(({ disciplina_id, ...t }) => t) })),
  };
}

export function excluirConcurso(db, id) {
  concursoOuErro(db, id);
  db.prepare('DELETE FROM concursos WHERE id = ?').run(id);
}

export const COLUNAS_QUESTAO = `q.id, q.conteudo, q.favorita, q.suspeita, t.nome topico, d.nome disciplina, a.conteudo apoio
  FROM questoes q
  JOIN topicos t ON t.concurso_id = q.concurso_id AND t.id = q.topico_id
  JOIN disciplinas d ON d.concurso_id = q.concurso_id AND d.id = t.disciplina_id
  LEFT JOIN textos_apoio a ON a.concurso_id = q.concurso_id AND a.id = json_extract(q.conteudo, '$.textoApoioId')`;

export const montarQuestao = (l) => ({
  ...JSON.parse(l.conteudo), topico: l.topico, disciplina: l.disciplina, favorita: Boolean(l.favorita),
  suspeita: l.suspeita, textoApoio: l.apoio ? JSON.parse(l.apoio) : null,
});

const SITUACOES = {
  ineditas: 'NOT EXISTS (SELECT 1 FROM tentativas x WHERE x.concurso_id = q.concurso_id AND x.questao_id = q.id)',
  erradas: "(SELECT resultado FROM tentativas x WHERE x.concurso_id = q.concurso_id AND x.questao_id = q.id ORDER BY x.id DESC LIMIT 1) = 'erro'",
  favoritas: 'q.favorita = 1',
};

export function montarSessao(db, id, filtros = {}, dia = hoje()) {
  const c = concursoOuErro(db, id);
  if (filtros.revisao) {
    const ler = db.prepare(`SELECT ${COLUNAS_QUESTAO} WHERE q.concurso_id = ? AND q.id = ?`);
    return revisoesPendentes(db, c, dia).map((r) => montarQuestao(ler.get(id, r.id)));
  }
  const quantidade = Number(filtros.quantidade ?? 20);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 500) throw new ErroPedido('A quantidade deve ser de 1 a 500.');
  const onde = ['q.concurso_id = ?', 'q.suspeita IS NULL'];
  const valores = [id];
  for (const [campo, coluna] of [['parte', 'd.parte_id'], ['disciplina', 'd.id'], ['topico', 't.id'], ['dificuldade', "json_extract(q.conteudo, '$.dificuldade')"]]) {
    if (filtros[campo]) { onde.push(`${coluna} = ?`); valores.push(String(filtros[campo])); }
  }
  if (filtros.situacao) {
    if (!Object.hasOwn(SITUACOES, filtros.situacao)) throw new ErroPedido('Situação desconhecida.');
    onde.push(SITUACOES[filtros.situacao]);
  }
  const questoes = db.prepare(`SELECT ${COLUNAS_QUESTAO} WHERE ${onde.join(' AND ')} ORDER BY random() LIMIT ?`).all(...valores, quantidade).map(montarQuestao);
  // Questões com o mesmo texto de apoio ficam juntas, como na prova.
  return agruparPorTexto(questoes);
}

export const agruparPorTexto = (questoes) => [...Map.groupBy(questoes, (q) => q.textoApoioId ?? Symbol('sem texto')).values()].flat();

function questaoOuErro(db, id, questaoId) {
  const l = db.prepare('SELECT conteudo FROM questoes WHERE concurso_id = ? AND id = ?').get(id, questaoId);
  if (!l) throw new ErroPedido('Questão não encontrada.', 404);
  return JSON.parse(l.conteudo);
}

export function conferirResposta(questao, resposta) {
  const validas = questao.tipo === 'certo_errado' ? ['certo', 'errado'] : questao.alternativas.map((a) => a.id);
  if (resposta !== null && !validas.includes(resposta)) throw new ErroPedido('Resposta inválida para esta questão.');
}

export const lerTempo = (ms) => (Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0);

// Grava a resposta e reagenda a revisão. Deve rodar dentro de uma transação.
export function registrarTentativa(db, c, questaoId, { questao, resposta, tempoMs, chute, simuladoId = null }, agora) {
  const resultado = corrigir(questao, resposta);
  const foiChute = resposta !== null && chute === true;
  db.prepare('INSERT INTO tentativas (concurso_id, questao_id, em, resposta, resultado, tempo_ms, chute, simulado_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(c.id, questaoId, agora.toISOString(), resposta, resultado, tempoMs, foiChute ? 1 : 0, simuladoId);
  const proxima = reagendar(db, c, 'questoes', questaoId, resultado === 'acerto' && foiChute ? 'dificil' : resultado, agora);
  return { resultado, chute: foiChute, proximaRevisao: proxima };
}

const TABELA_REVISAO = { questoes: ['revisoes', 'questao_id'], flashcards: ['revisoes_flashcards', 'flashcard_id'] };

export function reagendar(db, c, tipo, itemId, resultado, agora) {
  const [tabela, coluna] = TABELA_REVISAO[tipo];
  const atual = db.prepare(`SELECT nivel, vence, ultima FROM ${tabela} WHERE concurso_id = ? AND ${coluna} = ?`).get(c.id, itemId);
  // O vencimento antecipado para a véspera da prova também conta como vencido.
  const vencimento = atual && (vencimentoEfetivo(atual, c.data_prova) ?? atual.vence);
  const nova = proximaRevisao(atual, resultado, hoje(agora), vencimento);
  db.prepare(`INSERT INTO ${tabela} (concurso_id, ${coluna}, nivel, vence, ultima) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET nivel = excluded.nivel, vence = excluded.vence, ultima = excluded.ultima`)
    .run(c.id, itemId, nova.nivel, nova.vence, nova.ultima);
  return vencimentoEfetivo(nova, c.data_prova);
}

export function responder(db, id, questaoId, { resposta = null, tempoMs = 0, chute = false }, agora = new Date()) {
  const c = concursoOuErro(db, id);
  const questao = questaoOuErro(db, id, questaoId);
  conferirResposta(questao, resposta);
  return transacao(db, () => registrarTentativa(db, c, questaoId, { questao, resposta, tempoMs: lerTempo(tempoMs), chute }, agora));
}

const juntarErros = (erros) => new ErroPedido(erros.map((e) => e.mensagem).join(' '));

// RF-20: a edição passa pelas mesmas regras da importação, que também refaz o histórico se o gabarito mudar.
export function editarQuestao(db, id, questaoId, mudancas) {
  concursoOuErro(db, id);
  const atual = questaoOuErro(db, id, questaoId);
  const questao = { ...atual, ...mudancas, id: questaoId, tipo: atual.tipo };
  const r = importar(db, JSON.stringify({ versaoFormato: 1, concurso: { id }, questoes: [questao] }), { confirmar: true });
  if (r.erros.length) throw juntarErros(r.erros);
  if (r.blocos.questoes.alterados) db.prepare('UPDATE questoes SET editada = 1 WHERE concurso_id = ? AND id = ?').run(id, questaoId);
  return {
    questao: montarQuestao(db.prepare(`SELECT ${COLUNAS_QUESTAO} WHERE q.concurso_id = ? AND q.id = ?`).get(id, questaoId)),
    gabaritoAlterado: r.gabaritosAlterados.length > 0,
  };
}

// RF-05: diferente da importação, um campo vazio aqui apaga o valor atual.
export function editarConcurso(db, id, dados) {
  concursoOuErro(db, id);
  const { erros, pacote } = validar({ valor: { versaoFormato: 1, concurso: { ...dados, id } }, linhas: new Map() }, () => lerExistente(db, id));
  if (erros.length) throw juntarErros(erros);
  const c = pacote.concurso;
  if (!c.nome) throw new ErroPedido('Informe o nome do concurso.');
  db.prepare('UPDATE concursos SET nome = ?, orgao = ?, banca = ?, cargo = ?, data_prova = ?, contexto = ?, prova = ? WHERE id = ?')
    .run(c.nome, c.orgao ?? null, c.banca ?? null, c.cargo ?? null, c.dataProva ?? null, c.contexto ?? null, c.prova ? JSON.stringify(c.prova) : null, id);
}

export function marcarFavorita(db, id, questaoId, favorita) {
  questaoOuErro(db, id, questaoId);
  db.prepare('UPDATE questoes SET favorita = ? WHERE concurso_id = ? AND id = ?').run(favorita ? 1 : 0, id, questaoId);
}

export function marcarSuspeita(db, id, questaoId, motivo) {
  questaoOuErro(db, id, questaoId);
  if (motivo !== null && (typeof motivo !== 'string' || !motivo.trim())) throw new ErroPedido('Informe o motivo da suspeita.');
  db.prepare('UPDATE questoes SET suspeita = ? WHERE concurso_id = ? AND id = ?').run(motivo?.trim() ?? null, id, questaoId);
}

export function listarSuspeitas(db, id) {
  concursoOuErro(db, id);
  return db.prepare(`SELECT ${COLUNAS_QUESTAO} WHERE q.concurso_id = ? AND q.suspeita IS NOT NULL ORDER BY d.ordem, t.ordem, q.id`).all(id).map(montarQuestao);
}

// RN-09 e RN-11.
export function calcularIndicadores({ acertos, erros, brancos }, prova) {
  const total = acertos + erros + brancos;
  return {
    acertos, erros, brancos, total,
    liquido: total ? (acertos * prova.pontosPorAcerto - erros * prova.descontoPorErro) / (total * prova.pontosPorAcerto) : null,
    pontoFraco: total >= PONTO_FRACO.minimo && acertos / total < PONTO_FRACO.acerto,
  };
}

// `desde` é um instante ISO; vazio considera todo o histórico.
export function desempenho(db, id, { desde = '' } = {}) {
  const c = concursoOuErro(db, id);
  const linhas = db.prepare(`SELECT t.id, t.nome, t.disciplina_id,
      coalesce(sum(x.resultado = 'acerto'), 0) acertos, coalesce(sum(x.resultado = 'erro'), 0) erros, coalesce(sum(x.resultado = 'branco'), 0) brancos
    FROM topicos t
    LEFT JOIN questoes q ON q.concurso_id = t.concurso_id AND q.topico_id = t.id AND q.suspeita IS NULL
    LEFT JOIN tentativas x ON x.concurso_id = q.concurso_id AND x.questao_id = q.id AND x.em >= ?
    WHERE t.concurso_id = ? GROUP BY t.id ORDER BY t.ordem`).all(desde, id);
  const somar = (itens) => calcularIndicadores(itens.reduce((s, i) => ({ acertos: s.acertos + i.acertos, erros: s.erros + i.erros, brancos: s.brancos + i.brancos }), { acertos: 0, erros: 0, brancos: 0 }), c.prova);
  const disciplinas = db.prepare('SELECT id, nome, parte_id parteId FROM disciplinas WHERE concurso_id = ? ORDER BY ordem').all(id).map((d) => {
    const topicos = linhas.filter((l) => l.disciplina_id === d.id);
    return { ...d, ...somar(topicos), pontoFraco: false, topicos: topicos.map((t) => ({ id: t.id, nome: t.nome, ...calcularIndicadores(t, c.prova) })) };
  });
  const partes = partesDaProva(c.prova);
  // RF-22: vale a pena chutar? O saldo usa a pontuação da prova.
  const chutes = db.prepare(`SELECT coalesce(sum(x.resultado = 'acerto'), 0) acertos, coalesce(sum(x.resultado = 'erro'), 0) erros
    FROM tentativas x JOIN questoes q ON q.concurso_id = x.concurso_id AND q.id = x.questao_id
    WHERE x.concurso_id = ? AND x.chute = 1 AND x.em >= ? AND q.suspeita IS NULL`).get(id, desde);
  return {
    geral: somar(linhas),
    chutes: { ...chutes, saldo: chutes.acertos * c.prova.pontosPorAcerto - chutes.erros * c.prova.descontoPorErro },
    partes: partes.map((p) => {
      const suas = disciplinas.filter((d) => p.id === null || d.parteId === p.id);
      return { id: p.id, nome: p.nome, ...somar(suas), pontoFraco: false, disciplinas: suas };
    }),
  };
}

export const partesDaProva = (prova) => (prova.partes?.length ? prova.partes : [{ id: null, nome: 'Todas as disciplinas' }]);
