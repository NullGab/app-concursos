import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Armazem } from '../src/backup.js';
import { ID_APLICACAO, MIGRACOES } from '../src/banco.js';
import { importar } from '../src/importacao.js';
import { desempenho, listarConcursos, montarSessao, responder } from '../src/estudo.js';
import { criarServidor } from '../src/web.js';
import { json, pacote } from './apoio.js';

function novo(t) {
  const pasta = mkdtempSync(join(tmpdir(), 'concursos-'));
  const armazem = new Armazem(pasta);
  t.after(() => { armazem.fechar(); rmSync(pasta, { recursive: true }); });
  return armazem;
}

test('CA-07: restaurar em uma instalação vazia traz concursos, histórico e revisões', (t) => {
  const a = novo(t);
  importar(a.db, json(pacote()), { confirmar: true });
  responder(a.db, 'c1', 'q1', { resposta: 'certo' }, new Date('2027-01-01T12:00:00'));
  const b = novo(t);
  b.restaurar(a.exportar());
  assert.equal(listarConcursos(b.db)[0].nome, 'Concurso 1');
  assert.equal(desempenho(b.db, 'c1').geral.acertos, 1);
  assert.equal(montarSessao(b.db, 'c1', { revisao: true }, '2027-01-02').length, 1);
});

test('restaurar guarda uma cópia dos dados substituídos', (t) => {
  const a = novo(t);
  const vazio = a.exportar();
  importar(a.db, json(pacote()), { confirmar: true });
  const { copiaAnterior } = a.restaurar(vazio);
  assert.equal(listarConcursos(a.db).length, 0);
  assert.ok(readdirSync(a.pastaBackups).some((n) => copiaAnterior.endsWith(n)));
});

test('arquivo inválido é recusado e os dados atuais permanecem', (t) => {
  const a = novo(t);
  importar(a.db, json(pacote()), { confirmar: true });
  for (const ruim of [Buffer.from('não sou um banco'), Buffer.alloc(0), a.exportar().subarray(0, 5000)]) assert.throws(() => a.restaurar(ruim), /backup/);
  assert.equal(listarConcursos(a.db).length, 1);
});

test('RF-33: um backup automático por dia, mantendo os 7 mais recentes', (t) => {
  const a = novo(t);
  for (let d = 1; d <= 9; d++) { a.backupDiario(`2027-01-0${d}`); a.backupDiario(`2027-01-0${d}`); }
  assert.equal(a.automaticos().length, 7);
  assert.equal(a.automaticos()[0], 'auto-2027-01-09.db');
});

test('o servidor recusa outros sites e arquivos fora da pasta pública', async (t) => {
  const servidor = criarServidor(novo(t));
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  t.after(() => servidor.close());
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const post = (headers) => fetch(`${base}/api/importacao`, { method: 'POST', headers, body: JSON.stringify({ texto: json(pacote()) }) });
  assert.equal((await post({})).status, 403);
  assert.equal((await post({ 'X-App': 'concursos' })).status, 200);
  assert.equal((await fetch(`${base}/..%2fpackage.json`)).status, 404);
  assert.equal((await fetch(`${base}/api/concursos/%zz`)).status, 400);
  assert.equal((await fetch(`${base}/api/concursos/nada`)).status, 404);
  assert.equal((await (await fetch(`${base}/api/concursos`)).json()).length, 1);
});

test('atualizar um banco da versão 1 preserva os dados e guarda uma cópia antes', async (t) => {
  const { DatabaseSync } = await import('node:sqlite');
  const pasta = mkdtempSync(join(tmpdir(), 'concursos-'));
  t.after(() => rmSync(pasta, { recursive: true }));
  const antigo = new DatabaseSync(join(pasta, 'concursos.db'));
  antigo.exec(`${MIGRACOES[0]}; PRAGMA application_id = ${ID_APLICACAO}; PRAGMA user_version = 1;
    INSERT INTO concursos (id, nome) VALUES ('c1', 'Antigo');
    INSERT INTO disciplinas VALUES ('c1', 'd1', 0, 'D', NULL, 1, NULL);
    INSERT INTO topicos VALUES ('c1', 't1', 'd1', 0, 'T');
    INSERT INTO questoes VALUES ('c1', 'q1', 't1', '{"id":"q1","tipo":"certo_errado","gabarito":"certo"}', 0, NULL);
    INSERT INTO tentativas VALUES (1, 'c1', 'q1', '2027-01-01T00:00:00Z', 'certo', 'acerto', 10);`);
  antigo.close();
  const a = new Armazem(pasta);
  assert.equal(desempenho(a.db, 'c1').geral.acertos, 1);
  a.fechar();
  new Armazem(pasta).fechar();
  assert.equal(readdirSync(a.pastaBackups).filter((n) => n.startsWith('antes-da-atualizacao')).length, 1);
});
