import { transacao } from './banco.js';
import { ErroSintaxe, lerJsonc } from './jsonc.js';
import { validar } from './validacao.js';

const CONTEUDOS = { questoes: 'questoes', flashcards: 'flashcards', resumos: 'resumos' };

export const corrigir = (questao, resposta) => (resposta === null ? 'branco' : resposta === questao.gabarito ? 'acerto' : 'erro');

export function lerExistente(db, id) {
  const c = db.prepare('SELECT * FROM concursos WHERE id = ?').get(id);
  if (!c) return null;
  const linhas = (tabela, coluna = '*') => db.prepare(`SELECT ${coluna} FROM ${tabela} WHERE concurso_id = ?`).all(id);
  return {
    concurso: c,
    prova: c.prova ? JSON.parse(c.prova) : null,
    disciplinas: new Map(linhas('disciplinas', 'id, parte_id').map((d) => [d.id, d.parte_id])),
    topicos: linhas('topicos', 'id').map((t) => t.id),
    textosApoio: linhas('textos_apoio', 'id').map((t) => t.id),
  };
}

// RF-13: mesmo enunciado e texto de apoio com ids diferentes.
function acharDuplicadas(atuais, { novos, alterados }) {
  if (!novos.length && !alterados.length) return [];
  const chave = (linha) => {
    const q = JSON.parse(linha.conteudo);
    return `${q.textoApoioId ?? ''}\n${q.enunciado.toLowerCase().replace(/[\s*_`]+/g, ' ').trim()}`;
  };
  const mudadas = new Set(alterados.map((l) => l.id));
  const vistas = new Map();
  for (const l of atuais.values()) if (!mudadas.has(l.id)) vistas.set(chave(l), l.id);
  const duplicadas = [];
  for (const l of [...alterados, ...novos]) {
    const k = chave(l);
    if (vistas.has(k)) duplicadas.push({ id: l.id, igualA: vistas.get(k) });
    else vistas.set(k, l.id);
  }
  return duplicadas;
}

// Compara o pacote com o banco e devolve o que gravar em cada tabela.
function planejar(db, pacote) {
  const id = pacote.concurso.id;
  const todos = (tabela) => new Map(db.prepare(`SELECT * FROM ${tabela} WHERE concurso_id = ?`).all(id).map((l) => [l.id, l]));
  const plano = { id, blocos: {}, gabaritos: [], edicoes: [], duplicadas: [] };

  const antes = db.prepare('SELECT * FROM concursos WHERE id = ?').get(id);
  const c = pacote.concurso;
  // Campos ausentes no arquivo mantêm o valor atual.
  plano.concurso = {
    id, nome: c.nome ?? antes?.nome, orgao: c.orgao ?? antes?.orgao ?? null, banca: c.banca ?? antes?.banca ?? null,
    cargo: c.cargo ?? antes?.cargo ?? null, data_prova: c.dataProva ?? antes?.data_prova ?? null,
    contexto: c.contexto ?? antes?.contexto ?? null, prova: c.prova ? JSON.stringify(c.prova) : antes?.prova ?? null,
  };
  plano.novo = !antes;
  plano.concursoAlterado = Boolean(antes) && Object.keys(plano.concurso).some((k) => plano.concurso[k] !== antes[k]);

  function comparar(bloco, tabela, itens) {
    const atuais = todos(tabela);
    let ordem = atuais.size;
    const r = { novos: [], alterados: [], iguais: 0 };
    for (const montar of itens) {
      const { id: itemId, ...campos } = montar(atuais);
      const atual = atuais.get(itemId);
      const linha = { concurso_id: id, id: itemId, ...campos };
      if (!atual) r.novos.push('ordem' in linha ? { ...linha, ordem: ordem++ } : linha);
      else {
        if ('ordem' in linha) linha.ordem = atual.ordem;
        if (Object.keys(linha).some((k) => linha[k] !== atual[k])) r.alterados.push(linha);
        else r.iguais++;
      }
    }
    plano.blocos[bloco] = { tabela, ...r };
    return atuais;
  }

  comparar('disciplinas', 'disciplinas', pacote.disciplinas.map((d) => (atuais) => {
    const a = atuais.get(d.id);
    return { id: d.id, ordem: 0, nome: d.nome, parte_id: d.parteId ?? a?.parte_id ?? null, peso: d.peso ?? a?.peso ?? 1, questoes_na_prova: d.questoesNaProva ?? a?.questoes_na_prova ?? null };
  }));
  comparar('topicos', 'topicos', pacote.disciplinas.flatMap((d) => d.topicos.map((t) => () => ({ id: t.id, disciplina_id: d.id, ordem: 0, nome: t.nome }))));
  comparar('textosApoio', 'textos_apoio', pacote.textosApoio.map((t) => () => ({ id: t.id, conteudo: JSON.stringify(t) })));
  for (const [bloco, tabela] of Object.entries(CONTEUDOS)) {
    const atuais = comparar(bloco, tabela, pacote[bloco].map((i) => () => ({ id: i.id, topico_id: i.topicoId, conteudo: JSON.stringify(i) })));
    if (bloco !== 'questoes') continue;
    for (const q of plano.blocos.questoes.alterados) {
      if (JSON.parse(atuais.get(q.id).conteudo).gabarito !== JSON.parse(q.conteudo).gabarito) plano.gabaritos.push(q.id);
      if (atuais.get(q.id).editada) plano.edicoes.push(q.id);
    }
    plano.duplicadas = acharDuplicadas(atuais, plano.blocos.questoes);
  }
  return plano;
}

function gravar(db, plano) {
  const salvar = (tabela, linha, chave) => {
    const colunas = Object.keys(linha);
    const atualizar = colunas.filter((c) => !chave.includes(c)).map((c) => `${c} = excluded.${c}`);
    return db.prepare(`INSERT INTO ${tabela} (${colunas}) VALUES (${colunas.map(() => '?')}) ON CONFLICT (${chave}) DO UPDATE SET ${atualizar}`);
  };
  salvar('concursos', plano.concurso, ['id']).run(...Object.values(plano.concurso));
  for (const { tabela, novos, alterados } of Object.values(plano.blocos)) {
    const linhas = [...novos, ...alterados];
    if (!linhas.length) continue;
    const comando = salvar(tabela, linhas[0], ['concurso_id', 'id']);
    linhas.forEach((l) => comando.run(...Object.values(l)));
  }

  // Uma questão corrigida deixa de ser suspeita; o histórico é refeito se o gabarito mudou (RN-08).
  const liberar = db.prepare('UPDATE questoes SET suspeita = NULL, editada = 0 WHERE concurso_id = ? AND id = ?');
  plano.blocos.questoes.alterados.forEach((q) => liberar.run(plano.id, q.id));
  const ler = db.prepare('SELECT id, resposta FROM tentativas WHERE concurso_id = ? AND questao_id = ?');
  const refazer = db.prepare('UPDATE tentativas SET resultado = ? WHERE id = ?');
  const alteradas = new Map(plano.blocos.questoes.alterados.map((q) => [q.id, q]));
  for (const id of plano.gabaritos) {
    const questao = JSON.parse(alteradas.get(id).conteudo);
    ler.all(plano.id, id).forEach((t) => refazer.run(corrigir(questao, t.resposta), t.id));
  }
}

export function importar(db, texto, { confirmar = false } = {}) {
  let leitura;
  try {
    leitura = lerJsonc(texto);
  } catch (e) {
    if (!(e instanceof ErroSintaxe)) throw e;
    return { erros: [{ local: `coluna ${e.coluna}`, linha: e.linha, mensagem: e.message }], avisos: [] };
  }
  const executar = () => {
    const { erros, avisos, pacote } = validar(leitura, (id) => lerExistente(db, id));
    if (erros.length) return { erros, avisos };
    const plano = planejar(db, pacote);
    if (confirmar) gravar(db, plano);
    const blocos = Object.fromEntries(Object.entries(plano.blocos).map(([nome, b]) => [nome, { novos: b.novos.length, alterados: b.alterados.length, iguais: b.iguais }]));
    return {
      erros: [], avisos, gravado: confirmar,
      concurso: { id: plano.id, nome: plano.concurso.nome, novo: plano.novo, alterado: plano.concursoAlterado },
      blocos, gabaritosAlterados: plano.gabaritos, edicoesSubstituidas: plano.edicoes, duplicadas: plano.duplicadas,
    };
  };
  return confirmar ? transacao(db, executar) : executar();
}
