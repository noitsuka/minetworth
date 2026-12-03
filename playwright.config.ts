import { defineConfig, devices } from '@playwright/test';

// Os testes E2E rodam o build de produção contra um PGlite em memória, com as
// mesmas migrações. Nada aqui toca banco real nem envia e-mail: as mensagens são
// gravadas em .dados/emails e lidas pelos testes.
const PORTA_DO_APP = 3200;
const PORTA_DO_BANCO = 5499;
const BANCO = `postgres://postgres@127.0.0.1:${PORTA_DO_BANCO}/postgres`;

export default defineConfig({
  testDir: './testes/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORTA_DO_APP}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /navegacao-movel/ },
    { name: 'celular', use: { ...devices['Pixel 7'] }, testMatch: /navegacao-movel/ },
  ],
  webServer: [
    {
      command: 'node scripts/banco-local.mjs --memoria',
      port: PORTA_DO_BANCO,
      env: { PORTA_DO_BANCO: String(PORTA_DO_BANCO) },
      reuseExistingServer: false,
    },
    {
      command: `npm run build && npx next start -p ${PORTA_DO_APP}`,
      port: PORTA_DO_APP,
      timeout: 300_000,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: BANCO,
        BETTER_AUTH_URL: `http://localhost:${PORTA_DO_APP}`,
        BETTER_AUTH_SECRET: 'segredo-dos-testes-e2e-nao-usar-em-producao-0123',
        VERIFICAR_SENHA_VAZADA: 'nao',
        EMAIL_EM_ARQUIVO_SO_PARA_TESTES: 'sim',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
