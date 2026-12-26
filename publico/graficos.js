// Gráficos em SVG, sem dependências. As cores vêm do CSS e nenhum valor existe só na dica: cada gráfico tem sua tabela.
import { h, mostrar } from './base.js';

export function s(nome, atributos = {}, ...filhos) {
  const no = document.createElementNS('http://www.w3.org/2000/svg', nome);
  for (const [k, v] of Object.entries(atributos)) if (v !== undefined && v !== null && v !== false) no.setAttribute(k, v);
  no.append(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false));
  return no;
}

// Desenha na largura real, para o texto não encolher junto com o gráfico.
function responsivo(rotulo, desenhar) {
  const dica = h('div', { class: 'dica', hidden: true });
  const caixa = h('div', { class: 'grafico' });
  let largura = 0;
  new ResizeObserver(([e]) => {
    const nova = Math.floor(e.contentRect.width);
    if (!nova || nova === largura) return;
    largura = nova;
    dica.hidden = true;
    caixa.replaceChildren(interativo(desenhar(largura), rotulo, dica, caixa), dica);
  }).observe(caixa);
  return caixa;
}

// Liga ponteiro e teclado: `achar` converte a posição em um índice, `mover` aplica as setas.
function interativo({ svg, total, inicial = total - 1, achar, mover = passoLinear(total), marcar, conteudo, ancora }, rotulo, dica, caixa) {
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${rotulo} Use as setas para ler os valores.`);
  svg.setAttribute('tabindex', '0');
  let atual = null;
  const focar = (n) => {
    atual = n;
    marcar(n);
    dica.hidden = n === null;
    if (n === null) return;
    mostrar(dica, conteudo(n));
    const [x, y] = ancora(n);
    const metade = dica.offsetWidth / 2;
    dica.style.left = `${Math.min(Math.max(x, metade), Math.max(metade, caixa.clientWidth - metade))}px`;
    dica.style.top = `${y}px`;
  };
  svg.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(); const n = achar(e.clientX - r.left, e.clientY - r.top); if (n !== atual) focar(n); });
  svg.addEventListener('pointerleave', () => focar(null));
  svg.addEventListener('focus', () => { if (svg.matches(':focus-visible')) focar(inicial); });
  svg.addEventListener('blur', () => focar(null));
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return focar(null);
    const n = mover(atual ?? inicial, e.key);
    if (n === null) return;
    e.preventDefault();
    focar(n);
  });
  return svg;
}
const passoLinear = (total) => (n, tecla) => {
  const destino = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: total - 1 }[tecla];
  return destino === undefined ? null : Math.min(total - 1, Math.max(0, destino));
};

const linhaDica = (classe, valor, nome) => h('div', { class: 'dica-linha' }, h('i', { class: classe }), h('b', {}, valor), h('span', {}, nome));

function passoRedondo(bruto) {
  const base = 10 ** Math.floor(Math.log10(bruto));
  return [1, 2, 5, 10].map((m) => m * base).find((p) => p >= bruto);
}

function plano({ largura, altura, min, max, passo, formato, rotulos, inteiros, doInicio }) {
  const m = { topo: 14, base: 26, esq: 44, dir: 14 };
  passo ??= Math.max(inteiros ? 1 : 0, passoRedondo((max - min || 1) / 4));
  const teto = Math.ceil(max / passo - 1e-9) * passo || passo;
  const piso = Math.floor(min / passo + 1e-9) * passo;
  const y = (v) => m.topo + (1 - (v - piso) / (teto - piso)) * (altura - m.topo - m.base);
  const faixa = (largura - m.esq - m.dir) / rotulos.length;
  const x = (n) => m.esq + faixa * (n + 0.5);
  const marcas = Array.from({ length: Math.round((teto - piso) / passo) + 1 }, (_, i) => piso + i * passo);
  // Rótulos do eixo só onde cabem, contando a partir do dia mais próximo de hoje.
  const salto = Math.max(1, Math.ceil(58 / faixa));
  const grade = [
    marcas.map((v) => [s('line', { class: Math.abs(v) < 1e-9 ? 'eixo' : 'linha-grade', x1: m.esq, x2: largura - m.dir, y1: y(v), y2: y(v) }), s('text', { class: 'marca-eixo', x: m.esq - 8, y: y(v) + 4, 'text-anchor': 'end' }, formato(v))]),
    rotulos.map((t, n) => (doInicio ? n : rotulos.length - 1 - n) % salto === 0 && s('text', { class: 'marca-eixo', x: x(n), y: altura - 6, 'text-anchor': 'middle' }, t)),
  ];
  const achar = (px) => Math.min(rotulos.length - 1, Math.max(0, Math.floor((px - m.esq) / faixa)));
  return { m, x, y, faixa, grade, achar, zero: y(Math.max(piso, 0)) };
}

const legenda = (series, linha) => series.length > 1 && h('div', { class: 'legenda' }, series.map((x) => h('span', {}, h('i', { class: `${x.classe} ${linha ? 'traco' : ''}` }), x.nome)));

// `pontos`: [{ rotulo, titulo, valores: [...] }]; valor nulo é um ponto sem dados.
export function graficoLinhas({ rotulo, series, pontos, formato, min = 0, max = 1, passo = 0.25, altura = 240, vazio = 'Sem respostas' }) {
  return h('div', {}, legenda(series, true), responsivo(rotulo, (largura) => {
    const p = plano({ largura, altura, min, max, passo, formato, rotulos: pontos.map((x) => x.rotulo) });
    const guia = s('line', { class: 'guia', y1: p.m.topo, y2: altura - p.m.base, visibility: 'hidden' });
    const destaques = series.map((x) => s('circle', { class: `ponto ${x.classe}`, r: 5, visibility: 'hidden' }));
    const tracos = series.map((x, i) => {
      const cheios = pontos.map((q, n) => [n, q.valores[i]]).filter(([, v]) => v !== null);
      const linha = cheios.map(([n, v], k) => `${k ? 'L' : 'M'}${p.x(n)} ${p.y(v)}`).join('');
      return [i === 0 && cheios.length > 1 && s('path', { class: `area ${x.classe}`, d: `${linha}L${p.x(cheios.at(-1)[0])} ${p.zero}L${p.x(cheios[0][0])} ${p.zero}Z` }),
        s('path', { class: `linha-grafico ${x.classe}`, d: linha }),
        cheios.filter((_, k) => cheios.length <= 12 || k === cheios.length - 1).map(([n, v]) => s('circle', { class: `ponto ${x.classe}`, cx: p.x(n), cy: p.y(v), r: 4 }))];
    });
    return {
      svg: s('svg', { width: largura, height: altura }, p.grade, guia, tracos, destaques), total: pontos.length, achar: p.achar,
      ancora: (n) => [p.x(n), Math.min(...pontos[n].valores.filter((v) => v !== null).map(p.y), altura / 2)],
      marcar: (n) => {
        guia.setAttribute('visibility', n === null ? 'hidden' : 'visible');
        if (n !== null) { guia.setAttribute('x1', p.x(n)); guia.setAttribute('x2', p.x(n)); }
        destaques.forEach((d, i) => {
          const v = n === null ? null : pontos[n].valores[i];
          d.setAttribute('visibility', v === null ? 'hidden' : 'visible');
          if (v !== null) { d.setAttribute('cx', p.x(n)); d.setAttribute('cy', p.y(v)); }
        });
      },
      conteudo: (n) => [h('p', {}, pontos[n].titulo), pontos[n].valores.every((v) => v === null) ? h('span', {}, vazio) : series.map((x, i) => pontos[n].valores[i] !== null && linhaDica(x.classe, formato(pontos[n].valores[i]), x.nome))],
    };
  }));
}

export function graficoColunas({ rotulo, series, pontos, formato = (v) => v.toLocaleString('pt-BR'), altura = 200, doInicio = false }) {
  return h('div', {}, legenda(series), responsivo(rotulo, (largura) => {
    const totais = pontos.map((q) => q.valores.reduce((a, b) => a + b, 0));
    const p = plano({ largura, altura, min: 0, max: Math.max(...totais, 4), inteiros: true, doInicio, formato, rotulos: pontos.map((x) => x.rotulo) });
    const espessura = Math.min(24, Math.max(2, p.faixa * 0.65));
    const fundo = s('rect', { class: 'faixa-ativa', y: p.m.topo, height: altura - p.m.topo - p.m.base, width: p.faixa, rx: 6, visibility: 'hidden' });
    const colunas = pontos.map((q, n) => {
      const ultimo = q.valores.findLastIndex((v) => v > 0);
      let soma = 0;
      return q.valores.map((v, i) => {
        if (!v) return null;
        const baixo = p.y(soma) - (soma ? 2 : 0);
        soma += v;
        const alto = Math.min(p.y(soma), baixo - 1);
        const [e, d, r] = [p.x(n) - espessura / 2, p.x(n) + espessura / 2, i === ultimo ? Math.min(4, espessura / 2, baixo - alto) : 0];
        return s('path', { class: `coluna ${series[i].classe}`, d: `M${e} ${baixo}V${alto + r}Q${e} ${alto} ${e + r} ${alto}H${d - r}Q${d} ${alto} ${d} ${alto + r}V${baixo}Z` });
      });
    });
    return {
      svg: s('svg', { width: largura, height: altura }, fundo, p.grade, colunas), total: pontos.length, achar: p.achar,
      ancora: (n) => [p.x(n), p.y(totais[n])],
      marcar: (n) => { fundo.setAttribute('visibility', n === null ? 'hidden' : 'visible'); if (n !== null) fundo.setAttribute('x', p.x(n) - p.faixa / 2); },
      conteudo: (n) => [h('p', {}, pontos[n].titulo), series.map((x, i) => linhaDica(x.classe, formato(pontos[n].valores[i]), x.nome))],
    };
  }));
}

// Um quadrado por dia, uma coluna por semana. `dias` começa em uma segunda-feira e não tem buracos.
export function graficoCalendario({ rotulo, dias, titulo, mes }) {
  // Faixas fixas: um simulado de 120 questões não apaga a diferença entre os dias comuns.
  const nivel = (n) => [1, 10, 20, 40].filter((minimo) => n >= minimo).length;
  const semanas = Math.ceil(dias.length / 7);
  return h('div', {}, responsivo(rotulo, (largura) => {
    const esq = 34, topo = 20;
    const passo = Math.min(24, (largura - esq) / semanas);
    const lado = passo - 3;
    const celulas = dias.map((d, n) => s('rect', { class: `celula n${nivel(d.total)}`, x: esq + Math.floor(n / 7) * passo, y: topo + (n % 7) * passo, width: lado, height: lado, rx: Math.min(5, lado / 3) }));
    let ultimoX = -99;
    const meses = dias.filter((_, n) => n % 7 === 0).map((d, w, l) => {
      const px = esq + w * passo;
      if ((w && mes(d.dia) === mes(l[w - 1].dia)) || px - ultimoX < 34 || px > largura - 26) return null;
      // O primeiro mês, se for curto demais, cede o lugar ao seguinte.
      if (!w && l.slice(1, Math.ceil(34 / passo)).some((o) => mes(o.dia) !== mes(d.dia))) return null;
      ultimoX = px;
      return s('text', { class: 'marca-eixo', x: px, y: 12 }, mes(d.dia));
    });
    const nomes = [['seg', 0], ['qua', 2], ['sex', 4]].map(([t, n]) => s('text', { class: 'marca-eixo', x: 0, y: topo + n * passo + lado / 2 + 4 }, t));
    let ativo = null;
    return {
      svg: s('svg', { width: largura, height: topo + passo * 7 }, meses, nomes, celulas), total: dias.length,
      achar: (px, py) => { const w = Math.floor((px - esq) / passo), d = Math.floor((py - topo) / passo); const n = w * 7 + d; return w < 0 || d < 0 || d > 6 || n >= dias.length ? null : n; },
      mover: (n, tecla) => { const d = { ArrowRight: 7, ArrowLeft: -7, ArrowUp: -1, ArrowDown: 1 }[tecla]; return d === undefined ? null : dias[n + d] ? n + d : n; },
      ancora: (n) => [esq + Math.floor(n / 7) * passo + lado / 2, topo + (n % 7) * passo],
      marcar: (n) => { ativo?.classList.remove('ativa'); ativo = n === null ? null : celulas[n]; ativo?.classList.add('ativa'); },
      conteudo: (n) => titulo(dias[n]),
    };
  }), h('div', { class: 'legenda' }, ['0', '1 a 9', '10 a 19', '20 a 39', '40 ou mais'].map((t, n) => h('span', {}, h('i', { class: `n${n}` }), t))));
}

const porCento = (v) => `${Math.min(100, Math.max(0, v * 100))}%`;

// Barra horizontal de 0 a 1, com referência opcional. O valor sempre aparece escrito ao lado.
export const barra = (valor, { classe = 'serie-a', referencia } = {}) => s('svg', { class: 'barra', width: '100%', height: referencia === undefined ? 8 : 18, 'aria-hidden': 'true' },
  s('rect', { class: 'trilho', y: referencia === undefined ? 0 : 5, width: '100%', height: 8, rx: 4 }),
  valor > 0 && s('rect', { class: classe, y: referencia === undefined ? 0 : 5, width: porCento(valor), height: 8, rx: 4 }),
  referencia !== undefined && s('line', { class: 'referencia', x1: porCento(referencia), x2: porCento(referencia), y1: 0, y2: 18 }));

export const barras = (itens) => h('div', { class: 'barras' }, itens.map((i) => h('div', { class: 'barra-linha' }, h('span', {}, i.nome), barra(i.fracao, i), h('b', {}, i.valor), i.detalhe !== undefined && h('small', {}, i.detalhe))));

export const verTabela = (cabecalho, linhas) => h('details', { class: 'ver-tabela' }, h('summary', {}, 'Ver tabela'), h('div', { class: 'rolagem' }, h('table', {},
  h('thead', {}, h('tr', {}, cabecalho.map((t, n) => h('th', { class: n > 0 && 'numero' }, t)))),
  h('tbody', {}, linhas.map((l) => h('tr', {}, l.map((v, n) => h('td', { class: n > 0 && 'numero' }, String(v)))))))));
