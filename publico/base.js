// Funções compartilhadas pelas telas. Todo texto entra na página como nó de texto, nunca como HTML.

export function h(nome, atributos = {}, ...filhos) {
  const no = document.createElement(nome);
  for (const [chave, valor] of Object.entries(atributos ?? {})) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (chave.startsWith('on')) no.addEventListener(chave.slice(2), valor);
    else if (chave === 'value') no.value = valor;
    else no.setAttribute(chave, valor === true ? '' : valor);
  }
  no.append(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false));
  return no;
}

// replaceChildren escreveria "null" e "false" na tela; aqui os itens vazios são descartados.
export const mostrar = (no, ...filhos) => no.replaceChildren(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false));

export async function api(metodo, caminho, corpo) {
  const binario = corpo instanceof Blob;
  let resposta;
  try {
    resposta = await fetch(`/api/${caminho}`, {
      method: metodo,
      headers: { 'X-App': 'concursos', ...(corpo && { 'Content-Type': binario ? 'application/octet-stream' : 'application/json' }) },
      body: corpo && (binario ? corpo : JSON.stringify(corpo)),
    });
  } catch {
    throw new Error('O app não está respondendo. Abra-o novamente pelo atalho e recarregue esta página.');
  }
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(dados.erro ?? 'Erro inesperado.');
  return dados;
}

export const rota = (...partes) => `#/${partes.map(encodeURIComponent).join('/')}`;
export const deConcurso = (id, resto = '') => `concursos/${encodeURIComponent(id)}${resto}`;

let relogio;
export function avisar(texto) {
  document.getElementById('avisos').replaceChildren(h('p', {}, texto));
  clearTimeout(relogio);
  relogio = setTimeout(() => document.getElementById('avisos').replaceChildren(), 5000);
}

// Executa a ação de um botão, impedindo cliques repetidos e mostrando falhas.
export const acao = (executar) => async (evento) => {
  const botao = evento.currentTarget;
  botao.disabled = true;
  try { await executar(evento); } catch (e) { avisar(e.message); } finally { botao.disabled = false; }
};

export async function copiar(texto, mensagem) {
  try { await navigator.clipboard.writeText(texto); avisar(mensagem); }
  catch { avisar('O navegador não permitiu copiar.'); }
}

export const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
export const formatarData = (d) => d.split('-').reverse().join('/');
export const porcentagem = (v) => (v === null ? '-' : `${Math.round(v * 100)}%`);

export function contagemProva(dias) {
  if (dias === null) return { valor: '-', legenda: 'sem data de prova' };
  if (dias === 0) return { valor: 'Hoje', legenda: 'é a prova' };
  if (dias < 0) return { valor: String(-dias), legenda: dias === -1 ? 'dia desde a prova' : 'dias desde a prova' };
  return { valor: String(dias), legenda: dias === 1 ? 'dia até a prova' : 'dias até a prova' };
}

// Diz se a tecla pode acionar um atalho da tela, e não um campo, diálogo ou comando do navegador.
export const ehAtalho = (e) => !(e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));

// Redesenha a rota atual. O app.js registra a função para evitar dependência circular.
let redesenhar = async () => {};
export const registrarNavegacao = (f) => { redesenhar = f; };
export const navegarPara = () => redesenhar();

export function dialogo(titulo, corpo, botoes) {
  const d = h('dialog', { 'aria-label': titulo, onclose: () => d.remove() }, h('h2', {}, titulo), corpo,
    h('div', { class: 'linha' }, botoes((valor) => d.close(valor)), h('button', { type: 'button', onclick: () => d.close() }, 'Cancelar')));
  document.body.append(d);
  d.showModal();
  return d;
}

export function pedirMotivo(aoConfirmar) {
  const campo = h('textarea', { required: true, placeholder: 'Ex.: o gabarito não confere com o art. 7º da LGPD' });
  dialogo('Sinalizar questão suspeita', [
    h('p', {}, 'Ela sai das sessões, revisões e estatísticas até ser corrigida ou liberada.'),
    h('p', {}, h('label', {}, 'O que parece errado?', campo)),
  ], (fechar) => h('button', { class: 'primario', type: 'button', onclick: acao(async () => {
    if (!campo.value.trim()) { campo.focus(); throw new Error('Escreva o motivo.'); }
    await aoConfirmar(campo.value);
    fechar();
  }) }, 'Sinalizar'));
}
