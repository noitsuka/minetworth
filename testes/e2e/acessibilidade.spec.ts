import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { BANCO, ENDERECO_DO_APP, SEGREDO } from './ambiente';
import { cadastrarEEntrar, codigoDoAutenticador, entrarCom, expect, novoNomeDeUsuario, SENHA, semViolacoesGraves, test } from './apoio';

// Verificação automática (axe-core, regras WCAG 2.2 A e AA; ver semViolacoesGraves em apoio.ts).
// A senha que scripts/dados-de-exemplo.ts usa quando SENHA_DO_EXEMPLO não está definida.
const SENHA_DO_EXEMPLO = 'exemplo local do minetworth';

for (const [tema, nome] of [
  ['light', 'claro'],
  ['dark', 'escuro'],
] as const) {
  test(`páginas públicas, tema ${nome}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    for (const caminho of ['/', '/entrar', '/criar-conta', '/recuperar-conta', '/termos', '/privacidade']) {
      await page.goto(caminho);
      await semViolacoesGraves(page);
    }
    // Erros de campo e o aviso geral da recuperação.
    await page.goto('/recuperar-conta');
    await page.getByRole('button', { name: 'Trocar a senha' }).click();
    await expect(page.getByLabel('Nome de usuário')).toBeFocused();
    await semViolacoesGraves(page, 'recuperação com erros de campo');
  });

  test(`tela dos códigos de recuperação, tema ${nome}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await page.goto('/criar-conta');
    await page.getByLabel('Nome de usuário').fill(novoNomeDeUsuario(`a11y-codigos-${nome}`));
    await page.getByLabel('Senha', { exact: true }).fill(SENHA);
    await page.getByLabel('Repita a senha').fill(SENHA);
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByRole('list', { name: 'Códigos de recuperação' }).locator('code')).toHaveCount(10);
    await semViolacoesGraves(page, 'códigos depois do cadastro');
  });
}

// O E2E sobe o app com REPOSITORIO_PUBLICO=sim; sem a variável o ícone some, e isso fica no teste de unidade
// de LinkDoRepositorio.
test('ícone do código no GitHub nos rodapés públicos, no desktop e no celular, nos dois temas', async ({ page }) => {
  for (const largura of [1440, 390]) {
    await page.setViewportSize({ width: largura, height: 900 });
    for (const tema of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: tema });
      for (const caminho of ['/', '/termos']) {
        await page.goto(caminho);
        const onde = `${caminho}, ${largura} px, ${tema}`;
        const link = page.getByRole('contentinfo').getByRole('link', { name: 'Código da MiNetworth no GitHub' });
        await expect(link, `${onde}: o app do E2E precisa de REPOSITORIO_PUBLICO=sim (playwright.config.ts)`).toHaveAttribute(
          'href',
          'https://github.com/noitsuka/minetworth',
        );
        const caixa = (await link.boundingBox())!;
        expect([caixa.width, caixa.height], onde).toEqual([44, 44]);
        await semViolacoesGraves(page, onde);
      }
    }
  }
});

test('páginas da área logada', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('a11y'));
  for (const caminho of ['/painel', '/lancamentos', '/lancamentos/novo', '/contas', '/contas-fixas', '/planejamento', '/calendario', '/projecao', '/relatorios', '/configuracoes']) {
    await page.goto(caminho);
    await semViolacoesGraves(page);
  }
});

test('tema escuro mantém o contraste', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await cadastrarEEntrar(page, novoNomeDeUsuario('a11y-escuro'));
  for (const caminho of ['/painel', '/lancamentos/novo']) {
    await page.goto(caminho);
    await semViolacoesGraves(page);
  }
});

// Pelo teclado, o foco não cai no <body> na ativação: vai à instrução depois da senha e, depois de ativar ou
// desativar, ao botão que tomou o lugar do que abriu o diálogo. Os códigos de reserva já vêm abertos, e a
// entrada aceita o código de reserva como ele foi mostrado: sem teclado numérico nem maiúscula automática.
test('verificação em duas etapas: foco, códigos de reserva à vista e campo do código', async ({ page }) => {
  const nome = novoNomeDeUsuario('a11y-2fa');
  await cadastrarEEntrar(page, nome);
  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Ativar', exact: true }).focus();
  await page.keyboard.press('Enter');
  const dialogo = page.getByRole('dialog', { name: 'Verificação em duas etapas' });
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await page.keyboard.press('Enter');
  await expect(dialogo.getByText(/^Abra um app autenticador/)).toBeFocused();
  await expect(dialogo.locator('details')).toHaveAttribute('open', '');
  await expect(dialogo.locator('details ul code').first()).toBeVisible();
  await semViolacoesGraves(page, 'ativação do 2FA');
  const segredo = (await dialogo.locator('code').first().textContent())!.trim();
  const reserva = (await dialogo.locator('details ul code').first().textContent())!.trim();
  await dialogo.getByLabel('Código de 6 números').fill(codigoDoAutenticador(segredo));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Desativar', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  await entrarCom(page, nome);
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  const campo = page.getByLabel('Código');
  await expect(campo).not.toHaveAttribute('inputmode');
  await expect(campo).toHaveAttribute('autocapitalize', 'none');
  // A primeira letra com a caixa trocada, como faria a maiúscula automática: recusado, e o campo guarda o que foi digitado.
  const trocado = reserva.replace(/[a-z]/i, (l) => (l === l.toLowerCase() ? l.toUpperCase() : l.toLowerCase()));
  await campo.fill(trocado);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByText('Código incorreto ou expirado.')).toBeVisible();
  await expect(campo).toHaveValue(trocado);
  await campo.fill(reserva);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel/);

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Desativar', exact: true }).click();
  const desativar = page.getByRole('dialog', { name: 'Desativar verificação em duas etapas' });
  await desativar.getByLabel('Sua senha').fill(SENHA);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Ativar', exact: true })).toBeFocused();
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
      await entrarCom(page, 'exemplo', SENHA_DO_EXEMPLO);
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

  // Cada valor aparece uma vez no painel: o cartão diz a situação e o limite, sem a fatura (que está nos
  // vencimentos) nem o saldo de cada conta (que somado é o número do topo), e zero a receber não vira linha.
  test('o painel não repete valores', async ({ page }) => {
    await entrarCom(page, 'exemplo', SENHA_DO_EXEMPLO);
    await expect(page).toHaveURL(/\/painel/);
    const cartoes = page.getByRole('region', { name: 'Cartões', exact: true });
    await expect(cartoes.getByRole('link').first()).toBeVisible();
    await expect(cartoes.locator('.valor')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Contas e cartões' })).toHaveCount(0);
    for (const aReceber of await page.locator('dt', { hasText: 'Ainda a receber' }).all()) {
      await expect(aReceber.locator('xpath=following-sibling::dd')).not.toHaveText(/^R\$\s0,00$/);
    }
  });

  // O aviso com Desfazer é o único que leva o foco, e só pelo teclado. Ele não tem prazo (WCAG 2.2.1):
  // fica até ser fechado, desfeito ou trocado. Desfeito, o foco volta ao item.
  test('marcar como pago no painel avisa sem sair do lugar, leva o foco ao Desfazer e devolve o item', async ({ page }) => {
    await entrarCom(page, 'exemplo', SENHA_DO_EXEMPLO);
    await expect(page).toHaveURL(/\/painel/);

    const vencimentos = page.getByRole('region', { name: 'Próximos vencimentos' });
    const marcar = vencimentos.getByRole('button', { name: /^Paguei: marcar .+ como pago$/ }).first();
    // count() não espera: sem esta linha, a região ainda vazia faria o teste pular.
    await expect(vencimentos).toBeVisible();
    test.skip((await marcar.count()) === 0, 'Nada a pagar no resto do mês nos dados de exemplo.');
    const nome = (await marcar.getAttribute('aria-label'))!.replace(/^Paguei: marcar (.+) como pago$/, '$1');
    await marcar.focus();
    const rolagem = await page.evaluate(() => scrollY);
    await page.keyboard.press('Enter');

    const aviso = page.getByRole('status').filter({ hasText: `Marcado como pago: “${nome}”.` });
    await expect(aviso).toBeVisible();
    await expect(aviso.getByRole('button', { name: 'Desfazer' })).toBeFocused();
    await expect(aviso.getByRole('button', { name: 'Fechar aviso' })).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(rolagem);
    await expect(page).toHaveURL(/\/painel$/);
    await semViolacoesGraves(page, 'painel com o aviso de pago');

    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: `Desfeito. “${nome}” continua a pagar.` })).toBeVisible();
    await expect(vencimentos.getByRole('button', { name: `Paguei: marcar ${nome} como pago` })).toBeFocused();
  });
});
