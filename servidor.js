import { join } from 'node:path';
import { Armazem } from './src/backup.js';
import { criarServidor } from './src/web.js';

const porta = Number(process.env.CONCURSOS_PORTA ?? 4321);
const pasta = process.env.CONCURSOS_DADOS ?? join(import.meta.dirname, 'dados');

const armazem = new Armazem(pasta);
const servidor = criarServidor(armazem, { aoEncerrar: encerrar });

function encerrar() {
  servidor.close(() => { armazem.fechar(); process.exit(0); });
  servidor.closeAllConnections();
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso.` : e);
  process.exit(1);
});
servidor.listen(porta, '127.0.0.1', () => console.log(`App disponível em http://localhost:${porta}`));
