import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { hoje } from './datas.js';
import { painelDesempenho, ritmoRecente } from './estatisticas.js';
import * as estudo from './estudo.js';
import * as flashcards from './flashcards.js';
import { importar } from './importacao.js';
import * as simulados from './simulados.js';
import { VERSAO } from '../publico/versao.js';

const { ErroPedido } = estudo;
const PUBLICO = join(import.meta.dirname, '..', 'publico');
const LIMITE = 200 * 1024 * 1024;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const SEGURANCA = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
};

async function lerCorpo(req) {
  const partes = [];
  let total = 0;
  for await (const p of req) {
    total += p.length;
    if (total > LIMITE) throw new ErroPedido('O arquivo é grande demais.', 413);
    partes.push(p);
  }
  return Buffer.concat(partes);
}

async function lerJson(req) {
  let dados;
  try { dados = JSON.parse((await lerCorpo(req)).toString('utf8')); }
  catch (e) { throw e instanceof ErroPedido ? e : new ErroPedido('Pedido inválido.'); }
  if (dados === null || typeof dados !== 'object') throw new ErroPedido('Pedido inválido.');
  return dados;
}

const textoDe = (corpo) => {
  if (typeof corpo.texto !== 'string') throw new ErroPedido('Envie o conteúdo do arquivo.');
  return corpo.texto;
};

export function criarServidor(armazem, { aoEncerrar = () => {} } = {}) {
  const rotas = [
    ['GET', '/api/saude', () => ({ app: 'concursos', versao: VERSAO })],
    ['GET', '/api/concursos', () => estudo.listarConcursos(armazem.db)],
    ['GET', '/api/concursos/:c', ({ c }) => ({ ...estudo.detalharConcurso(armazem.db, c), ritmo: ritmoRecente(armazem.db, c) })],
    ['PUT', '/api/concursos/:c', async ({ c }, req) => { const r = await lerJson(req); estudo.editarConcurso(armazem.db, c, r); }],
    ['DELETE', '/api/concursos/:c', ({ c }) => estudo.excluirConcurso(armazem.db, c)],
    ['GET', '/api/concursos/:c/desempenho', ({ c }, req) => { const dias = new URL(req.url, 'http://localhost').searchParams.get('dias'); return painelDesempenho(armazem.db, c, { dias: dias ? Number(dias) : null }); }],
    ['GET', '/api/concursos/:c/suspeitas', ({ c }) => estudo.listarSuspeitas(armazem.db, c)],
    ['POST', '/api/concursos/:c/sessao', async ({ c }, req) => { const f = await lerJson(req); return estudo.montarSessao(armazem.db, c, f); }],
    ['POST', '/api/concursos/:c/questoes/:q/tentativas', async ({ c, q }, req) => { const r = await lerJson(req); return estudo.responder(armazem.db, c, q, r); }],
    ['PUT', '/api/concursos/:c/questoes/:q/favorita', async ({ c, q }, req) => { const r = await lerJson(req); estudo.marcarFavorita(armazem.db, c, q, r.favorita === true); }],
    ['PUT', '/api/concursos/:c/questoes/:q/suspeita', async ({ c, q }, req) => { const r = await lerJson(req); estudo.marcarSuspeita(armazem.db, c, q, r.motivo ?? null); }],
    ['PUT', '/api/concursos/:c/questoes/:q', async ({ c, q }, req) => { const r = await lerJson(req); return estudo.editarQuestao(armazem.db, c, q, r); }],
    ['GET', '/api/concursos/:c/simulados', ({ c }) => simulados.listar(armazem.db, c)],
    ['POST', '/api/concursos/:c/simulados', async ({ c }, req) => { const r = await lerJson(req); return simulados.criar(armazem.db, c, r); }],
    ['GET', '/api/concursos/:c/simulados/:s', ({ c, s }) => simulados.abrir(armazem.db, c, s)],
    ['DELETE', '/api/concursos/:c/simulados/:s', ({ c, s }) => simulados.descartar(armazem.db, c, s)],
    ['PUT', '/api/concursos/:c/simulados/:s/questoes/:q', async ({ c, s, q }, req) => { const r = await lerJson(req); return simulados.marcar(armazem.db, c, s, q, r); }],
    ['POST', '/api/concursos/:c/simulados/:s/finalizar', ({ c, s }) => simulados.finalizar(armazem.db, c, s)],
    ['POST', '/api/concursos/:c/flashcards/sessao', async ({ c }, req) => { const r = await lerJson(req); return flashcards.montarSessao(armazem.db, c, r); }],
    ['GET', '/api/concursos/:c/flashcards', ({ c }) => flashcards.contar(armazem.db, c)],
    ['POST', '/api/concursos/:c/flashcards/:f/avaliacoes', async ({ c, f }, req) => { const r = await lerJson(req); return flashcards.avaliar(armazem.db, c, f, r.avaliacao); }],
    ['GET', '/api/concursos/:c/resumos', ({ c }) => flashcards.listarResumos(armazem.db, c)],
    ['GET', '/api/concursos/:c/resumos/:r', ({ c, r }) => flashcards.abrirResumo(armazem.db, c, r)],
    ['POST', '/api/importacao/previa', async (_, req) => { const t = textoDe(await lerJson(req)); return importar(armazem.db, t); }],
    ['POST', '/api/importacao', async (_, req) => { const t = textoDe(await lerJson(req)); return importar(armazem.db, t, { confirmar: true }); }],
    ['GET', '/api/dados', () => ({ caminho: armazem.caminho, pastaBackups: armazem.pastaBackups, automaticos: armazem.automaticos() })],
    ['POST', '/api/backup/restaurar', async (_, req) => { const b = await lerCorpo(req); return armazem.restaurar(b); }],
    ['POST', '/api/encerrar', () => { setTimeout(aoEncerrar, 100); }],
  ].map(([metodo, caminho, acao]) => ({ metodo, acao, padrao: new RegExp(`^${caminho.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }));

  const enviar = (res, status, corpo) => {
    res.writeHead(status, { ...SEGURANCA, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(corpo ?? {}));
  };

  async function tratar(req, res) {
    // Só atende a própria máquina: o Host barra DNS rebinding e o cabeçalho próprio barra pedidos de outros sites.
    const porta = req.socket.localPort;
    if (![`localhost:${porta}`, `127.0.0.1:${porta}`].includes(req.headers.host)) throw new ErroPedido('Acesso negado.', 403);
    if (req.method !== 'GET' && req.headers['x-app'] !== 'concursos') throw new ErroPedido('Acesso negado.', 403);

    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith('/api/')) {
      if (pathname !== '/api/saude') armazem.backupDiario();
      if (req.method === 'GET' && pathname === '/api/backup') {
        const bytes = armazem.exportar();
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="backup-concursos-${hoje()}.db"` });
        return res.end(bytes);
      }
      for (const { metodo, padrao, acao } of rotas) {
        const achado = req.method === metodo && padrao.exec(pathname);
        if (!achado) continue;
        let parametros;
        try { parametros = Object.fromEntries(Object.entries(achado.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)])); }
        catch { throw new ErroPedido('Endereço inválido.'); }
        return enviar(res, 200, await acao(parametros, req));
      }
      throw new ErroPedido('Endereço não encontrado.', 404);
    }

    const arquivo = normalize(join(PUBLICO, pathname === '/' ? 'index.html' : pathname));
    if (req.method !== 'GET' || !arquivo.startsWith(PUBLICO + sep) || !TIPOS[extname(arquivo)]) throw new ErroPedido('Não encontrado.', 404);
    let conteudo;
    try { conteudo = await readFile(arquivo); } catch { throw new ErroPedido('Não encontrado.', 404); }
    res.writeHead(200, { ...SEGURANCA, 'Content-Type': TIPOS[extname(arquivo)] });
    res.end(conteudo);
  }

  return createServer((req, res) => tratar(req, res).catch((e) => {
    if (!(e instanceof ErroPedido)) console.error(e);
    if (res.headersSent) return res.destroy();
    enviar(res, e.status ?? 500, { erro: e instanceof ErroPedido ? e.message : 'Erro interno. Veja o arquivo dados/servidor.log.' });
  }));
}
