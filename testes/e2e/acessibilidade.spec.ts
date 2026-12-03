import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { cadastrarEEntrar, novoEmail } from './apoio';

// Verificação automática (axe-core, regras WCAG 2.2 A e AA). Não substitui teste com
// leitor de tela e teclado, mas pega rótulos faltando, contraste e ARIA inválido.
const regras = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function semViolacoesGraves(page: import('@playwright/test').Page) {
  const resultado = await new AxeBuilder({ page }).withTags(regras).analyze();
  const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

for (const caminho of ['/', '/entrar', '/criar-conta', '/recuperar-senha']) {
  test(`página pública ${caminho}`, async ({ page }) => {
    await page.goto(caminho);
    await semViolacoesGraves(page);
  });
}

test('páginas da área logada', async ({ page }) => {
  await cadastrarEEntrar(page, novoEmail('a11y'));
  for (const caminho of ['/painel', '/lancamentos', '/lancamentos/novo', '/contas', '/contas-fixas', '/planejamento', '/calendario', '/projecao', '/relatorios', '/configuracoes']) {
    await page.goto(caminho);
    await semViolacoesGraves(page);
  }
});

test('tema escuro mantém o contraste', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await cadastrarEEntrar(page, novoEmail('a11y-escuro'));
  for (const caminho of ['/painel', '/lancamentos/novo']) {
    await page.goto(caminho);
    await semViolacoesGraves(page);
  }
});
