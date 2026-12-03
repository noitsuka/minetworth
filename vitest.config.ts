import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const caminho = (relativo: string) => fileURLToPath(new URL(relativo, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': caminho('./src'),
      // Fora do Next, `server-only` lança erro ao ser importado. Nos testes o código já
      // roda no servidor, então usamos a versão vazia que o pacote entrega ao React Server.
      'server-only': caminho('./node_modules/server-only/empty.js'),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
