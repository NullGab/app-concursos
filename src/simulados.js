import { transacao } from './banco.js';
import { corrigir } from './importacao.js';
import { agruparPorTexto, COLUNAS_QUESTAO, concursoOuErro, conferirResposta, ErroPedido, lerTempo, montarQuestao, partesDaProva, registrarTentativa } from './estudo.js';

const TOLERANCIA_MS = 10_000;
const sortear = (lista) => lista.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

// Quantas questões tirar de cada disciplina: primeiro o que o edital definir, depois o restante
// dividido por igual, respeitando o que existe em cada uma.
export function distribuir(total, disciplinas) {
  const cotas = new Map(disciplinas.map((d) => [d.id, 0]));
  let falta = total;
  for (const d of disciplinas) {
    const n = Math.min(d.questoesNaProva ?? 0, d.disponiveis, falta);
    cotas.set(d.id, n);
    falta -= n;
  }
  // Quem não tem quantidade definida no edital recebe a sobra antes das demais.
  for (const grupo of [disciplinas.filter((d) => d.questoesNaProva == null), disciplinas]) {
    let abertas = grupo;
    while (falta > 0 && (abertas = abertas.filter((d) => cotas.get(d.id) < d.disponiveis)).length) {
      for (const d of abertas) {
        if (!falta) break;
        cotas.set(d.id, cotas.get(d.id) + 1);
        falta--;
      }
    }
  }
  return cotas;
}

// RN-07 e RN-12. Uma parte só é comparada com o mínimo se o simulado teve todos os itens dela.
export function calcularNota(itens, prova) {
  const vazio = () => ({ acertos: 0, erros: 0, brancos: 0, anuladas: 0, itens: 0, nota: 0, maximo: 0 });
  const chave = { acerto: 'acertos', erro: 'erros', branco: 'brancos' };
  const somar = (s, i) => {
    s.itens++;
    if (i.anulada) { s.anuladas++; return; }
    s[chave[i.resultado]]++;
    s.maximo += i.peso * prova.pontosPorAcerto;
    if (i.resultado === 'acerto') s.nota += i.peso * prova.pontosPorAcerto;
    if (i.resultado === 'erro') s.nota -= i.peso * prova.descontoPorErro;
  };
  const arredondar = (s) => ({ ...s, nota: Math.round(s.nota * 100) / 100, maximo: Math.round(s.maximo * 100) / 100 });
  const comparar = (nota, minimo, completo) => (minimo === undefined || !completo ? null : nota >= minimo);

  const total = vazio();
  itens.forEach((i) => somar(total, i));
  const partes = partesDaProva(prova).map((p) => {
    const seus = itens.filter((i) => p.id === null || i.parteId === p.id);
    const s = vazio();
    seus.forEach((i) => somar(s, i));
    const disciplinas = [...Map.groupBy(seus, (i) => i.disciplina)].map(([nome, lista]) => {
      const d = vazio();
      lista.forEach((i) => somar(d, i));
      return { nome, ...arredondar(d) };
    });
    const completo = p.itens === undefined || seus.length >= p.itens;
    const parte = arredondar(s);
    return { id: p.id, nome: p.nome, ...parte, completo, notaMinima: p.notaMinima ?? null, atingiu: comparar(parte.nota, p.notaMinima, completo), disciplinas };
  });
  const completo = partes.every((p) => p.completo);
  const geral = arredondar(total);
  const criterios = [comparar(geral.nota, prova.notaMinimaTotal, completo), ...partes.map((p) => p.atingiu)];
  const exigidos = [prova.notaMinimaTotal, ...partes.map((p) => p.notaMinima ?? undefined)].filter((m) => m !== undefined).length;
  // Um mínimo não atingido já reprova; para aprovar, todos os exigidos precisam ter sido comparados.
  const aprovado = criterios.includes(false) ? false : exigidos > 0 && criterios.filter((x) => x === true).length === exigidos ? true : null;
  return { ...geral, completo, notaMinima: prova.notaMinimaTotal ?? null, atingiu: criterios[0], atingiuTodos: aprovado, partes };
}

function disponibilidade(db, id) {
  return db.prepare(`SELECT d.id, d.nome, d.parte_id parteId, d.questoes_na_prova questoesNaProva, count(q.id) disponiveis
    FROM disciplinas d
    LEFT JOIN topicos t ON t.concurso_id = d.concurso_id AND t.disciplina_id = d.id
    LEFT JOIN questoes q ON q.concurso_id = t.concurso_id AND q.topico_id = t.id AND q.suspeita IS NULL
    WHERE d.concurso_id = ? GROUP BY d.id ORDER BY d.ordem`).all(id);
}

const daParte = (disciplinas, p) => disciplinas.filter((d) => p.id === null || d.parteId === p.id);

export function listar(db, id) {
  const c = concursoOuErro(db, id);
  const disciplinas = disponibilidade(db, id);
  const partes = partesDaProva(c.prova).map((p) => {
    const suas = daParte(disciplinas, p);
    const previstos = suas.reduce((s, d) => s + (d.questoesNaProva ?? 0), 0);
    return { id: p.id, nome: p.nome, itens: p.itens ?? (previstos || null), disponiveis: suas.reduce((s, d) => s + d.disponiveis, 0) };
  });
  const simulados = db.prepare('SELECT id, inicio, fim FROM simulados WHERE concurso_id = ? ORDER BY id DESC').all(id);
  return {
    duracaoMinutos: c.prova.duracaoMinutos ?? null, partes,
    aberto: simulados.find((s) => !s.fim)?.id ?? null,
    realizados: simulados.filter((s) => s.fim).map((s) => {
      const { nota, maximo, itens, atingiuTodos } = resultado(db, buscar(db, id, s.id));
      return { ...s, nota, maximo, itens, atingiuTodos };
    }),
  };
}

export function criar(db, id, { duracaoMinutos, quantidades } = {}, agora = new Date()) {
  const c = concursoOuErro(db, id);
  if (!Number.isFinite(duracaoMinutos) || duracaoMinutos < 1 || duracaoMinutos > 1440) throw new ErroPedido('A duração deve ser de 1 a 1440 minutos.');
  if (!Array.isArray(quantidades)) throw new ErroPedido('Informe a quantidade de questões de cada parte.');
  if (db.prepare('SELECT 1 FROM simulados WHERE concurso_id = ? AND fim IS NULL').get(id)) throw new ErroPedido('Já existe um simulado em andamento neste concurso.', 409);

  const disciplinas = disponibilidade(db, id);
  // Inéditas primeiro: questões já vistas inflam a nota.
  const ler = db.prepare(`SELECT ${COLUNAS_QUESTAO} WHERE q.concurso_id = ? AND d.id = ? AND q.suspeita IS NULL
    ORDER BY EXISTS (SELECT 1 FROM tentativas x WHERE x.concurso_id = q.concurso_id AND x.questao_id = q.id), random() LIMIT ?`);
  const escolhidas = partesDaProva(c.prova).flatMap((p, n) => {
    const quantidade = quantidades[n];
    if (!Number.isInteger(quantidade) || quantidade < 0 || quantidade > 500) throw new ErroPedido('Cada parte deve ter de 0 a 500 questões.');
    const suas = daParte(disciplinas, p);
    const cotas = distribuir(quantidade, suas);
    return suas.flatMap((d) => agruparPorTexto(sortear(ler.all(id, d.id, cotas.get(d.id)).map(montarQuestao))));
  });
  if (!escolhidas.length) throw new ErroPedido('Não há questões disponíveis para o simulado.');

  return transacao(db, () => {
    const { lastInsertRowid } = db.prepare('INSERT INTO simulados (concurso_id, inicio, duracao_minutos, prova) VALUES (?, ?, ?, ?)')
      .run(id, agora.toISOString(), duracaoMinutos, JSON.stringify(c.prova));
    const incluir = db.prepare('INSERT INTO simulado_questoes (simulado_id, concurso_id, questao_id, ordem, alternativas) VALUES (?, ?, ?, ?, ?)');
    escolhidas.forEach((q, n) => {
      const ordem = q.alternativas?.map((a) => a.id);
      incluir.run(lastInsertRowid, id, q.id, n, ordem ? JSON.stringify(q.embaralhar === false ? ordem : sortear(ordem)) : null);
    });
    return { id: Number(lastInsertRowid) };
  });
}

function buscar(db, id, simuladoId) {
  const s = db.prepare('SELECT * FROM simulados WHERE concurso_id = ? AND id = ?').get(id, Number(simuladoId));
  if (!s) throw new ErroPedido('Simulado não encontrado.', 404);
  return { ...s, prova: JSON.parse(s.prova), prazo: Date.parse(s.inicio) + s.duracao_minutos * 60_000 };
}

function questoesDo(db, s) {
  const marcas = db.prepare(`SELECT sq.questao_id, sq.alternativas, sq.resposta, sq.chute, sq.tempo_ms, d.parte_id, d.peso
    FROM simulado_questoes sq
    JOIN questoes q ON q.concurso_id = sq.concurso_id AND q.id = sq.questao_id
    JOIN topicos t ON t.concurso_id = q.concurso_id AND t.id = q.topico_id
    JOIN disciplinas d ON d.concurso_id = q.concurso_id AND d.id = t.disciplina_id
    WHERE sq.simulado_id = ? ORDER BY sq.ordem`).all(s.id);
  const ler = db.prepare(`SELECT ${COLUNAS_QUESTAO} WHERE q.concurso_id = ? AND q.id = ?`);
  return marcas.map((m) => {
    const questao = montarQuestao(ler.get(s.concurso_id, m.questao_id));
    if (questao.alternativas && m.alternativas) {
      const ordem = JSON.parse(m.alternativas);
      const posicao = (a) => (ordem.includes(a.id) ? ordem.indexOf(a.id) : ordem.length);
      questao.alternativas = questao.alternativas.toSorted((a, b) => posicao(a) - posicao(b));
    }
    return { questao, resposta: m.resposta, chute: Boolean(m.chute), tempoMs: m.tempo_ms, parteId: m.parte_id, peso: m.peso };
  });
}

const resultado = (db, s, itens = questoesDo(db, s)) => calcularNota(itens.map((i) => ({
  parteId: i.parteId, peso: i.peso, disciplina: i.questao.disciplina, anulada: Boolean(i.questao.suspeita), resultado: corrigir(i.questao, i.resposta),
})), s.prova);

export function abrir(db, id, simuladoId, agora = new Date()) {
  concursoOuErro(db, id);
  const s = buscar(db, id, simuladoId);
  const itens = questoesDo(db, s);
  const nomes = new Map(partesDaProva(s.prova).map((p) => [p.id, p.nome]));
  const comum = (i) => ({ resposta: i.resposta, chute: i.chute, parte: nomes.get(i.parteId) ?? null });
  if (s.fim) {
    return { id: s.id, inicio: s.inicio, fim: s.fim, resultado: resultado(db, s, itens),
      questoes: itens.map((i) => ({ ...i.questao, ...comum(i), resultado: corrigir(i.questao, i.resposta) })) };
  }
  // Em andamento, nada que revele o gabarito sai do servidor.
  return { id: s.id, inicio: s.inicio, fim: null, restanteMs: Math.max(0, s.prazo - agora.getTime()),
    questoes: itens.map((i) => {
      const { gabarito, explicacao, fonte, suspeita, ...q } = i.questao;
      return { ...q, alternativas: q.alternativas?.map(({ comentario, ...a }) => a), ...comum(i) };
    }) };
}

export function marcar(db, id, simuladoId, questaoId, { resposta = null, chute = false, tempoMs = 0 }, agora = new Date()) {
  const s = buscar(db, id, simuladoId);
  if (s.fim) throw new ErroPedido('Este simulado já foi finalizado.', 409);
  if (agora.getTime() > s.prazo + TOLERANCIA_MS) throw new ErroPedido('O tempo do simulado acabou.', 409);
  const item = db.prepare(`SELECT q.conteudo FROM simulado_questoes sq JOIN questoes q ON q.concurso_id = sq.concurso_id AND q.id = sq.questao_id
    WHERE sq.simulado_id = ? AND sq.questao_id = ?`).get(s.id, questaoId);
  if (!item) throw new ErroPedido('Questão não encontrada no simulado.', 404);
  conferirResposta(JSON.parse(item.conteudo), resposta);
  db.prepare('UPDATE simulado_questoes SET resposta = ?, chute = ?, tempo_ms = tempo_ms + ? WHERE simulado_id = ? AND questao_id = ?')
    .run(resposta, resposta !== null && chute === true ? 1 : 0, lerTempo(tempoMs), s.id, questaoId);
}

export function finalizar(db, id, simuladoId, agora = new Date()) {
  const c = concursoOuErro(db, id);
  return transacao(db, () => {
    const s = buscar(db, id, simuladoId);
    if (s.fim) return { id: s.id };
    // Se o app ficou fechado, vale o horário em que o tempo acabou.
    const fim = new Date(Math.min(agora.getTime(), s.prazo));
    for (const i of questoesDo(db, s)) {
      registrarTentativa(db, c, i.questao.id, { questao: i.questao, resposta: i.resposta, tempoMs: i.tempoMs, chute: i.chute, simuladoId: s.id }, fim);
    }
    db.prepare('UPDATE simulados SET fim = ? WHERE id = ?').run(fim.toISOString(), s.id);
    return { id: s.id };
  });
}

export function descartar(db, id, simuladoId) {
  const s = buscar(db, id, simuladoId);
  if (s.fim) throw new ErroPedido('Só é possível descartar um simulado em andamento.', 409);
  db.prepare('DELETE FROM simulados WHERE id = ?').run(s.id);
}
