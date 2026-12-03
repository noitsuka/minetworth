import { expect, test } from '@playwright/test';
import { cadastrarEEntrar, novoEmail } from './apoio';

test('no celular, a barra inferior leva a todas as seções', async ({ page }) => {
  await cadastrarEEntrar(page, novoEmail('celular'));
  const barra = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(barra).toBeVisible();

  await barra.getByRole('link', { name: 'Novo lançamento' }).click();
  await expect(page).toHaveURL(/\/lancamentos\/novo/);

  await barra.getByRole('button', { name: 'Mais' }).click();
  const folha = page.getByRole('dialog', { name: 'Mais seções' });
  await folha.getByRole('link', { name: 'Configurações' }).click();
  await expect(page).toHaveURL(/\/configuracoes/);
});

test('a página não rola para os lados no celular', async ({ page }) => {
  await cadastrarEEntrar(page, novoEmail('celular-largura'));
  for (const caminho of ['/painel', '/lancamentos', '/lancamentos/novo', '/projecao', '/configuracoes']) {
    await page.goto(caminho);
    const larguraExcedente = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(larguraExcedente, caminho).toBeLessThanOrEqual(0);
  }
});
