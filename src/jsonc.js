// Leitor de JSONC: aceita comentários e vírgulas finais e guarda a linha de cada valor,
// para que os erros de validação apontem o lugar exato no arquivo.

export class ErroSintaxe extends Error {
  constructor(mensagem, linha, coluna) {
    super(mensagem);
    this.linha = linha;
    this.coluna = coluna;
  }
}

const PROFUNDIDADE_MAXIMA = 50;

// Respostas de IA costumam vir dentro de um bloco ```json. As linhas são mantidas para não mudar a numeração.
function removerCercas(texto) {
  const linhas = texto.replace(/^\uFEFF/, '').split('\n');
  const primeira = linhas.findIndex((l) => l.trim());
  if (primeira < 0 || !/^\s*```\w*\s*$/.test(linhas[primeira])) return linhas.join('\n');
  const ultima = linhas.findLastIndex((l) => l.trim());
  linhas[primeira] = '';
  if (/^\s*```\s*$/.test(linhas[ultima])) linhas[ultima] = '';
  return linhas.join('\n');
}

export function lerJsonc(entrada) {
  const texto = removerCercas(entrada);
  const linhas = new Map();
  let i = 0;
  let linha = 1;
  let inicioLinha = 0;

  const falhar = (mensagem) => { throw new ErroSintaxe(mensagem, linha, i - inicioLinha + 1); };

  function pular() {
    while (i < texto.length) {
      const c = texto[i];
      if (c === '\n') { i++; linha++; inicioLinha = i; }
      else if (c === ' ' || c === '\t' || c === '\r') i++;
      else if (texto.startsWith('//', i)) { while (i < texto.length && texto[i] !== '\n') i++; }
      else if (texto.startsWith('/*', i)) {
        const fim = texto.indexOf('*/', i + 2);
        if (fim < 0) falhar('Comentário aberto com /* e não fechado.');
        while (i < fim + 2) { if (texto[i++] === '\n') { linha++; inicioLinha = i; } }
      } else break;
    }
  }

  function cadeia() {
    let f = i + 1;
    while (f < texto.length && texto[f] !== '"') {
      if (texto[f] === '\n') falhar('Texto sem aspas de fechamento. Quebras de linha devem ser escritas como \\n.');
      f += texto[f] === '\\' ? 2 : 1;
    }
    if (f >= texto.length) falhar('Texto sem aspas de fechamento.');
    let valor;
    try { valor = JSON.parse(texto.slice(i, f + 1)); }
    catch { falhar('Texto com caractere ou escape inválido.'); }
    i = f + 1;
    return valor;
  }

  function valor(caminho, nivel) {
    if (nivel > PROFUNDIDADE_MAXIMA) falhar('Estrutura aninhada demais.');
    pular();
    linhas.set(caminho, linha);
    const c = texto[i];
    if (c === undefined) falhar('O arquivo termina antes do esperado.');
    if (c === '"') return cadeia();

    if (c === '{') {
      const objeto = {};
      i++;
      for (;;) {
        pular();
        if (texto[i] === '}') { i++; return objeto; }
        if (texto[i] !== '"') falhar('Era esperado um nome de campo entre aspas ou "}".');
        const chave = cadeia();
        if (Object.hasOwn(objeto, chave)) falhar(`O campo "${chave}" está repetido no mesmo objeto.`);
        pular();
        if (texto[i] !== ':') falhar(`Era esperado ":" depois de "${chave}".`);
        i++;
        const conteudo = valor(caminho ? `${caminho}.${chave}` : chave, nivel + 1);
        Object.defineProperty(objeto, chave, { value: conteudo, enumerable: true, writable: true, configurable: true });
        pular();
        if (texto[i] === ',') i++;
        else if (texto[i] !== '}') falhar('Era esperado "," ou "}".');
      }
    }

    if (c === '[') {
      const lista = [];
      i++;
      for (;;) {
        pular();
        if (texto[i] === ']') { i++; return lista; }
        lista.push(valor(`${caminho}[${lista.length}]`, nivel + 1));
        pular();
        if (texto[i] === ',') i++;
        else if (texto[i] !== ']') falhar('Era esperado "," ou "]".');
      }
    }

    const simples = /(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w.])/y;
    simples.lastIndex = i;
    const achado = simples.exec(texto);
    if (!achado) falhar(`Valor inválido perto de "${texto.slice(i, i + 15).split('\n')[0]}".`);
    i = simples.lastIndex;
    return JSON.parse(achado[0]);
  }

  const resultado = valor('', 0);
  pular();
  if (i < texto.length) falhar('Há conteúdo depois do fim do arquivo.');
  return { valor: resultado, linhas };
}
