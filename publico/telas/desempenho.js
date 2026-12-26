import { acao, api, deConcurso, formatarData, h, plural, porcentagem, rota } from '../base.js';
import { barra, barras, graficoCalendario, graficoColunas, graficoLinhas, verTabela } from '../graficos.js';
import { iniciarSessao } from '../sessao.js';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const PERIODOS = [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [null, 'Tudo']];
const ABAS = [['', 'Visão geral'], ['materias', 'Por matéria'], ['ritmo', 'Ritmo e memória']];
const RESULTADOS = [{ nome: 'Acertos', classe: 'serie-a' }, { nome: 'Em branco', classe: 'serie-neutra' }, { nome: 'Erros', classe: 'serie-erro' }];

const numero = (n) => n.toLocaleString('pt-BR');
const curta = (d) => d.slice(5).split('-').reverse().join('/');
const mes = (d) => MESES[Number(d.slice(5, 7)) - 1];
const duracao = (ms) => { const min = Math.round(ms / 60_000); return min < 1 && ms > 0 ? '< 1 min' : min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`; };
const segundos = (ms) => { if (ms === null) return '-'; const t = Math.round(ms / 1000); return t < 60 ? `${t} s` : `${Math.floor(t / 60)}min${String(t % 60).padStart(2, '0')}`; };
const pontos = (n) => `${numero(n)} ${Math.abs(n) === 1 ? 'ponto' : 'pontos'}`;

const cartao = (titulo, nota, ...corpo) => h('section', { class: 'cartao' }, h('h2', {}, titulo), nota && h('p', { class: 'suave pequeno' }, nota), corpo);
const vazio = (texto) => h('p', { class: 'vazio' }, texto);

// O período continua escolhido ao trocar de aba ou voltar para a tela.
let periodo = 30;

export async function telaDesempenho(id, aba = '', definirSaida) {
  if (!ABAS.some(([a]) => a === aba)) aba = '';
  const buscar = () => api('GET', deConcurso(id, `/desempenho${periodo ? `?dias=${periodo}` : ''}`));
  let d = await buscar();
  const topo = h('h1', {}, 'Desempenho');
  if (!d.historico) return [topo, h('section', { class: 'cartao vazio' }, h('h2', {}, 'Seus resultados aparecem aqui'), h('p', {}, 'Responda algumas questões para ver evolução, pontos fracos e a projeção da sua nota.'), h('a', { class: 'botao primario', href: rota('c', id) }, 'Começar a estudar'))];

  const treinar = (topico) => acao(async () => {
    const [c, questoes] = await Promise.all([api('GET', deConcurso(id)), api('POST', deConcurso(id, '/sessao'), { topico, quantidade: 20 })]);
    if (!questoes.length) throw new Error('Este tópico não tem questões disponíveis.');
    const tela = document.getElementById('tela');
    tela.classList.remove('ampla');
    definirSaida(iniciarSessao(tela, c, questoes));
  });

  const corpo = h('div', { class: 'painel' });
  const desenhar = () => corpo.replaceChildren(...{ '': visaoGeral, materias, ritmo }[aba](d, id, treinar).flat(Infinity).filter(Boolean));
  const botoes = PERIODOS.map(([valor, texto]) => h('button', { type: 'button', 'aria-pressed': String(valor === periodo), onclick: async (e) => {
    const antes = periodo;
    if (valor === antes) return;
    const marcar = () => botoes.forEach((b, n) => b.setAttribute('aria-pressed', String(PERIODOS[n][0] === periodo)));
    periodo = valor;
    marcar();
    corpo.classList.add('carregando');
    await acao(async () => {
      try { const novo = await buscar(); if (periodo === valor) { d = novo; desenhar(); } }
      catch (erro) { if (periodo === valor) { periodo = antes; marcar(); } throw erro; }
    })(e);
    if (periodo === valor || periodo === antes) corpo.classList.remove('carregando');
  } }, texto));
  desenhar();
  return [topo,
    h('nav', { class: 'abas', 'aria-label': 'Seções do desempenho' }, ABAS.map(([a, t]) => h('a', { href: a ? rota('c', id, 'desempenho', a) : rota('c', id, 'desempenho'), 'aria-current': a === aba && 'page' }, t))),
    aba === 'ritmo' ? h('p', { class: 'suave' }, 'Esta seção considera todo o seu histórico.') : h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Período' }, botoes),
    corpo];
}

// ---------- Visão geral ----------
function variacao(atual, anterior, { formato, limiar = 0, bomSubir = true }) {
  if (atual === null || anterior === null || anterior === undefined) return null;
  const dif = atual - anterior;
  if (Math.abs(dif) <= limiar) return h('span', { class: 'variacao' }, 'Igual ao período anterior');
  const classe = bomSubir === null ? '' : dif > 0 === bomSubir ? 'boa' : 'ruim';
  return h('span', { class: `variacao ${classe}` }, h('b', {}, `${dif > 0 ? '▲' : '▼'} ${formato(Math.abs(dif))}`), ' vs. período anterior');
}
const emPontos = (v) => `${Math.round(v * 100)} p.p.`;

const bloco = (rotulo, valor, detalhe, delta, classe = '') => h('div', { class: `bloco ${classe}` }, h('span', { class: 'rotulo' }, rotulo), h('strong', {}, valor), detalhe && h('span', { class: 'suave pequeno' }, detalhe), delta);

function visaoGeral(d, id, treinar) {
  const { geral: g, anterior: a, serie } = d;
  if (!g.total) return [h('section', { class: 'cartao vazio' }, h('h2', {}, 'Nenhuma resposta neste período'), h('p', {}, 'Escolha um período maior ou faça uma sessão agora.'), h('a', { class: 'botao primario', href: rota('c', id) }, 'Estudar'))];
  const por = { dia: 'dia', semana: 'semana', mes: 'mês' }[serie.unidade];
  const rotulos = (p) => ({ rotulo: serie.unidade === 'mes' ? `${mes(p.inicio)}/${p.inicio.slice(2, 4)}` : curta(p.inicio), titulo: p.inicio === p.fim ? formatarData(p.inicio) : `${curta(p.inicio)} a ${formatarData(p.fim)}` });
  const comRespostas = serie.pontos.filter((p) => p.total);
  const menor = Math.min(0, ...comRespostas.map((p) => p.liquido));

  return [
    h('div', { class: 'blocos' },
      bloco('Aproveitamento líquido', porcentagem(g.liquido), 'já com o desconto por erro', variacao(g.liquido, a?.liquido, { formato: emPontos, limiar: 0.005 }), 'principal'),
      bloco('Taxa de acerto', porcentagem(g.acerto), `${numero(g.acertos)} de ${numero(g.total)}`, variacao(g.acerto, a?.acerto, { formato: emPontos, limiar: 0.005 })),
      bloco('Respostas', numero(g.total), `em ${plural(g.dias, 'dia', 'dias')} de estudo`, variacao(g.total, a?.total, { formato: numero })),
      bloco('Tempo em questões', duracao(g.tempoMs), `${segundos(g.tempoMedioMs)} por questão`, variacao(g.tempoMs, a?.tempoMs, { formato: duracao, limiar: 60_000 }))),
    h('div', { class: 'grade larga' },
      cartao('Evolução do aproveitamento', `Por ${por}. ${serie.unidade === 'dia' ? 'Dias' : 'Períodos'} sem respostas não entram na linha.`,
        graficoLinhas({ rotulo: `Aproveitamento líquido e taxa de acerto por ${por}.`, formato: porcentagem, min: menor, max: 1, passo: menor < -0.5 ? 0.5 : 0.25,
          series: [{ nome: 'Líquido', classe: 'serie-a' }, { nome: 'Taxa de acerto', classe: 'serie-b' }],
          pontos: serie.pontos.map((p) => ({ ...rotulos(p), valores: [p.liquido, p.acerto] })) }),
        verTabela(['Período', 'Líquido', 'Acerto', 'Respostas'], comRespostas.map((p) => [rotulos(p).titulo, porcentagem(p.liquido), porcentagem(p.acerto), numero(p.total)]))),
      cartao('Projeção para a prova', 'Se a prova repetisse seu aproveitamento neste período.', projecao(d.projecao))),
    h('div', { class: 'grade' },
      cartao('Volume de respostas', `Quantas questões você respondeu por ${por}.`,
        graficoColunas({ altura: 280, rotulo: `Acertos, em branco e erros por ${por}.`, series: RESULTADOS, pontos: serie.pontos.map((p) => ({ ...rotulos(p), valores: [p.acertos, p.brancos, p.erros] })) }),
        verTabela(['Período', 'Acertos', 'Em branco', 'Erros'], comRespostas.map((p) => [rotulos(p).titulo, p.acertos, p.brancos, p.erros]))),
      cartao('O que reforçar', 'Tópicos com pelo menos 10 respostas e menos de 70% de acertos.', d.focos.length
        ? h('ul', { class: 'focos' }, d.focos.map((t) => h('li', {}, h('div', {}, h('strong', {}, t.nome), h('span', { class: 'suave pequeno' }, `${t.disciplina} · ${porcentagem(t.acertos / t.total)} de acerto em ${numero(t.total)} respostas`)),
          h('button', { type: 'button', onclick: treinar(t.id), 'aria-label': `Treinar ${t.nome}` }, 'Treinar'))))
        : vazio('Nenhum ponto fraco identificado neste período.'))),
    h('div', { class: 'grade' }, cartaoChutes(d.chutes), cartaoSimulados(d.simulados, id)),
  ];
}

function projecao({ partes, total, minimoRespostas }) {
  if (!partes.length) return vazio('Informe as partes e a quantidade de itens da prova, na importação do concurso, para ver a projeção.');
  return [[...partes, ...(total ? [total] : [])].map((p) => {
    if (p.nota === null) return h('div', { class: 'projecao' }, h('div', { class: 'entre' }, h('strong', {}, p.nome)), barra(p.respostas / minimoRespostas, { classe: 'serie-neutra' }),
      h('span', { class: 'suave pequeno' }, `Faltam ${plural(minimoRespostas - p.respostas, 'resposta', 'respostas')} para estimar.`));
    const passou = p.notaMinima === null ? null : p.nota >= p.notaMinima;
    return h('div', { class: 'projecao' }, h('div', { class: 'entre' }, h('strong', {}, p.nome), h('span', {}, h('b', {}, numero(p.nota)), ` de ${numero(p.maximo)}`)),
      barra(p.nota / p.maximo, { referencia: p.notaMinima === null ? undefined : p.notaMinima / p.maximo }),
      passou !== null && h('span', { class: `pequeno variacao ${passou ? 'boa' : 'ruim'}` }, h('b', {}, passou ? '✓ Acima do mínimo' : '✕ Abaixo do mínimo'), ` de ${pontos(p.notaMinima)}`));
  }), h('p', { class: 'suave pequeno' }, 'É uma estimativa: supõe a mesma mistura de matérias e não garante classificação.')];
}

function cartaoChutes({ acertos, erros, saldo }) {
  const total = acertos + erros;
  return cartao('Vale a pena chutar?', 'Saldo das respostas que você marcou como chute.', total ? [
    h('p', { class: 'numero-grande' }, `${saldo > 0 ? '+' : ''}${pontos(saldo)}`),
    barras([{ nome: 'Acertos', fracao: acertos / total, valor: numero(acertos) }, { nome: 'Erros', fracao: erros / total, valor: numero(erros), classe: 'serie-erro' }]),
    h('p', { class: 'suave pequeno' }, total < 20 ? 'Ainda são poucos chutes para tirar uma conclusão.' : saldo > 0 ? 'Até aqui, chutar rendeu mais que deixar em branco.' : saldo < 0 ? 'Até aqui, deixar em branco teria sido melhor.' : 'Até aqui, chutar deu no mesmo que deixar em branco.')]
    : vazio('Nenhum chute neste período. Use a tecla X para marcar um.'));
}

function cartaoSimulados(lista, id) {
  const nota = (x) => (x.maximo ? x.nota / x.maximo : null);
  const quando = (x) => new Date(x.inicio).toLocaleDateString('pt-BR');
  const situacao = (v) => (v === null ? 'Não comparado' : v ? '✓ Atingido' : '✕ Não atingido');
  const validos = lista.filter((x) => nota(x) !== null);
  return cartao('Simulados', 'Nota como percentual do máximo.', !lista.length
    ? [vazio('Nenhum simulado finalizado neste período.'), h('a', { class: 'botao', href: rota('c', id, 'simulados') }, 'Fazer um simulado')]
    : [validos.length > 1 && graficoLinhas({ rotulo: 'Nota de cada simulado.', altura: 180, formato: porcentagem, min: Math.min(0, ...validos.map(nota)), series: [{ nome: 'Nota', classe: 'serie-a' }],
      pontos: validos.map((x) => ({ rotulo: quando(x).slice(0, 5), titulo: `${quando(x)}: ${numero(x.nota)} de ${numero(x.maximo)}`, valores: [nota(x)] })) }),
    h('div', { class: 'rolagem' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', { class: 'numero' }, 'Nota'), h('th', {}, 'Mínimos'))),
      h('tbody', {}, lista.slice(-5).reverse().map((x) => h('tr', {}, h('td', {}, h('a', { href: rota('c', id, 'simulados', String(x.id)) }, quando(x))), h('td', { class: 'numero' }, `${numero(x.nota)} de ${numero(x.maximo)}`), h('td', {}, situacao(x.atingiuTodos))))))),
    lista.length > 5 && h('a', { href: rota('c', id, 'simulados') }, 'Ver todos os simulados')]);
}

// ---------- Por matéria ----------
const comparacao = (titulo, nota, itens) => cartao(titulo, nota, itens.some((i) => i.total)
  ? barras(itens.filter((i) => i.total).map((i) => ({ nome: i.nome, fracao: i.acerto, valor: porcentagem(i.acerto), detalhe: plural(i.total, 'resposta', 'respostas') })))
  : vazio('Sem respostas neste período.'));

function materias(d, id, treinar) {
  const ordem = h('select', {}, [['edital', 'Ordem do edital'], ['liquido', 'Menor líquido primeiro'], ['respostas', 'Mais respondidas primeiro'], ['cobertura', 'Menor cobertura primeiro']].map(([v, t]) => h('option', { value: v }, t)));
  const lista = h('div');
  const cobertura = (x) => (x.questoes ? x.vistas / x.questoes : null);
  const chaves = { liquido: (x) => x.liquido ?? Infinity, respostas: (x) => -x.total, cobertura: (x) => cobertura(x) ?? Infinity };
  const ordenar = (itens) => { const f = chaves[ordem.value]; return f ? itens.toSorted((a, b) => { const [x, y] = [f(a), f(b)]; return x === y ? 0 : x - y; }) : itens; };
  const medida = (rotulo, valor, classe) => h('div', { class: 'medida' }, h('span', { class: 'suave pequeno' }, rotulo), h('b', {}, porcentagem(valor)), barra(valor ?? 0, { classe }));

  const disciplina = (x) => h('details', { class: 'materia' },
    h('summary', {}, h('div', { class: 'materia-nome' }, h('strong', {}, x.nome), h('span', { class: 'suave pequeno' }, x.questoes ? `${plural(x.total, 'resposta', 'respostas')} · ${numero(x.vistas)} de ${plural(x.questoes, 'questão vista', 'questões vistas')}` : 'Sem questões no banco')),
      medida('Líquido', x.liquido, 'serie-a'), medida('Cobertura', cobertura(x), 'serie-b')),
    h('div', { class: 'rolagem' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Tópico'), ['Acertos', 'Erros', 'Em branco', 'Líquido', 'Vistas'].map((t) => h('th', { class: 'numero' }, t)), h('th', {}, h('span', { class: 'so-leitor' }, 'Ação')))),
      h('tbody', {}, ordenar(x.topicos).map((t) => h('tr', {}, h('td', {}, t.nome, t.pontoFraco && [' ', h('span', { class: 'etiqueta alerta' }, 'Ponto fraco')]),
        [t.acertos, t.erros, t.brancos].map((n) => h('td', { class: 'numero' }, numero(n))), h('td', { class: 'numero' }, porcentagem(t.liquido)), h('td', { class: 'numero' }, `${numero(t.vistas)}/${numero(t.questoes)}`),
        h('td', { class: 'numero' }, t.questoes > 0 && h('button', { type: 'button', class: 'compacto', onclick: treinar(t.id), 'aria-label': `Treinar ${t.nome}` }, 'Treinar'))))))));
  const listar = () => lista.replaceChildren(...d.partes.map((p) => h('section', { class: 'cartao' }, h('div', { class: 'entre' }, h('h2', {}, p.nome), h('span', { class: 'suave' }, `Líquido ${porcentagem(p.liquido)}`)), ordenar(p.disciplinas).map(disciplina))));
  ordem.addEventListener('change', listar);
  listar();
  return [
    h('div', { class: 'entre ordenacao' }, h('p', { class: 'suave pequeno' }, 'Abra uma disciplina para ver os tópicos. A cobertura considera todo o histórico.'), h('label', { class: 'em-linha' }, 'Ordenar', ordem)), lista,
    h('div', { class: 'grade' },
      comparacao('Primeira vez ou repetida', 'A primeira tentativa mostra melhor o que você sabe, sem a ajuda da memória.', d.contato),
      comparacao('Acerto por dificuldade', 'Conforme a dificuldade informada na questão.', d.dificuldades),
      comparacao('Sessões e simulados', 'Taxa de acerto em cada forma de estudo.', d.origem),
      cartao('Tempo médio por resultado', 'Cada resposta conta no máximo 10 minutos.', d.geral.total ? (() => {
        const maior = Math.max(...d.resultados.map((r) => r.tempoMedioMs ?? 0), 1);
        return barras(d.resultados.filter((r) => r.total).map((r) => ({ nome: r.nome, fracao: r.tempoMedioMs / maior, valor: segundos(r.tempoMedioMs), detalhe: plural(r.total, 'resposta', 'respostas') })));
      })() : vazio('Sem respostas neste período.')))];
}

// ---------- Ritmo e memória ----------
const SEMANAS = 26;
function ritmo({ habito, memoria, periodo: { ate } }) {
  const { sequencia, calendario } = habito;
  const porDia = new Map(calendario.map((x) => [x.dia, x]));
  const somar = (dia, n) => { const x = new Date(`${dia}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const segunda = somar(ate, -((new Date(`${ate}T00:00:00Z`).getUTCDay() + 6) % 7));
  const dias = [];
  for (let x = somar(segunda, -7 * (SEMANAS - 1)); x <= ate; x = somar(x, 1)) dias.push(porDia.get(x) ?? { dia: x, total: 0, acertos: 0 });
  const melhor = calendario.reduce((m, x) => (x.total > (m?.total ?? 0) ? x : m), null);
  const ultimos = calendario.filter((x) => x.dia > somar(ate, -30)).length;
  const revisoes = memoria.previsao.reduce((t, x) => t + x.questoes + x.flashcards, 0);
  const totalNiveis = Math.max(...memoria.niveis.map((x) => x.questoes + x.flashcards), 1);
  const horario = (titulo, itens) => cartao(titulo, 'Taxa de acerto e quantidade de respostas.', barras(itens.map((i) => ({ nome: i.nome, fracao: i.acerto ?? 0, valor: porcentagem(i.acerto), detalhe: plural(i.total, 'resposta', 'respostas') }))));
  return [
    h('div', { class: 'blocos' },
      bloco('Sequência atual', plural(sequencia.atual, 'dia', 'dias'), sequencia.hoje ? 'Hoje já conta' : sequencia.atual ? 'Responda uma questão hoje para manter' : 'Responda uma questão para começar', null, 'principal'),
      bloco('Maior sequência', plural(sequencia.recorde, 'dia', 'dias')),
      bloco('Dias estudados', `${ultimos} de 30`, 'nos últimos 30 dias'),
      bloco('Dia mais intenso', plural(melhor.total, 'resposta', 'respostas'), formatarData(melhor.dia))),
    cartao('Calendário de estudo', 'Questões respondidas por dia nas últimas 26 semanas.',
      graficoCalendario({ rotulo: 'Questões respondidas por dia nas últimas 26 semanas.', dias, mes, titulo: (x) => [h('p', {}, formatarData(x.dia)), h('div', {}, h('b', {}, plural(x.total, 'resposta', 'respostas'))), x.total > 0 && h('span', {}, `${porcentagem(x.acertos / x.total)} de acerto`)] }),
      verTabela(['Dia', 'Respostas', 'Acertos'], dias.filter((x) => x.total).reverse().map((x) => [formatarData(x.dia), x.total, x.acertos]))),
    h('div', { class: 'grade' },
      cartao('Revisões nos próximos 14 dias', revisoes ? 'O que já venceu aparece em hoje. Novos erros e acertos mudam a previsão.' : null, revisoes ? [
        graficoColunas({ rotulo: 'Revisões previstas por dia.', doInicio: true, series: [{ nome: 'Questões', classe: 'serie-a' }, { nome: 'Flashcards', classe: 'serie-b' }],
          pontos: memoria.previsao.map((x, n) => ({ rotulo: n ? curta(x.dia) : 'hoje', titulo: n ? formatarData(x.dia) : 'Hoje', valores: [x.questoes, x.flashcards] })) }),
        verTabela(['Dia', 'Questões', 'Flashcards'], memoria.previsao.map((x) => [formatarData(x.dia), x.questoes, x.flashcards]))] : vazio('Nenhuma revisão prevista para os próximos 14 dias.')),
      cartao('Força da memória', 'Questões e flashcards por intervalo de revisão. Quanto maior o intervalo, mais firme o conteúdo.',
        barras(memoria.niveis.map((x) => ({ nome: plural(x.dias, 'dia', 'dias'), fracao: (x.questoes + x.flashcards) / totalNiveis, valor: numero(x.questoes + x.flashcards) }))))),
    h('div', { class: 'grade' }, horario('Por horário', habito.turnos), horario('Por dia da semana', habito.semana))];
}
