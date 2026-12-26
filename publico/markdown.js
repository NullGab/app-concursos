// Subconjunto de Markdown usado nas questões: parágrafos, títulos, listas, citações, tabelas, código e ênfase.
// analisar() é pura (testável sem navegador); renderizar() cria os elementos sem interpretar HTML.

export function analisarLinha(texto) {
  const partes = [];
  const padrao = /`([^`\n]+)`|\*\*(\S(?:[\s\S]*?\S)?)\*\*|(?<![\w*])\*(?=[^\s*])([^*\n]*[^\s*])\*(?![\w*])/g;
  let fim = 0;
  for (const m of texto.matchAll(padrao)) {
    if (m.index > fim) partes.push(texto.slice(fim, m.index));
    if (m[1] !== undefined) partes.push(['code', m[1]]);
    else if (m[2] !== undefined) partes.push(['strong', ...analisarLinha(m[2])]);
    else partes.push(['em', ...analisarLinha(m[3])]);
    fim = m.index + m[0].length;
  }
  if (fim < texto.length) partes.push(texto.slice(fim));
  return partes;
}

const celulas = (linha) => linha.trim().replace(/^\||\|$/g, '').split('|').map((c) => analisarLinha(c.trim()));
const SEPARADOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const ITEM = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/;

export function analisar(texto) {
  const linhas = texto.replace(/\r/g, '').split('\n');
  const blocos = [];
  let i = 0;
  const especial = (n) => /^\s*```|^#{1,6}\s|^\s*>/.test(linhas[n]) || ITEM.test(linhas[n]) || (linhas[n].includes('|') && SEPARADOR.test(linhas[n + 1] ?? '') && linhas[n + 1].includes('|'));

  while (i < linhas.length) {
    const linha = linhas[i];
    if (!linha.trim()) { i++; continue; }
    if (/^\s*```/.test(linha)) {
      const codigo = [];
      for (i++; i < linhas.length && !/^\s*```\s*$/.test(linhas[i]); i++) codigo.push(linhas[i]);
      i++;
      blocos.push({ tipo: 'codigo', texto: codigo.join('\n') });
    } else if (/^#{1,6}\s/.test(linha)) {
      blocos.push({ tipo: 'titulo', nivel: linha.match(/^#+/)[0].length, partes: analisarLinha(linha.replace(/^#+\s+/, '')) });
      i++;
    } else if (/^\s*>/.test(linha)) {
      const citacao = [];
      for (; i < linhas.length && /^\s*>/.test(linhas[i]); i++) citacao.push(linhas[i].replace(/^\s*>\s?/, ''));
      blocos.push({ tipo: 'citacao', blocos: analisar(citacao.join('\n')) });
    } else if (ITEM.test(linha)) {
      const ordenada = Boolean(linha.match(ITEM)[2]);
      const lista = { tipo: 'lista', ordenada, inicio: ordenada ? Number(linha.match(ITEM)[2]) : 1, itens: [] };
      for (let m; i < linhas.length && (m = linhas[i].match(ITEM)) && Boolean(m[2]) === ordenada; i++) lista.itens.push(analisarLinha(m[3]));
      blocos.push(lista);
    } else if (especial(i)) {
      const tabela = { tipo: 'tabela', cabecalho: celulas(linha), linhas: [] };
      for (i += 2; i < linhas.length && linhas[i].includes('|'); i++) tabela.linhas.push(celulas(linhas[i]));
      blocos.push(tabela);
    } else {
      const paragrafo = [linha];
      for (i++; i < linhas.length && linhas[i].trim() && !especial(i); i++) paragrafo.push(linhas[i]);
      blocos.push({ tipo: 'paragrafo', partes: analisarLinha(paragrafo.join('\n')) });
    }
  }
  return blocos;
}

export function renderizar(texto, h) {
  const partes = (lista) => lista.flatMap((p) => {
    if (Array.isArray(p)) return [h(p[0], {}, partes(p.slice(1)))];
    return p.split('\n').flatMap((t, n) => (n ? [h('br'), t] : [t]));
  });
  const bloco = (b) => {
    switch (b.tipo) {
      case 'codigo': return h('pre', {}, h('code', {}, b.texto));
      case 'titulo': return h(b.nivel < 3 ? 'h3' : 'h4', {}, partes(b.partes));
      case 'citacao': return h('blockquote', {}, b.blocos.map(bloco));
      case 'lista': return h(b.ordenada ? 'ol' : 'ul', b.ordenada ? { start: b.inicio } : {}, b.itens.map((i) => h('li', {}, partes(i))));
      case 'tabela': return h('table', {}, h('thead', {}, h('tr', {}, b.cabecalho.map((c) => h('th', {}, partes(c))))), h('tbody', {}, b.linhas.map((l) => h('tr', {}, l.map((c) => h('td', {}, partes(c)))))));
      default: return h('p', {}, partes(b.partes));
    }
  };
  return h('div', { class: 'leitura' }, analisar(texto).map(bloco));
}
