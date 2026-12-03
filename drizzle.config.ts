import { defineConfig } from 'drizzle-kit';

// Migrações rodam com o papel dono do esquema (DATABASE_URL_MIGRACAO).
// A aplicação usa outro papel, sem permissão para alterar tabelas.
const url = process.env.DATABASE_URL_MIGRACAO ?? process.env.DATABASE_URL;
if (!url) throw new Error('Defina DATABASE_URL_MIGRACAO (ou DATABASE_URL) para rodar o drizzle-kit.');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/servidor/banco/esquema.ts',
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: { url },
  strict: true,
});
