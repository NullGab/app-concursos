import { diasEntre, hoje, somarDias } from './datas.js';
import { calcularIndicadores, concursoOuErro, desempenho, ErroPedido, revisoesPendentes } from './estudo.js';
import { INTERVALOS } from './revisao.js';
import { listar as listarSimulados } from './simulados.js';

export const PERIODOS = [7, 30, 90];
export const MINIMO_PROJECAO = 30;
// RN-20: uma aba esquecida aberta não pode virar horas de estudo.
const TEMPO_MAXIMO = 10 * 60_000;
const DIAS_PREVISAO = 14;

const inicioDoDia = (dia) => new Date(`${dia}T00:00:00`).toISOString();
const chave = { acerto: 'acertos', erro: 'erros', branco: 'brancos' };

function resumir(tentativas, prova) {
  const s = { acertos: 0, erros: 0, brancos: 0 };
  let tempoMs = 0;
  for (const t of tentativas) { s[chave[t.resultado]]++; tempoMs += t.tempoMs; }
  const { pontoFraco, ...r } = calcularIndicadores(s, prova);
  return { ...r, acerto: r.total ? r.acertos / r.total : null, tempoMs, tempoMedioMs: r.total ? tempoMs / r.total : null, dias: new Set(tentativas.map((t) => t.dia)).size };
}

function lerTentativas(db, id) {
  return db.prepare(`SELECT x.questao_id questaoId, x.em, x.resultado, x.tempo_ms tempo, x.simulado_id simulado,
      json_extract(q.conteudo, '$.dificuldade') dificuldade, d.parte_id parteId, d.peso
    FROM tentativas x
    JOIN questoes q ON q.concurso_id = x.concurso_id AND q.id = x.questao_id
    JOIN topicos t ON t.concurso_id = q.concurso_id AND t.id = q.topico_id
    JOIN disciplinas d ON d.concurso_id = q.concurso_id AND d.id = t.disciplina_id
    WHERE x.concurso_id = ? AND q.suspeita IS NULL ORDER BY x.id`).all(id).map(({ em, tempo, ...t }) => {
    const data = new Date(em);
    return { ...t, dia: hoje(data), hora: data.getHours(), tempoMs: Math.min(tempo, TEMPO_MAXIMO) };
  });
}

// Dias de calendário seguidos com respostas. Hoje ainda sem estudo não quebra a sequência.
export function calcularSequencia(dias, dia) {
  const estudados = new Set(dias);
  let recorde = 0;
  for (const d of estudados) {
    if (estudados.has(somarDias(d, -1))) continue;
    let n = 1;
    while (estudados.has(somarDias(d, n))) n++;
    recorde = Math.max(recorde, n);
  }
  let atual = 0;
  for (let d = estudados.has(dia) ? dia : somarDias(dia, -1); estudados.has(d); d = somarDias(d, -1)) atual++;
  return { atual, recorde, hoje: estudados.has(dia) };
}

// Barras por dia, semana (a partir de segunda) ou mês, conforme o tamanho do período, sem pular as vazias.
export function montarSerie(tentativas, de, ate, prova) {
  const extensao = diasEntre(de, ate) + 1;
  const unidade = extensao <= 31 ? 'dia' : extensao <= 26 * 7 ? 'semana' : 'mes';
  const fimDo = (d) => {
    if (unidade === 'dia') return d;
    if (unidade === 'semana') return somarDias(d, (7 - new Date(`${d}T00:00:00Z`).getUTCDay()) % 7);
    const proximo = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
    proximo.setUTCMonth(proximo.getUTCMonth() + 1);
    return somarDias(proximo.toISOString().slice(0, 10), -1);
  };
  const porDia = Map.groupBy(tentativas, (t) => t.dia);
  const pontos = [];
  for (let inicio = de; inicio <= ate;) {
    const fim = fimDo(inicio) < ate ? fimDo(inicio) : ate;
    const suas = [];
    for (let d = inicio; d <= fim; d = somarDias(d, 1)) suas.push(...(porDia.get(d) ?? []));
    pontos.push({ inicio, fim, ...resumir(suas, prova) });
    inicio = somarDias(fim, 1);
  }
  return { unidade, pontos };
}

// RN-19: mantém nos itens da prova a média de pontos por resposta do período.
function projetar(tentativas, prova) {
  const partes = (prova.partes ?? []).filter((p) => p.itens).map((p) => {
    const suas = tentativas.filter((t) => t.parteId === p.id);
    const base = { nome: p.nome, itens: p.itens, respostas: suas.length, notaMinima: p.notaMinima ?? null, nota: null, maximo: null };
    if (suas.length < MINIMO_PROJECAO) return base;
    const media = (f) => suas.reduce((s, t) => s + t.peso * f(t), 0) / suas.length;
    const pontos = { acerto: prova.pontosPorAcerto, erro: -prova.descontoPorErro, branco: 0 };
    return { ...base, nota: Math.round(media((t) => pontos[t.resultado]) * p.itens * 10) / 10, maximo: Math.round(media(() => prova.pontosPorAcerto) * p.itens * 10) / 10 };
  });
  const completa = partes.length > 1 && partes.length === prova.partes.length && partes.every((p) => p.nota !== null);
  const somar = (campo) => Math.round(partes.reduce((s, p) => s + p[campo], 0) * 10) / 10;
  return { minimoRespostas: MINIMO_PROJECAO, partes, total: completa ? { nome: 'Total', itens: somar('itens'), respostas: somar('respostas'), nota: somar('nota'), maximo: somar('maximo'), notaMinima: prova.notaMinimaTotal ?? null } : null };
}

function lerMemoria(db, c, dia) {
  const contar = (sql) => db.prepare(sql).all(c.id);
  const niveis = INTERVALOS.map((dias) => ({ dias, questoes: 0, flashcards: 0 }));
  for (const l of contar('SELECT r.nivel, count(*) n FROM revisoes r JOIN questoes q ON q.concurso_id = r.concurso_id AND q.id = r.questao_id WHERE r.concurso_id = ? AND q.suspeita IS NULL GROUP BY r.nivel')) niveis[l.nivel].questoes = l.n;
  for (const l of contar('SELECT nivel, count(*) n FROM revisoes_flashcards WHERE concurso_id = ? GROUP BY nivel')) niveis[l.nivel].flashcards = l.n;
  const previsao = Array.from({ length: DIAS_PREVISAO }, (_, n) => ({ dia: somarDias(dia, n), questoes: 0, flashcards: 0 }));
  for (const tipo of ['questoes', 'flashcards']) {
    // O que já venceu se acumula em hoje.
    for (const r of revisoesPendentes(db, c, previsao.at(-1).dia, tipo)) previsao[Math.max(0, diasEntre(dia, r.vence))][tipo]++;
  }
  return { niveis, previsao };
}

function lerCobertura(db, id) {
  return new Map(db.prepare(`SELECT t.id, count(q.id) questoes,
      coalesce(sum(EXISTS (SELECT 1 FROM tentativas x WHERE x.concurso_id = q.concurso_id AND x.questao_id = q.id)), 0) vistas
    FROM topicos t LEFT JOIN questoes q ON q.concurso_id = t.concurso_id AND q.topico_id = t.id AND q.suspeita IS NULL
    WHERE t.concurso_id = ? GROUP BY t.id`).all(id).map((l) => [l.id, { questoes: l.questoes, vistas: l.vistas }]));
}

const TURNOS = [['Madrugada (0h às 6h)', 0, 6], ['Manhã (6h às 12h)', 6, 12], ['Tarde (12h às 18h)', 12, 18], ['Noite (18h às 24h)', 18, 24]];
const SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const DIFICULDADES = [['facil', 'Fácil'], ['media', 'Média'], ['dificil', 'Difícil'], [null, 'Não informada']];

// RF-30, RF-34 e RF-40 a RF-42. O período vale para tudo, exceto `habito`, `memoria` e a cobertura, que olham o histórico inteiro.
export function painelDesempenho(db, id, { dias = null } = {}, agora = new Date()) {
  if (dias !== null && !PERIODOS.includes(dias)) throw new ErroPedido('Período desconhecido.');
  const c = concursoOuErro(db, id);
  const dia = hoje(agora);
  const todas = lerTentativas(db, id);
  const vistas = new Set();
  for (const t of todas) { t.primeira = !vistas.has(t.questaoId); vistas.add(t.questaoId); }

  const primeiroDia = todas.reduce((m, t) => (t.dia < m ? t.dia : m), dia);
  const de = dias ? somarDias(dia, 1 - dias) : primeiroDia;
  const atuais = todas.filter((t) => t.dia >= de);
  const antesDe = dias && somarDias(de, -dias);
  const anteriores = dias ? todas.filter((t) => t.dia >= antesDe && t.dia < de) : [];
  const grupo = (nome, lista) => ({ nome, ...resumir(lista, c.prova) });
  const agrupar = (lista, grupos) => grupos.map(([nome, filtro]) => grupo(nome, lista.filter(filtro)));

  const arvore = desempenho(db, id, { desde: dias ? inicioDoDia(de) : '' });
  const cobertura = lerCobertura(db, id);
  const somarCobertura = (itens) => itens.reduce((s, i) => ({ questoes: s.questoes + i.questoes, vistas: s.vistas + i.vistas }), { questoes: 0, vistas: 0 });
  const partes = arvore.partes.map((p) => {
    const disciplinas = p.disciplinas.map((d) => {
      const topicos = d.topicos.map((t) => ({ ...t, ...cobertura.get(t.id) }));
      return { ...d, ...somarCobertura(topicos), topicos };
    });
    return { ...p, ...somarCobertura(disciplinas), disciplinas };
  });

  return {
    periodo: { dias, de, ate: dia },
    historico: todas.length,
    geral: resumir(atuais, c.prova),
    anterior: anteriores.length ? resumir(anteriores, c.prova) : null,
    serie: montarSerie(atuais, de, dia, c.prova),
    projecao: projetar(atuais, c.prova),
    chutes: arvore.chutes,
    partes,
    focos: partes.flatMap((p) => p.disciplinas).flatMap((d) => d.topicos.filter((t) => t.pontoFraco).map((t) => ({ ...t, disciplina: d.nome })))
      .sort((a, b) => a.acertos / a.total - b.acertos / b.total || b.total - a.total).slice(0, 5),
    contato: agrupar(atuais, [['Primeira vez', (t) => t.primeira], ['Repetidas', (t) => !t.primeira]]),
    origem: agrupar(atuais, [['Sessões', (t) => !t.simulado], ['Simulados', (t) => t.simulado]]),
    dificuldades: agrupar(atuais, DIFICULDADES.map(([v, nome]) => [nome, (t) => t.dificuldade === v])),
    resultados: agrupar(atuais, [['Acertos', (t) => t.resultado === 'acerto'], ['Erros', (t) => t.resultado === 'erro'], ['Em branco', (t) => t.resultado === 'branco']]),
    simulados: listarSimulados(db, id).realizados.filter((s) => hoje(new Date(s.inicio)) >= de).reverse(),
    habito: {
      sequencia: calcularSequencia(todas.map((t) => t.dia), dia),
      calendario: [...Map.groupBy(todas, (t) => t.dia)].map(([d, lista]) => ({ dia: d, total: lista.length, acertos: lista.filter((t) => t.resultado === 'acerto').length })).sort((a, b) => a.dia.localeCompare(b.dia)),
      turnos: agrupar(todas, TURNOS.map(([nome, a, b]) => [nome, (t) => t.hora >= a && t.hora < b])),
      semana: agrupar(todas, SEMANA.map((nome, n) => [nome, (t) => (new Date(`${t.dia}T00:00:00Z`).getUTCDay() + 6) % 7 === n])),
    },
    memoria: lerMemoria(db, c, dia),
  };
}

// Resumo para a tela inicial do concurso: as últimas duas semanas e a sequência.
export function ritmoRecente(db, id, agora = new Date()) {
  const dia = hoje(agora);
  const porDia = new Map();
  for (const { em } of db.prepare(`SELECT x.em FROM tentativas x JOIN questoes q ON q.concurso_id = x.concurso_id AND q.id = x.questao_id
    WHERE x.concurso_id = ? AND q.suspeita IS NULL`).all(id)) {
    const d = hoje(new Date(em));
    porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }
  return {
    sequencia: calcularSequencia(porDia.keys(), dia),
    dias: Array.from({ length: 14 }, (_, n) => somarDias(dia, n - 13)).map((d) => ({ dia: d, total: porDia.get(d) ?? 0 })),
  };
}
