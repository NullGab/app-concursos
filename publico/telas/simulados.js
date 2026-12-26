import { acao, api, avisar, copiar, deConcurso, dialogo, ehAtalho, h, mostrar, navegarPara, plural, rota } from '../base.js';
import { renderizar } from '../markdown.js';
import { LETRAS, NOMES_GABARITO, questaoParaMarkdown } from '../textos.js';

const tela = document.getElementById('tela');
const pontos = (n) => n.toLocaleString('pt-BR');
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const caminho = (id, s, resto = '') => deConcurso(id, `/simulados/${s}${resto}`);
const relogio = (ms) => { const s = Math.ceil(ms / 1000); const p = (n) => String(n).padStart(2, '0'); return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
const situacao = (v) => (v === null ? 'Não comparado' : v ? 'Atingido' : 'Não atingido');

export async function telaSimulados(id, simuladoId, definirSaida) {
  if (simuladoId) {
    const s = await api('GET', caminho(id, encodeURIComponent(simuladoId)));
    if (s.fim) return telaResultado(id, s);
    if (s.restanteMs > 0) return prova(id, s, definirSaida);
    await api('POST', caminho(id, s.id, '/finalizar'));
    avisar('O tempo acabou enquanto o app estava fechado. O simulado foi corrigido.');
    return telaResultado(id, await api('GET', caminho(id, s.id)));
  }

  const d = await api('GET', deConcurso(id, '/simulados'));
  const campos = d.partes.map((p) => h('input', { type: 'number', min: 0, max: 500, required: true, value: p.itens ?? Math.min(20, p.disponiveis) }));
  const duracao = h('input', { type: 'number', min: 1, max: 1440, required: true, value: d.duracaoMinutos ?? 60 });
  const falta = h('div', { 'aria-live': 'polite' });
  const conferir = () => {
    const curtas = d.partes.filter((p, n) => Number(campos[n].value) > p.disponiveis);
    mostrar(falta, curtas.length > 0 && h('p', { class: 'mensagem alerta' }, `Faltam questões: ${curtas.map((p) => `${p.nome} tem ${p.disponiveis}`).join('; ')}. O simulado usará as que existem, e os mínimos só são comparados em partes completas.`));
  };
  campos.forEach((c) => c.addEventListener('input', conferir));
  conferir();

  return [h('h1', {}, 'Simulados'),
    d.aberto ? h('section', { class: 'cartao' }, h('h2', {}, 'Simulado em andamento'), h('p', {}, 'O cronômetro continua correndo, mesmo com o app fechado.'),
      h('div', { class: 'linha' }, h('a', { class: 'botao primario', href: rota('c', id, 'simulados', String(d.aberto)) }, 'Continuar'),
        h('button', { type: 'button', class: 'perigo', onclick: () => dialogo('Descartar o simulado?', h('p', {}, 'As respostas dele serão apagadas e nada entra no seu histórico.'),
          (fechar) => h('button', { type: 'button', class: 'perigo', onclick: acao(async () => { await api('DELETE', caminho(id, d.aberto)); fechar(); await navegarPara(); }) }, 'Descartar')) }, 'Descartar')))
      : h('section', { class: 'cartao' }, h('h2', {}, 'Novo simulado'),
        h('div', { class: 'campos' }, d.partes.map((p, n) => h('label', {}, `${p.nome} (${p.disponiveis} disponíveis)`, campos[n])), h('label', {}, 'Duração (minutos)', duracao)),
        h('p', { class: 'suave pequeno' }, 'Se o tempo oficial inclui a discursiva, reduza a duração para treinar só as objetivas.'), falta,
        h('button', { type: 'button', class: 'primario', onclick: acao(async () => {
          if (![...campos, duracao].every((c) => c.reportValidity())) return;
          const s = await api('POST', deConcurso(id, '/simulados'), { duracaoMinutos: Number(duracao.value), quantidades: campos.map((c) => Number(c.value)) });
          location.hash = rota('c', id, 'simulados', String(s.id));
        }) }, 'Iniciar')),
    d.realizados.length > 0 && [h('h2', {}, 'Realizados'), h('div', { class: 'cartao rolagem' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', { class: 'numero' }, 'Questões'), h('th', { class: 'numero' }, 'Nota'), h('th', {}, 'Mínimos'))),
      h('tbody', {}, d.realizados.map((s) => h('tr', {}, h('td', {}, h('a', { href: rota('c', id, 'simulados', String(s.id)) }, quando(s.inicio))),
        h('td', { class: 'numero' }, String(s.itens)), h('td', { class: 'numero' }, `${pontos(s.nota)} de ${pontos(s.maximo)}`), h('td', {}, situacao(s.atingiuTodos)))))))]];
}

const opcoesDe = (q) => (q.tipo === 'certo_errado' ? [{ id: 'certo', texto: 'Certo', letra: 'C' }, { id: 'errado', texto: 'Errado', letra: 'E' }] : q.alternativas.map((a, n) => ({ ...a, letra: LETRAS[n] })));
const letraDe = (q, id) => opcoesDe(q).find((o) => o.id === id)?.letra ?? '';

function prova(id, s, definirSaida) {
  const { questoes } = s;
  const fim = performance.now() + s.restanteMs;
  const conteudo = h('div');
  const tempo = h('strong', { class: 'cronometro', role: 'timer' });
  let n = 0, desde = performance.now(), ativa = true, fila = Promise.resolve();

  // As marcações são enviadas em ordem, para que a última escolha sempre prevaleça.
  function marcar(mudanca) {
    if (!ativa) return;
    const q = questoes[n];
    const antes = { resposta: q.resposta, chute: q.chute };
    Object.assign(q, mudanca);
    if (q.resposta === null) q.chute = false;
    const envio = { resposta: q.resposta, chute: q.chute, tempoMs: performance.now() - desde };
    desde = performance.now();
    desenhar();
    fila = fila.then(() => api('PUT', caminho(id, s.id, `/questoes/${encodeURIComponent(q.id)}`), envio)).catch((e) => {
      if (!ativa) return;
      if (q.resposta === envio.resposta && q.chute === envio.chute) Object.assign(q, antes);
      avisar(`Resposta não salva. ${e.message}`);
      desenhar();
    });
  }
  const escolher = (opcao) => marcar({ resposta: questoes[n].resposta === opcao ? null : opcao });
  const irPara = (destino) => { if (destino < 0 || destino >= questoes.length) return; n = destino; desde = performance.now(); desenhar(); window.scrollTo(0, 0); };

  let finalizando = false;
  async function finalizar() {
    if (finalizando) return;
    finalizando = true;
    try {
      await fila;
      await api('POST', caminho(id, s.id, '/finalizar'));
      parar();
      await navegarPara();
    } finally { finalizando = false; }
  }
  function confirmar() {
    const brancos = questoes.filter((q) => q.resposta === null).length;
    dialogo('Finalizar o simulado?', h('p', {}, brancos ? `${plural(brancos, 'questão está', 'questões estão')} em branco e ${brancos === 1 ? 'valerá' : 'valerão'} zero.` : 'Todas as questões estão marcadas.'),
      (fechar) => h('button', { type: 'button', class: 'primario', onclick: acao(async () => { await finalizar(); fechar(); }) }, 'Finalizar'));
  }

  function desenhar() {
    const q = questoes[n];
    mostrar(conteudo,
      h('p', { class: 'suave pequeno' }, [q.parte, q.disciplina].filter(Boolean).join(' · ')),
      q.textoApoio && h('div', { class: 'apoio' }, renderizar(q.textoApoio.texto, h), q.textoApoio.fonte && h('p', { class: 'suave pequeno' }, q.textoApoio.fonte)),
      renderizar(`**${n + 1}.** ${q.enunciado}`, h),
      h('div', { class: 'opcoes', role: 'group', 'aria-label': 'Respostas' }, opcoesDe(q).map((o) => h('button', { type: 'button', class: 'opcao', 'aria-pressed': String(o.id === q.resposta), onclick: () => escolher(o.id) },
        h('span', { class: 'bolha' }, o.letra), h('div', {}, renderizar(o.texto, h))))),
      h('div', { class: 'linha' },
        h('button', { type: 'button', disabled: n === 0, onclick: () => irPara(n - 1) }, 'Anterior', h('kbd', {}, '←')),
        h('button', { type: 'button', class: 'primario', disabled: n === questoes.length - 1, onclick: () => irPara(n + 1) }, 'Próxima', h('kbd', {}, '→')),
        h('button', { type: 'button', disabled: q.resposta === null, onclick: () => marcar({ resposta: null }) }, 'Deixar em branco', h('kbd', {}, '0')),
        h('button', { type: 'button', disabled: q.resposta === null, 'aria-pressed': String(q.chute), onclick: () => marcar({ chute: !q.chute }) }, q.chute ? 'Foi chute ✓' : 'Foi chute', h('kbd', {}, 'X'))),
      h('h2', {}, 'Folha de respostas'),
      h('p', { class: 'suave pequeno' }, `${questoes.filter((x) => x.resposta !== null).length} de ${questoes.length} marcadas`),
      h('div', { class: 'folha' }, questoes.map((x, i) => h('button', { type: 'button', class: x.resposta === null ? '' : 'marcada', 'aria-current': i === n && 'true', 'aria-label': `Questão ${i + 1}, ${x.resposta === null ? 'em branco' : 'marcada'}`, onclick: () => irPara(i) },
        h('span', {}, String(i + 1)), h('b', {}, letraDe(x, x.resposta) || '·')))));
  }

  function teclado(e) {
    if (!ehAtalho(e)) return;
    const tecla = e.key.toLowerCase();
    if (tecla === 'arrowright') irPara(n + 1);
    else if (tecla === 'arrowleft') irPara(n - 1);
    else if (tecla === '0') { if (questoes[n].resposta !== null) marcar({ resposta: null }); }
    else if (tecla === 'x') { if (questoes[n].resposta !== null) marcar({ chute: !questoes[n].chute }); }
    else { const o = opcoesDe(questoes[n]).find((x) => x.letra.toLowerCase() === tecla); if (o) escolher(o.id); }
  }

  function contar() {
    const resta = Math.max(0, fim - performance.now());
    tempo.textContent = relogio(resta);
    tempo.classList.toggle('acabando', resta < 5 * 60_000);
    if (resta > 0 || finalizando) return;
    avisar('Tempo esgotado. Corrigindo o simulado.');
    finalizar().catch((e) => avisar(e.message));
  }
  const intervalo = setInterval(contar, 1000);
  function parar() { ativa = false; clearInterval(intervalo); document.removeEventListener('keydown', teclado); }
  definirSaida(parar);
  document.addEventListener('keydown', teclado);
  contar();
  desenhar();
  return [h('div', { class: 'barra-prova' }, h('span', {}, 'Tempo restante ', tempo), h('button', { type: 'button', onclick: confirmar }, 'Finalizar')), conteudo];
}

function telaResultado(id, s) {
  const r = s.resultado;
  const minimos = [...r.partes.map((p) => [p.nome, p]), ...(r.partes.length > 1 || r.notaMinima !== null ? [['Total', r]] : [])];
  const resumo = { true: ['Você atingiu os mínimos', 'acerto', 'Isso não garante a classificação, que depende dos outros candidatos.'], false: ['Você não atingiu os mínimos', 'erro', null], null: ['Mínimos não comparados', '', r.completo ? 'As regras da prova não definem mínimos.' : 'O simulado teve menos questões que a prova.'] }[r.atingiuTodos];
  const filtro = h('select', {}, [['', 'Todas'], ['erro', 'Só as erradas'], ['branco', 'Só as em branco'], ['chute', 'Só os chutes']].map(([v, t]) => h('option', { value: v }, t)));
  const lista = h('div');
  const nomes = { acerto: 'Acertou', erro: 'Errou', branco: 'Em branco' };
  const resposta = (q, valor) => (valor === null ? 'em branco' : q.tipo === 'certo_errado' ? NOMES_GABARITO[valor] : `${letraDe(q, valor)}) ${q.alternativas.find((a) => a.id === valor)?.texto ?? ''}`);
  const listar = () => {
    const visiveis = s.questoes.map((q, n) => [q, n]).filter(([q]) => !filtro.value || (filtro.value === 'chute' ? q.chute : q.resultado === filtro.value));
    mostrar(lista, !visiveis.length && h('p', {}, 'Nenhuma questão neste filtro.'), visiveis.map(([q, n]) => h('details', { class: 'cartao' },
      h('summary', {}, h('span', { class: `resultado ${q.resultado}` }, `${n + 1}. ${nomes[q.resultado]}`), q.chute && ' (chute)', h('span', { class: 'suave pequeno' }, ` ${q.disciplina} · ${q.topico}`), q.suspeita && [' ', h('span', { class: 'etiqueta alerta' }, 'Suspeita, fora da nota')]),
      q.textoApoio && h('div', { class: 'apoio' }, renderizar(q.textoApoio.texto, h)), renderizar(q.enunciado, h),
      q.alternativas && h('ul', {}, opcoesDe(q).map((o) => h('li', {}, `${o.letra}) ${o.texto}`, o.comentario && h('div', { class: 'comentario' }, o.comentario)))),
      h('p', {}, h('strong', {}, 'Sua resposta: '), resposta(q, q.resposta)), h('p', {}, h('strong', {}, 'Gabarito: '), resposta(q, q.gabarito)),
      renderizar(q.explicacao, h), h('p', {}, h('strong', {}, 'Fonte: '), q.fonte ?? 'não informada'),
      h('button', { type: 'button', onclick: () => copiar(questaoParaMarkdown(q), 'Questão copiada. Cole no Obsidian.') }, 'Copiar para o Obsidian'))));
  };
  filtro.addEventListener('change', listar);
  listar();
  const linha = (x, classe) => h('tr', { class: classe }, h('td', {}, x.nome), [x.acertos, x.erros, x.brancos].map((v) => h('td', { class: 'numero' }, String(v))), h('td', { class: 'numero' }, `${pontos(x.nota)} de ${pontos(x.maximo)}`));

  return [h('p', {}, h('a', { href: rota('c', id, 'simulados') }, 'Todos os simulados')), h('h1', {}, `Simulado de ${quando(s.inicio)}`),
    h('section', { class: 'cartao' }, h('p', { class: `resultado ${resumo[1]}` }, resumo[0]), h('p', {}, `Nota ${pontos(r.nota)} de ${pontos(r.maximo)}, já com o desconto por erro.`), resumo[2] && h('p', { class: 'suave' }, resumo[2]),
      r.anuladas > 0 && h('p', {}, `${plural(r.anuladas, 'questão suspeita ficou', 'questões suspeitas ficaram')} fora da nota.`)),
    h('div', { class: 'rolagem' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Parte'), h('th', { class: 'numero' }, 'Nota'), h('th', { class: 'numero' }, 'Mínimo'), h('th', {}, 'Situação'))),
      h('tbody', {}, minimos.map(([nome, p]) => h('tr', {}, h('td', {}, nome), h('td', { class: 'numero' }, pontos(p.nota)), h('td', { class: 'numero' }, p.notaMinima === null ? '-' : pontos(p.notaMinima)), h('td', {}, p.notaMinima === null ? 'Sem mínimo' : situacao(p.atingiu))))))),
    h('h2', {}, 'Por disciplina'), h('div', { class: 'rolagem' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Disciplina'), ['Acertos', 'Erros', 'Em branco', 'Nota'].map((t) => h('th', { class: 'numero' }, t)))),
      h('tbody', {}, r.partes.filter((p) => p.itens).map((p) => [linha(p, 'disciplina'), p.disciplinas.map((d) => linha(d, 'topico'))])))),
    h('h2', {}, 'Correção'), h('p', {}, h('label', {}, 'Mostrar', filtro)), lista];
}
