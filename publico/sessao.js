import { acao, api, avisar, copiar, deConcurso, ehAtalho, formatarData, h, mostrar, pedirMotivo, plural, rota } from './base.js';
import { renderizar } from './markdown.js';
import { editarQuestao } from './telas/edicao.js';
import { LETRAS, questaoParaMarkdown } from './textos.js';

const CERTO_ERRADO = [{ id: 'certo', texto: 'Certo', letra: 'C' }, { id: 'errado', texto: 'Errado', letra: 'E' }];

function embaralhar(lista) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

// Conduz a sessão dentro de `tela` e devolve a função que remove o atalho de teclado ao sair.
export function iniciarSessao(tela, concurso, questoes) {
  const placar = { acerto: 0, erro: 0, branco: 0 };
  let posicao = -1;
  let atual;

  const caminho = (q, fim) => deConcurso(concurso.id, `/questoes/${encodeURIComponent(q.id)}/${fim}`);

  function avancar() {
    posicao++;
    if (posicao >= questoes.length) return encerrar();
    const q = questoes[posicao];
    const opcoes = q.tipo === 'certo_errado' ? CERTO_ERRADO
      : (q.embaralhar === false ? q.alternativas : embaralhar(q.alternativas)).map((a, n) => ({ ...a, letra: LETRAS[n] }));
    atual = { q, opcoes, escolha: null, chute: false, inicio: performance.now(), resposta: null, enviando: false };
    desenhar();
    window.scrollTo(0, 0);
    tela.focus({ preventScroll: true });
  }

  function escolher(id) {
    if (atual.resposta || atual.enviando) return;
    atual.escolha = id;
    tela.querySelectorAll('.opcao').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    tela.querySelector('#confirmar').disabled = false;
  }

  function alternarChute() {
    if (atual.resposta || atual.enviando) return;
    atual.chute = !atual.chute;
    desenhar();
  }

  const editar = acao(async () => {
    const vez = atual;
    await editarQuestao(concurso.id, vez.q, (nova) => {
      // Mantém a ordem em que as alternativas estavam na tela.
      Object.assign(vez.q, { fonte: undefined, dificuldade: undefined }, nova);
      vez.opcoes = vez.opcoes.map((o) => ({ ...o, comentario: undefined, ...nova.alternativas?.find((a) => a.id === o.id) }));
      const resultado = vez.escolha === null ? 'branco' : vez.escolha === nova.gabarito ? 'acerto' : 'erro';
      placar[vez.resposta.resultado]--;
      placar[resultado]++;
      vez.resposta.resultado = resultado;
      if (ativa && vez === atual) desenhar();
    });
  });

  async function responder(resposta) {
    const vez = atual;
    if (vez.resposta || vez.enviando) return;
    vez.enviando = true;
    try {
      const r = await api('POST', caminho(vez.q, 'tentativas'), { resposta, chute: vez.chute, tempoMs: performance.now() - vez.inicio });
      vez.escolha = resposta;
      vez.resposta = r;
      placar[r.resultado]++;
      if (tela.isConnected && vez === atual && ativa) desenhar();
    } catch (e) { avisar(e.message); } finally { vez.enviando = false; }
  }

  const copiarQuestao = () => copiar(questaoParaMarkdown(atual.q, atual.opcoes), 'Questão copiada. Cole no Obsidian.');
  const sinalizar = () => {
    const { q } = atual;
    pedirMotivo(async (motivo) => { await api('PUT', caminho(q, 'suspeita'), { motivo }); q.suspeita = motivo; avisar('Questão sinalizada.'); desenhar(); });
  };
  async function favoritar() {
    const { q } = atual;
    try { await api('PUT', caminho(q, 'favorita'), { favorita: !q.favorita }); q.favorita = !q.favorita; desenhar(); } catch (e) { avisar(e.message); }
  }

  function desenhar() {
    const { q, opcoes, escolha, resposta } = atual;
    const botaoOpcao = (o) => {
      const correta = resposta && o.id === q.gabarito;
      const incorreta = resposta && o.id === escolha && !correta;
      const b = h('button', {
        type: 'button', class: `opcao ${correta ? 'correta' : ''} ${incorreta ? 'incorreta' : ''}`, 'data-id': o.id,
        'aria-pressed': String(o.id === escolha), disabled: Boolean(resposta), onclick: () => escolher(o.id),
      }, h('span', { class: 'bolha' }, o.letra), h('div', {}, renderizar(o.texto, h),
        correta && q.tipo === 'multipla_escolha' && h('strong', {}, 'Gabarito'),
        resposta && o.comentario && h('div', { class: 'comentario' }, o.comentario)));
      return b;
    };
    const titulos = { acerto: 'Você acertou', erro: 'Você errou', branco: 'Em branco' };
    const gabarito = opcoes.find((o) => o.id === q.gabarito);

    mostrar(tela,
      h('div', { class: 'linha' },
        h('span', { class: 'suave' }, `Questão ${posicao + 1} de ${questoes.length}`),
        q.origem === 'ia' && h('span', { class: 'etiqueta', title: 'Confira a fonte antes de confiar no gabarito' }, 'Gerada por IA'),
        q.suspeita && h('span', { class: 'etiqueta alerta' }, 'Suspeita'),
        h('button', { type: 'button', class: 'pequeno', onclick: encerrar }, 'Encerrar sessão')),
      h('progress', { max: questoes.length, value: posicao + (resposta ? 1 : 0), 'aria-label': 'Progresso da sessão' }),
      h('p', { class: 'suave pequeno' }, `${q.disciplina} · ${q.topico}`),
      q.textoApoio && h('div', { class: 'apoio' }, renderizar(q.textoApoio.texto, h), q.textoApoio.fonte && h('p', { class: 'suave pequeno' }, q.textoApoio.fonte)),
      renderizar(q.enunciado, h),
      h('div', { class: 'opcoes', role: 'group', 'aria-label': 'Respostas' }, opcoes.map(botaoOpcao)),
      !resposta && h('div', { class: 'linha' },
        h('button', { type: 'button', id: 'confirmar', class: 'primario', disabled: escolha === null, onclick: () => responder(atual.escolha) }, 'Confirmar', h('kbd', {}, 'Enter')),
        h('button', { type: 'button', onclick: () => responder(null) }, 'Deixar em branco', h('kbd', {}, '0')),
        h('button', { type: 'button', 'aria-pressed': String(atual.chute), onclick: alternarChute }, atual.chute ? 'É chute ✓' : 'É chute', h('kbd', {}, 'X'))),
      resposta && h('section', { class: 'cartao', 'aria-live': 'polite' },
        h('p', { class: `resultado ${resposta.resultado}` }, titulos[resposta.resultado], resposta.chute && ' no chute', `. Gabarito: ${q.tipo === 'certo_errado' ? gabarito.texto : gabarito.letra}.`),
        renderizar(q.explicacao, h),
        h('p', {}, h('strong', {}, 'Fonte: '), q.fonte ?? 'não informada'),
        h('p', { class: 'suave pequeno' }, resposta.proximaRevisao ? `Próxima revisão em ${formatarData(resposta.proximaRevisao)}.` : 'Sem nova revisão antes da prova.')),
      h('div', { class: 'linha' },
        resposta && h('button', { type: 'button', class: 'primario', onclick: avancar }, posicao + 1 < questoes.length ? 'Próxima' : 'Ver resultado', h('kbd', {}, 'Enter')),
        resposta && h('button', { type: 'button', onclick: copiarQuestao }, 'Copiar para o Obsidian', h('kbd', {}, 'O')),
        h('button', { type: 'button', 'aria-pressed': String(q.favorita), onclick: favoritar }, q.favorita ? '★ Favorita' : '☆ Favoritar', h('kbd', {}, 'F')),
        resposta && !q.suspeita && h('button', { type: 'button', onclick: sinalizar }, 'Sinalizar suspeita', h('kbd', {}, 'S')),
        resposta && h('button', { type: 'button', onclick: editar }, 'Editar')),
      !resposta && h('p', { class: 'suave pequeno' }, q.tipo === 'certo_errado' ? 'Teclas C e E escolhem a resposta.' : `Teclas A a ${LETRAS[opcoes.length - 1]} escolhem a resposta.`),
    );
  }

  function encerrar() {
    parar();
    const total = placar.acerto + placar.erro + placar.branco;
    const { pontosPorAcerto, descontoPorErro } = concurso.prova;
    const pontos = placar.acerto * pontosPorAcerto - placar.erro * descontoPorErro;
    mostrar(tela, h('h1', {}, 'Sessão encerrada'),
      total ? h('div', { class: 'cartao' },
        h('p', { class: 'resultado' }, `Nota líquida: ${pontos.toLocaleString('pt-BR')} de ${(total * pontosPorAcerto).toLocaleString('pt-BR')}`),
        h('p', {}, `${plural(placar.acerto, 'acerto', 'acertos')}, ${plural(placar.erro, 'erro', 'erros')} e ${placar.branco} em branco.`))
        : h('p', {}, 'Nenhuma questão foi respondida.'),
      h('div', { class: 'linha' }, h('a', { class: 'botao primario', href: rota('c', concurso.id) }, 'Voltar ao concurso'), h('a', { class: 'botao', href: rota('c', concurso.id, 'desempenho') }, 'Ver desempenho')));
    tela.focus({ preventScroll: true });
  }

  function teclado(e) {
    if (!ehAtalho(e)) return;
    const tecla = e.key.toLowerCase();
    if (tecla === 'enter') {
      // Com o foco em outro botão ou link, Enter aciona esse elemento.
      const foco = document.activeElement?.closest('button, a');
      if (foco && !foco.classList.contains('opcao')) return;
      e.preventDefault();
      if (atual.resposta) avancar(); else if (atual.escolha !== null) responder(atual.escolha);
    } else if (tecla === 'f') favoritar();
    else if (atual.resposta) {
      if (tecla === 'o') copiarQuestao();
      if (tecla === 's' && !atual.q.suspeita) { e.preventDefault(); sinalizar(); }
    } else if (tecla === '0') responder(null);
    else if (tecla === 'x') alternarChute();
    else {
      const opcao = atual.opcoes.find((o) => o.letra.toLowerCase() === tecla);
      if (opcao) escolher(opcao.id);
    }
  }
  let ativa = true;
  function parar() { ativa = false; document.removeEventListener('keydown', teclado); }
  document.addEventListener('keydown', teclado);
  avancar();
  return parar;
}
