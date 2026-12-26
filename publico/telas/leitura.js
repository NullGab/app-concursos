import { acao, api, avisar, copiar, deConcurso, ehAtalho, formatarData, h, mostrar, plural, rota } from '../base.js';
import { renderizar } from '../markdown.js';
import { resumoParaMarkdown } from '../textos.js';

const tela = document.getElementById('tela');
const etiquetaIA = (item) => item.origem === 'ia' && h('span', { class: 'etiqueta', title: 'Confira a fonte' }, 'Gerado por IA');
const chamadaGerar = (id, oque) => [h('p', {}, `Ainda não há ${oque}. Peça na tela Gerar com IA e importe a resposta.`), h('a', { class: 'botao primario', href: rota('c', id, 'gerar') }, 'Gerar com IA')];

// ---------- Flashcards ----------
export async function telaFlashcards(id, _, definirSaida) {
  const topicos = await api('GET', deConcurso(id, '/flashcards'));
  if (!topicos.length) return [h('h1', {}, 'Flashcards'), chamadaGerar(id, 'flashcards')];
  const somar = (campo) => topicos.reduce((s, t) => s + t[campo], 0);
  const topico = h('select', {}, h('option', { value: '' }, 'Todos'), topicos.map((t) => h('option', { value: t.id }, `${t.nome} (${t.total})`)));
  const quais = h('select', {}, h('option', { value: '' }, 'Vencidos e novos'), h('option', { value: 'todos' }, 'Todos, mesmo sem vencer'));
  const quantidade = h('input', { type: 'number', min: 1, max: 500, value: 20, required: true });
  return [h('h1', {}, 'Flashcards'),
    h('p', {}, `${plural(somar('vencidos'), 'vencido', 'vencidos')}, ${plural(somar('novos'), 'novo', 'novos')} e ${somar('total')} no total.`),
    h('section', { class: 'cartao' },
      h('div', { class: 'campos' }, h('label', {}, 'Tópico', topico), h('label', {}, 'Quais', quais), h('label', {}, 'Quantidade', quantidade)),
      h('button', { class: 'primario', type: 'button', onclick: acao(async () => {
        if (!quantidade.reportValidity()) return;
        const cartoes = await api('POST', deConcurso(id, '/flashcards/sessao'), { topico: topico.value, quantidade: Number(quantidade.value), todos: quais.value === 'todos' });
        if (!cartoes.length) throw new Error('Nada vencido nem novo agora. Escolha "Todos" para rever mesmo assim.');
        definirSaida(estudarFlashcards(id, cartoes));
      }) }, 'Começar'))];
}

const AVALIACOES = [['errei', 'Errei', '1'], ['dificil', 'Difícil', '2'], ['acertei', 'Acertei', '3']];

function estudarFlashcards(id, cartoes) {
  const placar = { errei: 0, dificil: 0, acertei: 0 };
  let n = 0, virado = false, enviando = false;

  async function avaliar(avaliacao) {
    if (!virado || enviando) return;
    enviando = true;
    try {
      const r = await api('POST', deConcurso(id, `/flashcards/${encodeURIComponent(cartoes[n].id)}/avaliacoes`), { avaliacao });
      placar[avaliacao]++;
      avisar(r.proximaRevisao ? `Volta em ${formatarData(r.proximaRevisao)}.` : 'Sem nova revisão antes da prova.');
      n++; virado = false;
      if (n < cartoes.length) desenhar(); else encerrar();
    } catch (e) { avisar(e.message); } finally { enviando = false; }
  }
  const virar = () => { virado = true; desenhar(); };

  function desenhar() {
    const f = cartoes[n];
    mostrar(tela,
      h('div', { class: 'linha' }, h('span', { class: 'suave' }, `Flashcard ${n + 1} de ${cartoes.length}`), etiquetaIA(f), h('button', { type: 'button', class: 'pequeno', onclick: encerrar }, 'Encerrar')),
      h('progress', { max: cartoes.length, value: n, 'aria-label': 'Progresso' }),
      h('p', { class: 'suave pequeno' }, `${f.disciplina} · ${f.topico}`),
      h('section', { class: 'cartao flashcard' }, renderizar(f.frente, h), virado && [h('hr'), renderizar(f.verso, h), f.fonte && h('p', { class: 'suave pequeno' }, f.fonte)]),
      h('div', { class: 'linha' }, virado
        ? AVALIACOES.map(([valor, texto, tecla]) => h('button', { type: 'button', onclick: () => avaliar(valor) }, texto, h('kbd', {}, tecla)))
        : h('button', { type: 'button', class: 'primario', onclick: virar }, 'Mostrar resposta', h('kbd', {}, 'Espaço'))));
    tela.focus({ preventScroll: true });
  }
  function teclado(e) {
    if (!ehAtalho(e)) return;
    if ([' ', 'Enter'].includes(e.key) && !virado && !document.activeElement?.closest('button, a')) { e.preventDefault(); virar(); }
    const escolha = AVALIACOES.find(([, , tecla]) => tecla === e.key);
    if (escolha) avaliar(escolha[0]);
  }
  const parar = () => document.removeEventListener('keydown', teclado);
  function encerrar() {
    parar();
    mostrar(tela, h('h1', {}, 'Flashcards encerrados'), h('p', {}, `${plural(placar.acertei, 'acerto', 'acertos')}, ${plural(placar.dificil, 'difícil', 'difíceis')} e ${plural(placar.errei, 'erro', 'erros')}.`),
      h('a', { class: 'botao primario', href: rota('c', id) }, 'Voltar ao concurso'));
  }
  document.addEventListener('keydown', teclado);
  desenhar();
  return parar;
}

// ---------- Resumos ----------
export async function telaResumos(id, resumoId) {
  if (resumoId) {
    const r = await api('GET', deConcurso(id, `/resumos/${encodeURIComponent(resumoId)}`));
    return [h('p', {}, h('a', { href: rota('c', id, 'resumos') }, 'Todos os resumos')), h('h1', {}, r.titulo),
      h('p', { class: 'suave' }, `${r.disciplina} · ${r.topico} `, etiquetaIA(r)),
      h('article', { class: 'cartao' }, renderizar(r.conteudo, h)),
      h('p', {}, h('strong', {}, 'Fonte: '), r.fonte ?? 'não informada'),
      h('button', { type: 'button', class: 'primario', onclick: () => copiar(resumoParaMarkdown(r), 'Resumo copiado. Cole no Obsidian.') }, 'Copiar para o Obsidian')];
  }
  const lista = await api('GET', deConcurso(id, '/resumos'));
  if (!lista.length) return [h('h1', {}, 'Resumos'), chamadaGerar(id, 'resumos')];
  return [h('h1', {}, 'Resumos'), [...Map.groupBy(lista, (r) => r.disciplina)].map(([disciplina, itens]) => [h('h2', {}, disciplina),
    [...Map.groupBy(itens, (r) => r.topico)].map(([topico, seus]) => h('section', { class: 'cartao' }, h('p', { class: 'suave pequeno' }, topico),
      h('ul', {}, seus.map((r) => h('li', {}, h('a', { href: rota('c', id, 'resumos', r.id) }, r.titulo))))))])];
}
