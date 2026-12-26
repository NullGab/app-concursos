import { acao, api, avisar, contagemProva, copiar, deConcurso, dialogo, formatarData, h, mostrar, plural, registrarNavegacao, rota } from './base.js';
import { s } from './graficos.js';
import { renderizar } from './markdown.js';
import { iniciarSessao } from './sessao.js';
import { telaDesempenho } from './telas/desempenho.js';
import { editarQuestao, telaEditarConcurso } from './telas/edicao.js';
import { telaFlashcards, telaResumos } from './telas/leitura.js';
import { telaSimulados } from './telas/simulados.js';
import { VERSAO } from './versao.js';
import { NOMES_GABARITO, pedidoParaIA } from './textos.js';

const tela = document.getElementById('tela');
let aoSair = null;

const opcao = (valor, texto) => h('option', { value: valor }, texto);
const seletor = (rotulo, opcoes, atributos = {}) => { const s = h('select', atributos, opcoes); return [h('label', {}, rotulo, s), s]; };

// ---------- Concursos ----------
async function telaConcursos() {
  const concursos = await api('GET', 'concursos');
  if (!concursos.length) {
    return [h('h1', {}, 'Comece importando um concurso'),
      h('p', {}, 'Para conhecer o app, use o concurso fictício em ', h('code', {}, 'exemplos/pacote-exemplo.jsonc'), '. Depois, adapte o arquivo para o seu concurso.'),
      h('a', { class: 'botao primario', href: '#/importar' }, 'Importar arquivo')];
  }
  return [h('h1', {}, 'Meus concursos'), h('p', { class: 'suave' }, 'Cada concurso tem questões, histórico e revisões próprios.'),
    concursos.map((c) => {
      const prova = contagemProva(c.diasAteProva);
      return h('a', { class: 'cartao concurso', href: rota('c', c.id) },
        h('div', {}, h('strong', {}, c.nome), h('p', { class: 'suave' }, c.banca ?? 'Banca não informada'),
          h('p', {}, `${plural(c.questoes, 'questão', 'questões')} · ${plural(c.revisoesPendentes + c.flashcardsPendentes, 'revisão pendente', 'revisões pendentes')}`)),
        h('div', { class: 'contagem' }, h('b', {}, prova.valor), h('span', { class: 'suave pequeno' }, prova.legenda)));
    }),
    h('a', { class: 'botao', href: '#/importar' }, 'Importar arquivo')];
}

// ---------- Painel do concurso ----------
async function telaPainel(id) {
  const c = await api('GET', deConcurso(id));
  const prova = contagemProva(c.diasAteProva);
  const total = c.disciplinas.flatMap((d) => d.topicos).reduce((s, t) => s + t.questoes, 0);

  const estudar = async (filtros, vazio) => {
    const questoes = await api('POST', deConcurso(id, '/sessao'), filtros);
    if (!questoes.length) return avisar(vazio);
    aoSair = iniciarSessao(tela, c, questoes);
  };

  return [
    h('section', { class: 'destaque' },
      h('div', {}, h('h1', {}, c.nome), h('p', {}, [c.orgao, c.banca, c.cargo].filter(Boolean).join(' · '))),
      h('div', { class: 'contagem' }, h('b', {}, prova.valor), h('span', {}, prova.legenda)),
      gabaritoDeDias(c.ritmo)),
    h('section', { class: `cartao ${c.revisoesPendentes ? 'chamada' : ''}` }, h('h2', {}, 'Revisões de hoje'),
      c.revisoesPendentes
        ? [h('p', {}, `${plural(c.revisoesPendentes, 'questão venceu', 'questões venceram')} e ${c.revisoesPendentes === 1 ? 'espera' : 'esperam'} revisão.`),
          h('button', { class: 'primario', type: 'button', onclick: acao(() => estudar({ revisao: true }, 'Nenhuma revisão pendente.')) }, 'Revisar agora')]
        : h('p', { class: 'suave' }, 'Nenhuma questão vencida. As que você responder voltam aqui no dia certo.'),
      c.flashcardsPendentes > 0 && h('p', {}, h('a', { href: rota('c', id, 'flashcards') }, plural(c.flashcardsPendentes, 'flashcard vencido', 'flashcards vencidos')))),
    total ? formularioSessao(c, estudar)
      : h('section', { class: 'cartao' }, h('h2', {}, 'Ainda não há questões'), h('p', {}, 'Copie um pedido pronto, gere as questões na sua IA e importe a resposta.'),
        h('a', { class: 'botao primario', href: rota('c', id, 'gerar') }, 'Gerar com IA')),
    c.suspeitas > 0 && h('p', { class: 'mensagem alerta' }, h('a', { href: rota('c', id, 'suspeitas') }, plural(c.suspeitas, 'questão suspeita', 'questões suspeitas')), ' fora das sessões até você conferir.'),
    h('section', { class: 'cartao' }, h('h2', {}, 'Sobre a prova'), quadroProva(c), c.contexto && renderizar(c.contexto, h)),
    h('div', { class: 'linha' }, h('a', { class: 'botao', href: rota('c', id, 'editar') }, 'Editar concurso'),
      h('button', { class: 'perigo', type: 'button', onclick: () => confirmarExclusao(c) }, 'Excluir este concurso')),
  ];
}

// As duas últimas semanas como uma folha de respostas: dia com estudo, bolha preenchida.
function gabaritoDeDias({ dias, sequencia }) {
  const estudados = dias.filter((d) => d.total).length;
  return h('div', { class: 'gabarito-dias' },
    h('div', { class: 'bolhas', role: 'img', 'aria-label': `Você estudou em ${estudados} dos últimos 14 dias.` }, dias.map((d) => h('span', { class: d.total > 0 && 'cheia', title: `${formatarData(d.dia)}: ${plural(d.total, 'resposta', 'respostas')}` }, d.dia.slice(8)))),
    h('p', {}, sequencia.atual ? `Sequência de ${plural(sequencia.atual, 'dia', 'dias')}${sequencia.hoje ? '.' : '. Responda uma questão hoje para manter.'}` : 'Responda uma questão para preencher o dia de hoje.'));
}

function quadroProva({ prova, dataProva }) {
  const itens = [
    ['Data', dataProva && formatarData(dataProva)],
    ['Duração', prova.duracaoMinutos && `${(prova.duracaoMinutos / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`],
    ['Pontuação', `Acerto +${prova.pontosPorAcerto.toLocaleString('pt-BR')}, erro ${prova.descontoPorErro ? `-${prova.descontoPorErro.toLocaleString('pt-BR')}` : '0'}, em branco 0`],
    ...(prova.partes ?? []).map((p) => [p.nome, [p.itens && `${p.itens} itens`, p.notaMinima !== undefined && `mínimo de ${p.notaMinima} pontos`].filter(Boolean).join(', ')]),
    ['Mínimo total', prova.notaMinimaTotal !== undefined && `${prova.notaMinimaTotal} pontos`],
  ].filter(([, v]) => v);
  return h('table', {}, h('tbody', {}, itens.map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v)))));
}

function formularioSessao(c, estudar) {
  const partes = c.prova.partes ?? [];
  const [campoParte, parte] = seletor('Parte da prova', [opcao('', 'Todas'), partes.map((p) => opcao(p.id, p.nome))]);
  const [campoDisciplina, disciplina] = seletor('Disciplina', []);
  const [campoTopico, topico] = seletor('Tópico', []);
  const [campoSituacao, situacao] = seletor('Situação', [opcao('', 'Todas'), opcao('ineditas', 'Inéditas'), opcao('erradas', 'Erradas na última vez'), opcao('favoritas', 'Favoritas')]);
  const [campoDificuldade, dificuldade] = seletor('Dificuldade', [opcao('', 'Todas'), opcao('facil', 'Fácil'), opcao('media', 'Média'), opcao('dificil', 'Difícil')]);
  const quantidade = h('input', { type: 'number', min: 1, max: 500, value: 20, required: true });

  const listarTopicos = () => {
    const d = c.disciplinas.find((x) => x.id === disciplina.value);
    topico.replaceChildren(opcao('', 'Todos'), ...(d?.topicos ?? []).map((t) => opcao(t.id, `${t.nome} (${t.questoes}, ${plural(t.ineditas, 'inédita', 'inéditas')})`)));
    topico.disabled = !d;
  };
  const listarDisciplinas = () => {
    disciplina.replaceChildren(opcao('', 'Todas'), ...c.disciplinas.filter((d) => !parte.value || d.parteId === parte.value)
      .map((d) => opcao(d.id, `${d.nome} (${d.topicos.reduce((s, t) => s + t.questoes, 0)})`)));
    listarTopicos();
  };
  parte.addEventListener('change', listarDisciplinas);
  disciplina.addEventListener('change', listarTopicos);
  listarDisciplinas();

  return h('section', { class: 'cartao' }, h('h2', {}, 'Nova sessão'),
    h('div', { class: 'campos' }, partes.length > 0 && campoParte, campoDisciplina, campoTopico, campoSituacao, campoDificuldade, h('label', {}, 'Quantidade', quantidade)),
    h('button', { class: 'primario', type: 'button', onclick: acao(async () => {
      if (!quantidade.reportValidity()) return;
      await estudar({ parte: parte.value, disciplina: disciplina.value, topico: topico.value, situacao: situacao.value, dificuldade: dificuldade.value, quantidade: Number(quantidade.value) }, 'Nenhuma questão com esses filtros.');
    }) }, 'Começar'));
}

function confirmarExclusao(c) {
  dialogo(`Excluir "${c.nome}"?`, [
    h('p', {}, 'Questões, histórico e revisões deste concurso serão apagados. Para poder voltar atrás, baixe um backup antes.'),
    h('p', {}, h('a', { class: 'botao', href: '/api/backup', download: true }, 'Baixar backup')),
  ], (fechar) => h('button', { class: 'perigo', type: 'button', onclick: acao(async () => {
    await api('DELETE', deConcurso(c.id));
    fechar();
    avisar('Concurso excluído.');
    location.hash = '#/';
  }) }, 'Excluir'));
}

// ---------- Gerar com IA ----------
async function telaGerar(id) {
  const c = await api('GET', deConcurso(id));
  const [campoTopico, topico] = seletor('Tópico', c.disciplinas.map((d) => h('optgroup', { label: d.nome }, d.topicos.map((t) => opcao(t.id, `${t.nome} (${t.questoes})`)))));
  const [campoTipo, tipo] = seletor('Tipo de questão', [opcao('certo_errado', 'Certo ou errado'), opcao('multipla_escolha', 'Múltipla escolha')]);
  if (!/cebraspe|cespe/i.test(c.banca ?? '')) tipo.value = 'multipla_escolha';
  const numero = (valor, max) => h('input', { type: 'number', min: 0, max, value: valor, required: true });
  const questoes = numero(20, 50), flashcards = numero(0, 50), resumos = numero(0, 3);
  const previa = h('textarea', { readonly: true, 'aria-label': 'Pedido para a IA' });
  const montar = () => {
    const disciplina = c.disciplinas.find((d) => d.topicos.some((t) => t.id === topico.value));
    const p = (n) => String(n).padStart(2, '0');
    const d = new Date();
    // O horário no prefixo evita repetir ids de lotes anteriores.
    const prefixo = `${topico.value}-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    const n = [questoes, flashcards, resumos].map((i) => Math.min(Number(i.max), Math.max(0, Math.floor(Number(i.value) || 0))));
    previa.value = n.some(Boolean) ? pedidoParaIA({ concurso: c, disciplina, topico: disciplina.topicos.find((t) => t.id === topico.value), tipo: tipo.value, questoes: n[0], flashcards: n[1], resumos: n[2], prefixo }) : '';
  };
  [topico, tipo, questoes, flashcards, resumos].forEach((campo) => campo.addEventListener('input', montar));
  montar();
  return [h('h1', {}, 'Gerar com IA'), h('p', { class: 'suave' }, 'O app não usa IA. Copie o pedido, cole na sua ferramenta e importe a resposta.'),
    h('p', { class: 'mensagem alerta' }, 'A IA pode errar leis e gabaritos. Anexe a lei ou o material de referência na conversa e confira a fonte das questões.'),
    h('div', { class: 'campos' }, campoTopico, campoTipo, h('label', {}, 'Questões', questoes), h('label', {}, 'Flashcards', flashcards), h('label', {}, 'Resumos', resumos)),
    previa, h('div', { class: 'linha' },
      h('button', { class: 'primario', type: 'button', onclick: acao(async () => { montar(); if (!previa.value) throw new Error('Peça ao menos um item.'); await copiar(previa.value, 'Pedido copiado.'); }) }, 'Copiar pedido'),
      h('a', { class: 'botao', href: '#/importar' }, 'Importar resposta'))];
}

// ---------- Importação ----------
const BLOCOS = { disciplinas: 'Disciplinas', topicos: 'Tópicos', textosApoio: 'Textos de apoio', questoes: 'Questões', flashcards: 'Flashcards', resumos: 'Resumos' };

const tabelaProblemas = (itens) => h('div', { class: 'rolagem' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Linha'), h('th', {}, 'Local'), h('th', {}, 'Problema'))),
  h('tbody', {}, itens.slice(0, 200).map((e) => h('tr', {}, h('td', {}, String(e.linha)), h('td', {}, h('code', {}, e.local)), h('td', {}, e.mensagem)))),
), itens.length > 200 && h('p', {}, `E mais ${itens.length - 200}.`));

async function telaImportar() {
  const texto = h('textarea', { spellcheck: 'false', 'aria-label': 'Conteúdo do arquivo', placeholder: 'Cole aqui a resposta da IA' });
  const arquivo = h('input', { type: 'file', accept: '.jsonc,.json' });
  const saida = h('div', { 'aria-live': 'polite' });
  texto.addEventListener('input', () => saida.replaceChildren());

  const conferir = async () => {
    if (!texto.value.trim()) throw new Error('Escolha um arquivo ou cole o conteúdo.');
    const conteudo = texto.value;
    mostrarPrevia(await api('POST', 'importacao/previa', { texto: conteudo }), conteudo);
  };
  arquivo.addEventListener('change', async () => {
    if (!arquivo.files[0]) return;
    try { texto.value = await arquivo.files[0].text(); await conferir(); } catch (e) { avisar(e.message); }
    arquivo.value = '';
  });

  function mostrarPrevia(r, conteudo) {
    if (r.erros.length) {
      saida.replaceChildren(h('h2', {}, plural(r.erros.length, 'erro encontrado', 'erros encontrados')), h('p', { class: 'mensagem erro' }, 'Nada foi gravado. Corrija o arquivo e confira de novo.'), tabelaProblemas(r.erros));
      return;
    }
    const blocos = Object.entries(r.blocos).filter(([, b]) => b.novos + b.alterados + b.iguais);
    const mudou = r.concurso.novo || r.concurso.alterado || blocos.some(([, b]) => b.novos + b.alterados);
    mostrar(saida,
      h('h2', {}, r.concurso.novo ? `Criar o concurso "${r.concurso.nome}"` : `Atualizar "${r.concurso.nome}"`),
      r.concurso.alterado && h('p', {}, 'Os dados do concurso também mudam.'),
      blocos.length > 0 && h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Conteúdo'), ['Novos', 'Alterados', 'Iguais'].map((t) => h('th', { class: 'numero' }, t)))),
        h('tbody', {}, blocos.map(([nome, b]) => h('tr', {}, h('td', {}, BLOCOS[nome]), [b.novos, b.alterados, b.iguais].map((n) => h('td', { class: 'numero' }, String(n))))))),
      r.gabaritosAlterados.length > 0 && h('p', { class: 'mensagem alerta' }, `O gabarito muda em: ${r.gabaritosAlterados.join(', ')}. O resultado das suas respostas anteriores será recalculado.`),
      r.edicoesSubstituidas.length > 0 && h('p', { class: 'mensagem alerta' }, `Você editou estas questões no app, e o arquivo vai substituir as suas mudanças: ${r.edicoesSubstituidas.join(', ')}.`),
      r.duplicadas.length > 0 && h('div', { class: 'mensagem alerta' }, h('p', {}, `${plural(r.duplicadas.length, 'questão tem', 'questões têm')} o mesmo enunciado de outra. Se importar, as duas ficam no banco.`),
        h('ul', {}, r.duplicadas.slice(0, 20).map((d) => h('li', {}, `${d.id} é igual a ${d.igualA}`))), r.duplicadas.length > 20 && h('p', {}, `E mais ${r.duplicadas.length - 20}.`)),
      r.avisos.length > 0 && [h('h2', {}, 'Avisos'), tabelaProblemas(r.avisos)],
      h('p', {}),
      mudou ? h('button', { class: 'primario', type: 'button', onclick: acao(async () => {
        const g = await api('POST', 'importacao', { texto: conteudo });
        if (g.erros.length) return mostrarPrevia(g, conteudo);
        avisar('Importação concluída.');
        location.hash = rota('c', g.concurso.id);
      }) }, 'Importar') : h('p', { class: 'mensagem' }, 'Não há nada novo: tudo isso já está gravado.'),
    );
  }

  return [h('h1', {}, 'Importar'), h('p', { class: 'suave' }, 'Você vê o que vai mudar antes de gravar.'),
    h('p', {}, h('label', {}, 'Arquivo .jsonc ou .json', arquivo)), h('p', {}, h('label', {}, 'Ou cole o conteúdo', texto)),
    h('button', { type: 'button', onclick: acao(conferir) }, 'Conferir'), saida];
}

// ---------- Suspeitas ----------
async function telaSuspeitas(id) {
  const lista = await api('GET', deConcurso(id, '/suspeitas'));
  return [h('h1', {}, 'Questões suspeitas'),
    h('p', { class: 'suave' }, 'Editar a questão a corrige e a libera. Se estiver tudo certo, apenas libere.'),
    !lista.length && h('p', {}, 'Nenhuma questão sinalizada.'),
    lista.map((q) => h('section', { class: 'cartao' },
      h('p', { class: 'mensagem alerta' }, h('strong', {}, 'Motivo: '), q.suspeita),
      h('p', { class: 'suave pequeno' }, `${q.disciplina} · ${q.topico} · id `, h('code', {}, q.id)),
      q.textoApoio && h('div', { class: 'apoio' }, renderizar(q.textoApoio.texto, h)),
      renderizar(q.enunciado, h),
      h('p', {}, h('strong', {}, 'Gabarito: '), NOMES_GABARITO[q.gabarito] ?? q.alternativas.find((a) => a.id === q.gabarito).texto),
      renderizar(q.explicacao, h), h('p', {}, h('strong', {}, 'Fonte: '), q.fonte ?? 'não informada'),
      h('div', { class: 'linha' }, h('button', { type: 'button', class: 'primario', onclick: acao(() => editarQuestao(id, q, navegar)) }, 'Editar questão'),
        h('button', { type: 'button', onclick: acao(async () => { await api('PUT', deConcurso(id, `/questoes/${encodeURIComponent(q.id)}/suspeita`), { motivo: null }); avisar('Questão liberada.'); await navegar(); }) }, 'Liberar questão'))))];
}

// ---------- Dados ----------
async function telaDados() {
  const d = await api('GET', 'dados');
  const arquivo = h('input', { type: 'file', accept: '.db' });
  const restaurar = () => {
    const escolhido = arquivo.files[0];
    if (!escolhido) throw new Error('Escolha o arquivo de backup.');
    dialogo('Restaurar este backup?', h('p', {}, `Todos os dados atuais serão substituídos pelos de "${escolhido.name}". Uma cópia dos atuais será guardada na pasta de backups.`),
      (fechar) => h('button', { class: 'perigo', type: 'button', onclick: acao(async () => {
        await api('POST', 'backup/restaurar', escolhido);
        fechar(); avisar('Backup restaurado.'); location.hash = '#/';
      }) }, 'Substituir e restaurar'));
  };
  return [h('h1', {}, 'Dados e backup'),
    h('section', { class: 'cartao' }, h('h2', {}, 'Baixar backup'), h('p', {}, 'Um único arquivo com todos os concursos e o histórico. Guarde uma cópia fora deste PC.'), h('a', { class: 'botao primario', href: '/api/backup', download: true }, 'Baixar backup')),
    h('section', { class: 'cartao' }, h('h2', {}, 'Restaurar backup'), h('p', {}, h('label', {}, 'Arquivo de backup (.db)', arquivo)), h('button', { type: 'button', onclick: acao(restaurar) }, 'Restaurar')),
    h('section', { class: 'cartao' }, h('h2', {}, 'Cópias automáticas'), h('p', {}, 'Uma por dia de uso, com as 7 mais recentes em ', h('code', {}, d.pastaBackups), '.'),
      h('ul', {}, d.automaticos.map((n) => h('li', {}, n)))),
    h('section', { class: 'cartao' }, h('h2', {}, 'Encerrar o app'), h('p', {}, 'O app continua rodando em segundo plano ao fechar a aba. Encerre-o aqui, se quiser.'),
      h('button', { type: 'button', onclick: acao(async () => { await api('POST', 'encerrar'); aoSair?.(); aoSair = null; document.getElementById('navegacao').replaceChildren(); tela.replaceChildren(h('h1', {}, 'App encerrado'), h('p', {}, 'Para voltar, abra-o pelo atalho.')); }) }, 'Encerrar'))];
}

// ---------- Navegação ----------
const TELAS_CONCURSO = { '': telaPainel, simulados: telaSimulados, flashcards: telaFlashcards, resumos: telaResumos, editar: telaEditarConcurso, desempenho: telaDesempenho, gerar: telaGerar, suspeitas: telaSuspeitas };

const ICONES = {
  concursos: 'M4 6h16M4 12h16M4 18h10', importar: 'M12 3v12m-5-5 5 5 5-5M4 20h16', dados: 'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0',
  '': 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4', simulados: 'M12 8v5l3 2M9 2h6M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', flashcards: 'M8 8h12v12H8zM16 8V4H4v12h4',
  resumos: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14', desempenho: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
  gerar: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 17v4M17 19h4', suspeitas: 'M5 21V4M5 5h13l-3 4 3 4H5',
};
const icone = (nome) => s('svg', { class: 'icone', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: ICONES[nome] }));
const GRUPOS = [['Praticar', [['', 'Estudar'], ['simulados', 'Simulados'], ['flashcards', 'Flashcards'], ['resumos', 'Resumos']]], ['Acompanhar', [['desempenho', 'Desempenho']]], ['Conteúdo', [['gerar', 'Gerar com IA'], ['suspeitas', 'Suspeitas']]]];

function desenharNavegacao(partes) {
  const [area, id, sub = ''] = partes;
  const link = (href, texto, nome, ativo) => h('a', { href, 'aria-current': ativo && 'page' }, icone(nome), texto);
  mostrar(document.getElementById('navegacao'),
    h('div', { class: 'nav-geral' }, h('a', { href: '#/', class: 'marca', 'aria-label': 'Concursos, início' }, h('i', {}), h('i', {}), 'Concursos'),
      link('#/', 'Meus concursos', 'concursos', !area), link('#/importar', 'Importar', 'importar', area === 'importar'), link('#/dados', 'Dados', 'dados', area === 'dados')),
    area === 'c' && h('div', { class: 'nav-concurso' }, GRUPOS.map(([titulo, itens]) => h('div', { class: 'nav-grupo' }, h('span', {}, titulo),
      itens.map(([sub2, texto]) => link(sub2 ? rota('c', id, sub2) : rota('c', id), texto, sub2, sub === sub2))))));
  // Na barra estreita, o item ativo pode estar fora da área visível.
  document.querySelector('.nav-concurso [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

let pedido = 0;
async function navegar() {
  const vez = ++pedido;
  aoSair?.();
  aoSair = null;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  desenharNavegacao(partes);
  let conteudo;
  try {
    const [area, id, sub = '', item] = partes;
    const definirSaida = (f) => { if (vez === pedido) aoSair = f; else f(); };
    const abrir = area === 'c' && Object.hasOwn(TELAS_CONCURSO, sub) ? () => TELAS_CONCURSO[sub](id, item, definirSaida) : { undefined: telaConcursos, importar: telaImportar, dados: telaDados }[area];
    conteudo = abrir ? await abrir() : [h('h1', {}, 'Página não encontrada'), h('a', { href: '#/' }, 'Ver concursos')];
  } catch (e) {
    conteudo = [h('h1', {}, 'Não foi possível abrir'), h('p', { class: 'mensagem erro' }, e.message), h('a', { href: '#/' }, 'Ver concursos')];
  }
  if (vez !== pedido) return;
  tela.classList.toggle('ampla', partes[0] === 'c' && partes[2] === 'desempenho');
  mostrar(tela, conteudo);
  const titulo = tela.querySelector('h1')?.textContent;
  document.title = titulo ? `${titulo} | Concursos` : 'Concursos';
  window.scrollTo(0, 0);
}

// Depois de uma atualização, o servidor antigo pode continuar rodando com a página nova.
async function iniciar() {
  const { versao } = await api('GET', 'saude').catch(() => ({ versao: VERSAO }));
  if (versao !== VERSAO) {
    mostrar(tela, h('h1', {}, 'O app foi atualizado'), h('p', {}, 'Encerre a versão antiga e abra o app de novo pelo atalho. Seus dados serão mantidos, com uma cópia de segurança.'),
      h('button', { type: 'button', class: 'primario', onclick: acao(async () => { await api('POST', 'encerrar'); mostrar(tela, h('h1', {}, 'App encerrado'), h('p', {}, 'Agora abra-o pelo atalho.')); }) }, 'Encerrar versão antiga'));
    return;
  }
  registrarNavegacao(navegar);
  window.addEventListener('hashchange', navegar);
  // Uma sessão usa o endereço da tela que a abriu: o link para ele não muda o hash e precisa redesenhar.
  document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[href^="#/"]');
    if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey && link.hash === (location.hash || '#/')) { e.preventDefault(); navegar(); }
  });
  navegar();
}
iniciar();
