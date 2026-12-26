import test from 'node:test';
import assert from 'node:assert/strict';
import { analisar, analisarLinha } from '../publico/markdown.js';
import { pedidoParaIA, questaoParaMarkdown, resumoParaMarkdown } from '../publico/textos.js';
import { abrirBanco } from '../src/banco.js';
import { detalharConcurso } from '../src/estudo.js';
import { importar } from '../src/importacao.js';
import { exemplo } from './apoio.js';

test('Markdown: ênfase, blocos, tabelas e código, sem alterar contas nem SQL', () => {
  assert.deepEqual(analisarLinha('a **b** `c*d` *e*'), ['a ', ['strong', 'b'], ' ', ['code', 'c*d'], ' ', ['em', 'e']]);
  assert.deepEqual(analisarLinha('2 * 3 * 4 e SELECT * FROM t'), ['2 * 3 * 4 e SELECT * FROM t']);
  assert.deepEqual(analisar('# T\ntexto\n- a\n- b\n\n| x | y |\n|---|---|\n| 1 | 2 |\n```sql\nSELECT *\n```').map((b) => b.tipo), ['titulo', 'paragrafo', 'lista', 'tabela', 'codigo']);
  assert.equal(analisar('<img src=x onerror=alert(1)>')[0].partes[0], '<img src=x onerror=alert(1)>');
});

test('CA-08: a cópia usa a ordem exibida e traz gabarito, explicação e fonte', () => {
  const q = { tipo: 'multipla_escolha', disciplina: 'D', topico: 'T', enunciado: 'E?', gabarito: 'a', explicacao: 'X', fonte: 'F', textoApoio: { texto: 'linha 1\n\nlinha 2' }, alternativas: [{ id: 'a', texto: 'um' }, { id: 'b', texto: 'dois' }] };
  assert.equal(questaoParaMarkdown(q, [q.alternativas[1], q.alternativas[0]]),
    '**D · T**\n\n> linha 1\n>\n> linha 2\n\nE?\n\n- **A)** dois\n- **B)** um\n\n**Gabarito:** B) um\n\n**Explicação:** X\n\n**Fonte:** F\n');
});

test('o exemplo contido no pedido para a IA é aceito pela importação', () => {
  const db = abrirBanco(':memory:');
  importar(db, exemplo('pacote-exemplo.jsonc'), { confirmar: true });
  const concurso = detalharConcurso(db, 'exemplo-tecnico-2027');
  const disciplina = concurso.disciplinas[0];
  for (const tipo of ['certo_errado', 'multipla_escolha']) {
    const pedido = pedidoParaIA({ concurso, disciplina, topico: disciplina.topicos[0], tipo, questoes: 1, flashcards: 1, resumos: 1, prefixo: 'x' });
    const r = importar(db, pedido.slice(pedido.indexOf('```json')));
    assert.deepEqual([r.erros, r.avisos], [[], []]);
    assert.equal(r.blocos.questoes.novos, 1);
  }
});

test('RF-39: o resumo copiado leva título e fonte', () => {
  assert.equal(resumoParaMarkdown({ titulo: 'T', conteudo: '## A\ntexto\n', fonte: 'F' }), '# T\n\n## A\ntexto\n\n**Fonte:** F\n');
});
