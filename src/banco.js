import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const ID_APLICACAO = 0x434f4e43; // "CONC"

// Cada posição leva o banco à versão seguinte. Nunca altere uma migração já usada: acrescente outra.
export const MIGRACOES = [`
  CREATE TABLE concursos (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, orgao TEXT, banca TEXT, cargo TEXT,
    data_prova TEXT, contexto TEXT, prova TEXT
  ) STRICT;
  CREATE TABLE disciplinas (
    concurso_id TEXT NOT NULL REFERENCES concursos ON DELETE CASCADE, id TEXT NOT NULL,
    ordem INTEGER NOT NULL, nome TEXT NOT NULL, parte_id TEXT, peso REAL NOT NULL, questoes_na_prova INTEGER,
    PRIMARY KEY (concurso_id, id)
  ) STRICT;
  CREATE TABLE topicos (
    concurso_id TEXT NOT NULL, id TEXT NOT NULL, disciplina_id TEXT NOT NULL,
    ordem INTEGER NOT NULL, nome TEXT NOT NULL,
    PRIMARY KEY (concurso_id, id),
    FOREIGN KEY (concurso_id, disciplina_id) REFERENCES disciplinas ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE textos_apoio (
    concurso_id TEXT NOT NULL REFERENCES concursos ON DELETE CASCADE, id TEXT NOT NULL, conteudo TEXT NOT NULL,
    PRIMARY KEY (concurso_id, id)
  ) STRICT;
  CREATE TABLE questoes (
    concurso_id TEXT NOT NULL, id TEXT NOT NULL, topico_id TEXT NOT NULL, conteudo TEXT NOT NULL,
    favorita INTEGER NOT NULL DEFAULT 0, suspeita TEXT,
    PRIMARY KEY (concurso_id, id),
    FOREIGN KEY (concurso_id, topico_id) REFERENCES topicos ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX questoes_topico ON questoes (concurso_id, topico_id);
  CREATE TABLE flashcards (
    concurso_id TEXT NOT NULL, id TEXT NOT NULL, topico_id TEXT NOT NULL, conteudo TEXT NOT NULL,
    PRIMARY KEY (concurso_id, id),
    FOREIGN KEY (concurso_id, topico_id) REFERENCES topicos ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX flashcards_topico ON flashcards (concurso_id, topico_id);
  CREATE TABLE resumos (
    concurso_id TEXT NOT NULL, id TEXT NOT NULL, topico_id TEXT NOT NULL, conteudo TEXT NOT NULL,
    PRIMARY KEY (concurso_id, id),
    FOREIGN KEY (concurso_id, topico_id) REFERENCES topicos ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX resumos_topico ON resumos (concurso_id, topico_id);
  CREATE TABLE tentativas (
    id INTEGER PRIMARY KEY, concurso_id TEXT NOT NULL, questao_id TEXT NOT NULL,
    em TEXT NOT NULL, resposta TEXT, resultado TEXT NOT NULL CHECK (resultado IN ('acerto', 'erro', 'branco')),
    tempo_ms INTEGER NOT NULL,
    FOREIGN KEY (concurso_id, questao_id) REFERENCES questoes ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX tentativas_questao ON tentativas (concurso_id, questao_id, id);
  CREATE TABLE revisoes (
    concurso_id TEXT NOT NULL, questao_id TEXT NOT NULL,
    nivel INTEGER NOT NULL, vence TEXT NOT NULL, ultima TEXT NOT NULL,
    PRIMARY KEY (concurso_id, questao_id),
    FOREIGN KEY (concurso_id, questao_id) REFERENCES questoes ON DELETE CASCADE
  ) STRICT;
`, `
  ALTER TABLE questoes ADD COLUMN editada INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE simulados (
    id INTEGER PRIMARY KEY, concurso_id TEXT NOT NULL REFERENCES concursos ON DELETE CASCADE,
    inicio TEXT NOT NULL, fim TEXT, duracao_minutos REAL NOT NULL, prova TEXT NOT NULL
  ) STRICT;
  CREATE INDEX simulados_concurso ON simulados (concurso_id);
  CREATE UNIQUE INDEX simulado_aberto ON simulados (concurso_id) WHERE fim IS NULL;
  CREATE TABLE simulado_questoes (
    simulado_id INTEGER NOT NULL REFERENCES simulados ON DELETE CASCADE,
    concurso_id TEXT NOT NULL, questao_id TEXT NOT NULL, ordem INTEGER NOT NULL,
    alternativas TEXT, resposta TEXT, chute INTEGER NOT NULL DEFAULT 0, tempo_ms INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (simulado_id, questao_id),
    FOREIGN KEY (concurso_id, questao_id) REFERENCES questoes ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX simulado_questoes_questao ON simulado_questoes (concurso_id, questao_id);
  ALTER TABLE tentativas ADD COLUMN chute INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tentativas ADD COLUMN simulado_id INTEGER REFERENCES simulados ON DELETE SET NULL;
  CREATE INDEX tentativas_simulado ON tentativas (simulado_id);
  CREATE TABLE revisoes_flashcards (
    concurso_id TEXT NOT NULL, flashcard_id TEXT NOT NULL,
    nivel INTEGER NOT NULL, vence TEXT NOT NULL, ultima TEXT NOT NULL,
    PRIMARY KEY (concurso_id, flashcard_id),
    FOREIGN KEY (concurso_id, flashcard_id) REFERENCES flashcards ON DELETE CASCADE
  ) STRICT;
`];

export const VERSAO_BANCO = MIGRACOES.length;

export function abrirBanco(caminho) {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
    const versao = db.prepare('PRAGMA user_version').get().user_version;
    if (versao > VERSAO_BANCO) throw new Error('Os dados foram criados por uma versão mais nova do app.');
    for (let v = versao; v < VERSAO_BANCO; v++) {
      transacao(db, () => db.exec(`${MIGRACOES[v]}; PRAGMA application_id = ${ID_APLICACAO}; PRAGMA user_version = ${v + 1};`));
    }
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

export function transacao(db, acao) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = acao();
    db.exec('COMMIT');
    return resultado;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
