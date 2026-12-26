import { acao, api, avisar, deConcurso, dialogo, h, rota } from '../base.js';
import { NOMES_GABARITO } from '../textos.js';

const campo = (rotulo, controle) => h('label', {}, rotulo, controle);
const entrada = (value, extra = {}) => h('input', { type: 'text', ...extra, value: value ?? '' });
const area = (value) => h('textarea', { class: 'curta', value: value ?? '' });
const numero = (value, extra = {}) => entrada(value, { type: 'number', step: 'any', ...extra });
const lerNumero = (no) => (no.value === '' ? undefined : Number(no.value));

// RF-20. `aoSalvar` recebe a questão atualizada.
export async function editarQuestao(concursoId, q, aoSalvar) {
  const c = await api('GET', deConcurso(concursoId));
  const topico = h('select', {}, c.disciplinas.map((d) => h('optgroup', { label: d.nome }, d.topicos.map((t) => h('option', { value: t.id }, t.nome)))));
  topico.value = q.topicoId;
  const enunciado = area(q.enunciado), explicacao = area(q.explicacao), fonte = entrada(q.fonte);
  const dificuldade = h('select', {}, [['', 'Não informada'], ['facil', 'Fácil'], ['media', 'Média'], ['dificil', 'Difícil']].map(([v, t]) => h('option', { value: v }, t)));
  dificuldade.value = q.dificuldade ?? '';
  const alternativas = (q.alternativas ?? []).map((a) => ({ id: a.id, texto: area(a.texto), comentario: area(a.comentario) }));
  const gabarito = h('select', {}, q.tipo === 'certo_errado'
    ? Object.entries(NOMES_GABARITO).map(([v, t]) => h('option', { value: v }, t))
    : alternativas.map((a, n) => h('option', { value: a.id }, `Alternativa ${n + 1}`)));
  gabarito.value = q.gabarito;
  const alerta = h('p', { class: 'mensagem alerta', hidden: true }, 'Mudar o gabarito recalcula o resultado das suas respostas anteriores a esta questão.');
  gabarito.addEventListener('change', () => { alerta.hidden = gabarito.value === q.gabarito; });

  dialogo('Editar questão', h('div', { class: 'formulario' },
    campo('Tópico', topico), campo('Enunciado', enunciado),
    alternativas.map((a, n) => h('fieldset', {}, h('legend', {}, `Alternativa ${n + 1}`), campo('Texto', a.texto), campo('Comentário', a.comentario))),
    campo('Gabarito', gabarito), alerta, campo('Explicação', explicacao), campo('Fonte', fonte), campo('Dificuldade', dificuldade),
  ), (fechar) => h('button', { class: 'primario', type: 'button', onclick: acao(async () => {
    const r = await api('PUT', deConcurso(concursoId, `/questoes/${encodeURIComponent(q.id)}`), {
      topicoId: topico.value, enunciado: enunciado.value, gabarito: gabarito.value, explicacao: explicacao.value, fonte: fonte.value, dificuldade: dificuldade.value,
      ...(alternativas.length && { alternativas: alternativas.map((a) => ({ id: a.id, texto: a.texto.value, comentario: a.comentario.value })) }),
    });
    fechar();
    avisar(r.gabaritoAlterado ? 'Questão salva e respostas anteriores recalculadas.' : 'Questão salva.');
    await aoSalvar(r.questao);
  }) }, 'Salvar'));
}

// RF-05.
export async function telaEditarConcurso(id) {
  const c = await api('GET', deConcurso(id));
  const p = c.prova;
  const nome = entrada(c.nome), orgao = entrada(c.orgao), banca = entrada(c.banca), cargo = entrada(c.cargo);
  const data = entrada(c.dataProva, { type: 'date' }), contexto = area(c.contexto);
  const duracao = numero(p.duracaoMinutos, { min: 1 }), acerto = numero(p.pontosPorAcerto, { min: 0.01 }), erro = numero(p.descontoPorErro, { min: 0 }), minimo = numero(p.notaMinimaTotal);
  const partes = (p.partes ?? []).map((x) => ({ id: x.id, nome: entrada(x.nome), itens: numero(x.itens, { min: 1, step: 1 }), notaMinima: numero(x.notaMinima) }));
  const formulario = h('div', { class: 'formulario' },
    campo('Nome', nome),
    h('div', { class: 'campos' }, campo('Órgão', orgao), campo('Banca', banca), campo('Data da prova', data)),
    campo('Cargo', cargo), campo('Contexto, usado no pedido para a IA', contexto),
    h('h2', {}, 'Regras da prova'),
    h('div', { class: 'campos' }, campo('Duração (minutos)', duracao), campo('Pontos por acerto', acerto), campo('Desconto por erro', erro), campo('Mínimo total', minimo)),
    partes.map((x) => h('fieldset', {}, h('legend', {}, x.nome.value), h('div', { class: 'campos' }, campo('Nome', x.nome), campo('Itens', x.itens), campo('Nota mínima', x.notaMinima)))));
  return [h('h1', {}, 'Editar concurso'), h('p', { class: 'suave' }, 'Mudar a data da prova ajusta as revisões já agendadas.'), formulario,
    h('div', { class: 'linha' }, h('button', { class: 'primario', type: 'button', onclick: acao(async () => {
      for (const i of formulario.querySelectorAll('input')) if (!i.reportValidity()) return;
      await api('PUT', deConcurso(id), {
        nome: nome.value, orgao: orgao.value, banca: banca.value, cargo: cargo.value, dataProva: data.value, contexto: contexto.value,
        prova: { duracaoMinutos: lerNumero(duracao), pontosPorAcerto: lerNumero(acerto), descontoPorErro: lerNumero(erro), notaMinimaTotal: lerNumero(minimo),
          ...(partes.length && { partes: partes.map((x) => ({ id: x.id, nome: x.nome.value, itens: lerNumero(x.itens), notaMinima: lerNumero(x.notaMinima) })) }) },
      });
      avisar('Concurso salvo.');
      location.hash = rota('c', id);
    }) }, 'Salvar'), h('a', { class: 'botao', href: rota('c', id) }, 'Cancelar'))];
}
