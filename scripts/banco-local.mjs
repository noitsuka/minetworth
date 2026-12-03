// Postgres local para desenvolvimento, sem Docker: o PGlite (Postgres em WebAssembly)
// exposto como servidor na porta 5433, com as migrações do projeto aplicadas.
//
//   npm run banco          dados em .dados/pglite (persistem entre execuções)
//   npm run banco -- --memoria   banco vazio a cada execução (usado nos testes E2E)
//
// O PGlite atende uma transação por vez; serve para desenvolvimento, não para produção.

import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const emMemoria = process.argv.includes('--memoria');
const porta = Number(process.env.PORTA_DO_BANCO ?? 5433);
const pasta = fileURLToPath(new URL('../.dados/pglite', import.meta.url));

if (!emMemoria) mkdirSync(pasta, { recursive: true });
const banco = await PGlite.create(emMemoria ? undefined : pasta);
await migrate(drizzle({ client: banco }), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });

const servidor = new PGLiteSocketServer({ db: banco, port: porta, host: '127.0.0.1', maxConnections: 10 });
await servidor.start();
console.info(`Banco local pronto em postgres://postgres@127.0.0.1:${porta}/postgres${emMemoria ? ' (em memória)' : ''}`);

async function encerrar() {
  await servidor.stop();
  await banco.close();
  process.exit(0);
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
