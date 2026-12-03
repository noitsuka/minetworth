import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const configuracao = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: ['.next/**', 'node_modules/**', 'drizzle/**', 'coverage/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts', '.impeccable/**', '.dados/**'],
  },
  {
    rules: {
      // Variáveis com _ na frente são parâmetros exigidos pela assinatura (ex.: estado anterior do useActionState).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['error', 'info'] }],
    },
  },
];

export default configuracao;
