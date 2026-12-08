import { execFileSync } from 'node:child_process';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { BANCO, ENDERECO_DO_APP, SEGREDO } from './ambiente';
import { cadastrarEEntrar, expect, novoEmail, test } from './apoio';

// Verificação automática (axe-core, regras WCAG 2.2 A e AA). Não substitui teste com
// leitor de tela e teclado, mas pega rótulos faltando, contraste e ARIA inválido.
const regras = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function semViolacoesGraves(page: import('@playwright/test').Page, onde = page.url()) {
  const resultado = await new AxeBuilder({ page }).withTags(regras).analyze();
  const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), onde).toEqual([]);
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

// As contas novas acima só mostram estados vazios. Aqui, as mesmas telas com três meses de
// dados fictícios (npm run exemplo, contra o banco em memória do E2E): gráficos, listas,
// faturas e as páginas de detalhe.
test.describe('com dados de exemplo', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(() => {
    test.setTimeout(180_000);
    execFileSync(process.execPath, [path.join('node_modules', 'tsx', 'dist', 'cli.mjs'), '--conditions=react-server', 'scripts/dados-de-exemplo.ts'], {
      env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: BANCO, BETTER_AUTH_SECRET: SEGREDO, BETTER_AUTH_URL: ENDERECO_DO_APP },
      stdio: 'inherit',
    });
  });

  for (const [tema, nome] of [
    ['light', 'claro'],
    ['dark', 'escuro'],
  ] as const) {
    test(`todas as telas, tema ${nome}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ colorScheme: tema });
      await page.goto('/entrar');
      await page.getByLabel('E-mail').fill('exemplo@minetworth.test');
      await page.getByLabel('Senha', { exact: true }).fill('exemplo local do minetworth');
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page).toHaveURL(/\/painel/);

      const caminhos = [
        '/painel',
        '/lancamentos',
        '/lancamentos/novo',
        '/contas',
        '/contas-fixas',
        '/planejamento',
        '/planejamento/metas',
        '/planejamento/dividas',
        '/calendario',
        '/projecao?horizonte=3',
        // Com Mais análises aberto: fechado, o details esconde do axe o patrimônio, as contas fixas e as faturas.
        '/relatorios?analises=1',
        '/configuracoes',
        '/configuracoes/categorias',
        '/configuracoes/dados',
      ];
      for (const [lista, prefixo] of [
        ['/lancamentos', '/lancamentos/'],
        ['/contas', '/contas/'],
        ['/contas', '/cartoes/'],
        ['/contas-fixas', '/contas-fixas/'],
      ] as const) {
        await page.goto(lista);
        const detalhe = await page.locator(`main a[href^="${prefixo}"]:not([href*="/nova"]):not([href*="/novo"]):not([href*="/varias"])`).first().getAttribute('href');
        if (detalhe) caminhos.push(detalhe);
      }
      expect(caminhos.length, 'uma página de detalhe por lista').toBe(18);

      for (const caminho of caminhos) {
        await page.goto(caminho);
        await semViolacoesGraves(page, caminho);
      }
    });
  }

  // O aviso com Desfazer é o único que leva o foco, e só pelo teclado: com o foco nele, ele não some.
  // Desfeito, o foco volta ao item.
  test('marcar como pago no painel avisa sem sair do lugar, leva o foco ao Desfazer e devolve o item', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByLabel('E-mail').fill('exemplo@minetworth.test');
    await page.getByLabel('Senha', { exact: true }).fill('exemplo local do minetworth');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/painel/);

    const vencimentos = page.getByRole('region', { name: 'Próximos vencimentos' });
    const marcar = vencimentos.getByRole('button', { name: /^Paguei: marcar .+ como pago$/ }).first();
    test.skip((await marcar.count()) === 0, 'Nada a pagar no resto do mês nos dados de exemplo.');
    const nome = (await marcar.getAttribute('aria-label'))!.replace(/^Paguei: marcar (.+) como pago$/, '$1');
    await marcar.focus();
    const rolagem = await page.evaluate(() => scrollY);
    await page.keyboard.press('Enter');

    const aviso = page.getByRole('status').filter({ hasText: `Marcado como pago: “${nome}”.` });
    await expect(aviso).toBeVisible();
    await expect(aviso.getByRole('button', { name: 'Desfazer' })).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(rolagem);
    await expect(page).toHaveURL(/\/painel$/);
    await semViolacoesGraves(page, 'painel com o aviso de pago');

    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: `Desfeito. “${nome}” continua a pagar.` })).toBeVisible();
    await expect(vencimentos.getByRole('button', { name: `Paguei: marcar ${nome} como pago` })).toBeFocused();
  });
});
