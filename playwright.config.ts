import { defineConfig, devices } from '@playwright/test';
import { BANCO, ENDERECO_DO_APP, PORTA_DO_APP, PORTA_DO_BANCO, SEGREDO } from './testes/e2e/ambiente';

// Os testes E2E rodam o build de produção contra um PGlite em memória, com as
// mesmas migrações. Nada aqui toca banco real.

export default defineConfig({
  testDir: './testes/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL: ENDERECO_DO_APP,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /navegacao-movel/ },
    // Os fluxos principais de novo no tema escuro (a acessibilidade já cobre os dois temas).
    { name: 'desktop-escuro', use: { ...devices['Desktop Chrome'], colorScheme: 'dark' }, testMatch: /(autenticacao|lancamentos)\.spec/ },
    { name: 'celular', use: { ...devices['Pixel 7'] }, testMatch: /navegacao-movel/ },
    { name: 'celular-escuro', use: { ...devices['Pixel 7'], colorScheme: 'dark' }, testMatch: /navegacao-movel/ },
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
        BETTER_AUTH_URL: ENDERECO_DO_APP,
        BETTER_AUTH_SECRET: SEGREDO,
        VERIFICAR_SENHA_VAZADA: 'nao',
        REPOSITORIO_PUBLICO: 'sim',
        // Chaves de teste publicadas pela Cloudflare: o widget carrega de verdade e sempre aprova.
        TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
        TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
