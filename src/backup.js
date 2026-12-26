import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirBanco, ID_APLICACAO, VERSAO_BANCO } from './banco.js';
import { hoje } from './datas.js';
import { ErroPedido } from './estudo.js';

const MANTER = 7;

// Guarda a conexão atual, que é trocada quando um backup é restaurado.
export class Armazem {
  constructor(pasta) {
    this.pasta = pasta;
    this.caminho = join(pasta, 'concursos.db');
    this.pastaBackups = join(pasta, 'backups');
    mkdirSync(this.pastaBackups, { recursive: true });
    this.guardarAntesDeMigrar();
    this.db = abrirBanco(this.caminho);
  }

  // Uma versão nova do app altera o banco; a cópia permite voltar atrás.
  guardarAntesDeMigrar() {
    if (!existsSync(this.caminho)) return;
    const antigo = new DatabaseSync(this.caminho);
    try {
      const versao = antigo.prepare('PRAGMA user_version').get().user_version;
      if (versao === 0 || versao >= VERSAO_BANCO) return;
      const destino = join(this.pastaBackups, `antes-da-atualizacao-${VERSAO_BANCO}-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
      antigo.prepare('VACUUM INTO ?').run(destino);
    } finally {
      antigo.close();
    }
  }

  copiarPara(destino) {
    const parcial = `${destino}.parcial`;
    rmSync(parcial, { force: true });
    this.db.prepare('VACUUM INTO ?').run(parcial);
    renameSync(parcial, destino);
  }

  // RF-33: uma cópia no primeiro uso de cada dia, mantendo as 7 mais recentes.
  backupDiario(dia = hoje()) {
    if (this.ultimoBackup === dia) return;
    const destino = join(this.pastaBackups, `auto-${dia}.db`);
    if (!existsSync(destino)) this.copiarPara(destino);
    this.automaticos().slice(MANTER).forEach((n) => rmSync(join(this.pastaBackups, n)));
    this.ultimoBackup = dia;
  }

  automaticos() {
    return readdirSync(this.pastaBackups).filter((n) => /^auto-\d{4}-\d{2}-\d{2}\.db$/.test(n)).sort().reverse();
  }

  exportar() {
    const temporario = join(this.pasta, 'exportacao.tmp');
    try {
      this.copiarPara(temporario);
      return readFileSync(temporario);
    } finally {
      rmSync(temporario, { force: true });
    }
  }

  restaurar(bytes) {
    const candidato = join(this.pasta, 'restauracao.tmp');
    try {
      writeFileSync(candidato, bytes);
      conferir(candidato);
      abrirBanco(candidato).close(); // aplica migrações antes de trocar
      const seguranca = `antes-de-restaurar-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
      this.copiarPara(join(this.pastaBackups, seguranca));
      this.db.close();
      try {
        renameSync(candidato, this.caminho);
      } finally {
        this.db = abrirBanco(this.caminho);
      }
      return { copiaAnterior: join(this.pastaBackups, seguranca) };
    } finally {
      rmSync(candidato, { force: true });
    }
  }

  fechar() { this.db.close(); }
}

function conferir(caminho) {
  let db;
  try {
    db = new DatabaseSync(caminho, { readOnly: true });
    const ler = (nome) => Object.values(db.prepare(`PRAGMA ${nome}`).get())[0];
    if (ler('application_id') !== ID_APLICACAO) throw new ErroPedido('Este arquivo não é um backup do app.');
    if (ler('user_version') > VERSAO_BANCO) throw new ErroPedido('Este backup foi criado por uma versão mais nova do app.');
    if (ler('integrity_check') !== 'ok') throw new ErroPedido('O arquivo de backup está corrompido.');
  } catch (e) {
    throw e instanceof ErroPedido ? e : new ErroPedido('Este arquivo não é um backup válido.');
  } finally {
    db?.close();
  }
}
