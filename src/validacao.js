import { dataValida } from './datas.js';

export const VERSAO_FORMATO = 1;

const texto = (extra) => ({ tipo: 'texto', ...extra });
const numero = (extra) => ({ tipo: 'numero', ...extra });
const lista = (extra) => ({ tipo: 'lista', ...extra });
const obrigatorio = { obrigatorio: true };
const ORIGEM = texto({ opcoes: ['ia', 'prova', 'propria'] });

const CAMPOS = {
  pacote: {
    versaoFormato: numero(obrigatorio), concurso: { tipo: 'objeto', ...obrigatorio },
    disciplinas: lista(), textosApoio: lista(), questoes: lista(), flashcards: lista(), resumos: lista(),
  },
  concurso: {
    id: texto(obrigatorio), nome: texto(), orgao: texto(), banca: texto(), cargo: texto(),
    dataProva: texto(), contexto: texto(), prova: { tipo: 'objeto' },
  },
  prova: {
    duracaoMinutos: numero({ min: 1 }), pontosPorAcerto: numero({ min: 0.01 }), descontoPorErro: numero({ min: 0 }),
    notaMinimaTotal: numero(), partes: lista(),
  },
  parte: { id: texto(obrigatorio), nome: texto(obrigatorio), itens: numero({ min: 1, inteiro: true }), notaMinima: numero() },
  disciplina: {
    id: texto(obrigatorio), nome: texto(obrigatorio), parteId: texto(), peso: numero({ min: 0.01 }),
    questoesNaProva: numero({ min: 0, inteiro: true }), topicos: lista(obrigatorio),
  },
  topico: { id: texto(obrigatorio), nome: texto(obrigatorio) },
  textoApoio: { id: texto(obrigatorio), texto: texto(obrigatorio), fonte: texto() },
  questao: {
    id: texto(obrigatorio), topicoId: texto(obrigatorio), textoApoioId: texto(),
    tipo: texto({ ...obrigatorio, opcoes: ['multipla_escolha', 'certo_errado'] }),
    dificuldade: texto({ opcoes: ['facil', 'media', 'dificil'] }),
    enunciado: texto(obrigatorio), alternativas: lista(), gabarito: texto(obrigatorio),
    explicacao: texto(obrigatorio), fonte: texto(), origem: ORIGEM, embaralhar: { tipo: 'logico' },
  },
  alternativa: { id: texto(obrigatorio), texto: texto(obrigatorio), comentario: texto() },
  flashcard: { id: texto(obrigatorio), topicoId: texto(obrigatorio), frente: texto(obrigatorio), verso: texto(obrigatorio), fonte: texto(), origem: ORIGEM },
  resumo: { id: texto(obrigatorio), topicoId: texto(obrigatorio), titulo: texto(obrigatorio), conteudo: texto(obrigatorio), fonte: texto(), origem: ORIGEM },
};

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const TIPOS = {
  texto: [(v) => typeof v === 'string', 'um texto entre aspas'],
  numero: [(v) => typeof v === 'number', 'um número'],
  lista: [Array.isArray, 'uma lista [ ]'],
  objeto: [ehObjeto, 'um objeto { }'],
  logico: [(v) => typeof v === 'boolean', 'true ou false'],
};

// `existente` descreve o que já está gravado no concurso (ou null). Com ele, um arquivo só com questões
// pode usar tópicos e textos de apoio importados antes.
export function validar({ valor, linhas }, buscarExistente = () => null) {
  const erros = [];
  const avisos = [];

  function registrar(destino, caminho, mensagem, item) {
    let c = caminho;
    while (c && !linhas.has(c)) {
      const acima = c.replace(/(\.[^.[\]]+|\[\d+\])$|^[^.[\]]+$/, '');
      c = acima === c ? '' : acima;
    }
    const id = typeof item?.id === 'string' ? ` (id "${item.id}")` : '';
    destino.push({ local: `${caminho || 'arquivo'}${id}`, linha: linhas.get(c) ?? 1, mensagem });
  }
  const erro = (...a) => registrar(erros, ...a);
  const aviso = (...a) => registrar(avisos, ...a);

  function normalizar(tipo, objeto, caminho) {
    if (!ehObjeto(objeto)) { erro(caminho, 'Deve ser um objeto { }.'); return null; }
    const saida = {};
    const em = (campo) => (caminho ? `${caminho}.${campo}` : campo);
    for (const [campo, regra] of Object.entries(CAMPOS[tipo])) {
      const v = objeto[campo];
      if (v === undefined || v === null) {
        if (regra.obrigatorio) erro(em(campo), `O campo "${campo}" é obrigatório.`, objeto);
        continue;
      }
      const [confere, descricao] = TIPOS[regra.tipo];
      if (!confere(v)) { erro(em(campo), `"${campo}" deve ser ${descricao}.`, objeto); continue; }
      if (regra.tipo === 'texto' && !v.trim()) {
        if (regra.obrigatorio) erro(em(campo), `"${campo}" está vazio.`, objeto);
        continue;
      }
      if (regra.opcoes && !regra.opcoes.includes(v)) erro(em(campo), `"${campo}" deve ser um destes: ${regra.opcoes.join(', ')}. Recebido: "${v}".`, objeto);
      if (regra.min !== undefined && v < regra.min) erro(em(campo), `"${campo}" deve ser no mínimo ${regra.min}.`, objeto);
      if (regra.inteiro && !Number.isInteger(v)) erro(em(campo), `"${campo}" deve ser um número inteiro.`, objeto);
      saida[campo] = v;
    }
    for (const campo of Object.keys(objeto)) {
      if (!Object.hasOwn(CAMPOS[tipo], campo)) aviso(em(campo), `O campo "${campo}" não é conhecido e será ignorado.`, objeto);
    }
    return saida;
  }

  function normalizarLista(tipo, itens, caminho, vistos = new Set()) {
    return (itens ?? []).map((item, n) => {
      const local = `${caminho}[${n}]`;
      const saida = normalizar(tipo, item, local);
      if (saida?.id) {
        if (vistos.has(saida.id)) erro(`${local}.id`, `O id "${saida.id}" está repetido.`);
        vistos.add(saida.id);
      }
      return saida;
    }).filter(Boolean);
  }

  const pacote = normalizar('pacote', valor, '');
  if (!pacote) return { erros, avisos, pacote: null };
  if (pacote.versaoFormato !== undefined && pacote.versaoFormato !== VERSAO_FORMATO) {
    erro('versaoFormato', `Versão ${pacote.versaoFormato} não suportada. Use ${VERSAO_FORMATO}.`);
  }

  if (pacote.concurso) {
    pacote.concurso = normalizar('concurso', pacote.concurso, 'concurso');
    const { dataProva, prova } = pacote.concurso;
    if (dataProva && !dataValida(dataProva)) erro('concurso.dataProva', `"${dataProva}" não é uma data válida (AAAA-MM-DD).`);
    if (prova) {
      pacote.concurso.prova = normalizar('prova', prova, 'concurso.prova');
      if (prova.partes !== undefined) pacote.concurso.prova.partes = normalizarLista('parte', pacote.concurso.prova.partes, 'concurso.prova.partes');
    }
  }
  const existente = pacote.concurso?.id ? buscarExistente(pacote.concurso.id) : null;
  if (pacote.concurso?.id && !existente) {
    if (!pacote.concurso.nome) erro('concurso.nome', 'O campo "nome" é obrigatório ao criar um concurso.');
    if (!pacote.disciplinas?.length) erro('disciplinas', 'Informe ao menos uma disciplina ao criar um concurso.');
  }

  const idsTopicos = new Set();
  const disciplinas = normalizarLista('disciplina', pacote.disciplinas, 'disciplinas');
  (pacote.disciplinas ?? []).forEach((original, n) => {
    if (!Array.isArray(original?.topicos)) return;
    const caminho = `disciplinas[${n}].topicos`;
    if (!original.topicos.length) erro(caminho, 'Informe ao menos um tópico.', original);
    const topicos = normalizarLista('topico', original.topicos, caminho, idsTopicos);
    const destino = disciplinas.find((d) => d.id === original.id);
    if (destino) destino.topicos = topicos;
  });
  pacote.disciplinas = disciplinas;

  // Partes da prova: vale o arquivo ou, se ele não as informar, o que já está gravado.
  const partes = new Set((pacote.concurso?.prova ?? existente?.prova)?.partes?.map((p) => p.id));
  const parteDe = new Map(existente?.disciplinas);
  disciplinas.forEach((d) => parteDe.set(d.id, d.parteId ?? parteDe.get(d.id) ?? null));
  for (const [id, parteId] of parteDe) {
    const n = (valor.disciplinas ?? []).findIndex?.((d) => d?.id === id) ?? -1;
    const caminho = n >= 0 ? `disciplinas[${n}].parteId` : 'concurso.prova.partes';
    if (parteId && !partes.has(parteId)) erro(caminho, `A disciplina "${id}" usa a parte "${parteId}", que não existe.`);
    if (!parteId && partes.size) erro(caminho, `A disciplina "${id}" precisa de "parteId", pois a prova tem partes.`);
  }

  pacote.textosApoio = normalizarLista('textoApoio', pacote.textosApoio, 'textosApoio');
  const textos = new Set([...(existente?.textosApoio ?? []), ...pacote.textosApoio.map((t) => t.id)]);
  const topicos = new Set([...(existente?.topicos ?? []), ...idsTopicos]);

  for (const [bloco, tipo] of [['questoes', 'questao'], ['flashcards', 'flashcard'], ['resumos', 'resumo']]) {
    const originais = pacote[bloco] ?? [];
    pacote[bloco] = normalizarLista(tipo, originais, bloco);
    originais.forEach((item, n) => {
      if (typeof item?.topicoId === 'string' && item.topicoId.trim() && !topicos.has(item.topicoId)) {
        erro(`${bloco}[${n}].topicoId`, `O tópico "${item.topicoId}" não existe em "disciplinas" nem no concurso.`, item);
      }
    });
    if (tipo === 'questao') originais.forEach((q, n) => { if (ehObjeto(q)) validarQuestao(q, `questoes[${n}]`, n); });
  }

  function validarQuestao(q, caminho) {
    const destino = pacote.questoes.find((x) => x.id === q.id);
    if (typeof q.textoApoioId === 'string' && q.textoApoioId.trim() && !textos.has(q.textoApoioId)) {
      erro(`${caminho}.textoApoioId`, `O texto de apoio "${q.textoApoioId}" não existe.`, q);
    }
    if (q.tipo === 'certo_errado') {
      if (typeof q.gabarito === 'string' && !['certo', 'errado'].includes(q.gabarito)) erro(`${caminho}.gabarito`, `Em certo/errado, o gabarito deve ser "certo" ou "errado". Recebido: "${q.gabarito}".`, q);
      if (q.alternativas != null) { aviso(`${caminho}.alternativas`, 'Questões certo/errado não usam alternativas; elas serão ignoradas.', q); if (destino) delete destino.alternativas; }
    }
    if (q.tipo === 'multipla_escolha') {
      if (q.alternativas == null) { erro(`${caminho}.alternativas`, 'Múltipla escolha exige "alternativas".', q); return; }
      if (!Array.isArray(q.alternativas)) return;
      if (q.alternativas.length < 2 || q.alternativas.length > 5) erro(`${caminho}.alternativas`, `Informe de 2 a 5 alternativas. Recebidas: ${q.alternativas.length}.`, q);
      const alternativas = normalizarLista('alternativa', q.alternativas, `${caminho}.alternativas`);
      if (typeof q.gabarito === 'string' && q.gabarito.trim() && !alternativas.some((a) => a.id === q.gabarito)) erro(`${caminho}.gabarito`, `O gabarito "${q.gabarito}" não é o id de nenhuma alternativa.`, q);
      if (destino) destino.alternativas = alternativas;
    }
  }

  erros.sort((a, b) => a.linha - b.linha);
  return { erros, avisos, pacote };
}
