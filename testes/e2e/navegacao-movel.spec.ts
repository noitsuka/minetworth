import { cadastrarEEntrar, expect, novoNomeDeUsuario, SENHA, test } from './apoio';

test('no celular, a barra inferior leva a todas as seções', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('celular'));
  const barra = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(barra).toBeVisible();

  await barra.getByRole('link', { name: 'Novo lançamento' }).click();
  await expect(page).toHaveURL(/\/lancamentos\/novo/);

  await barra.getByRole('button', { name: 'Mais' }).click();
  const folha = page.getByRole('dialog', { name: 'Mais seções' });
  await folha.getByRole('link', { name: 'Configurações' }).click();
  await expect(page).toHaveURL(/\/configuracoes/);
});

// Antes, nada mudava até o servidor responder, e depois cada controle com transição de cor levava 150 ms
// saindo da cor do tema antigo: claro sobre a página já escura.
test('o tema troca no toque, antes da resposta e sem transição saindo das cores antigas', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('celular-tema'));
  await page.goto('/configuracoes');
  const grupo = page.getByRole('group', { name: 'Tema' });
  const alvo = (await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)) ? 'Claro' : 'Escuro';
  const pilula = grupo.getByRole('button', { name: alvo, exact: true });
  await pilula.scrollIntoViewIfNeeded();

  let liberar = () => {};
  const segurando = new Promise<void>((ok) => (liberar = ok));
  await page.route('**/configuracoes', async (rota) => {
    if (rota.request().method() === 'POST') await segurando;
    await rota.continue();
  });
  const resposta = page.waitForResponse((r) => r.request().method() === 'POST');
  await pilula.tap();
  // Só as de cor: a pílula tocada volta da escala de pressão, e essa resposta ao toque deve continuar.
  const logo = await page.evaluate(() => ({
    tema: document.documentElement.dataset.tema,
    transicoes: document.getAnimations().filter((a) => a instanceof CSSTransition && a.transitionProperty !== 'scale').length,
  }));
  expect(logo).toEqual({ tema: alvo.toLowerCase(), transicoes: 0 });
  await expect(pilula).toHaveAttribute('aria-pressed', 'true');

  liberar();
  await resposta;
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', alvo.toLowerCase());
  await expect(grupo.getByRole('button', { name: alvo, exact: true })).toHaveAttribute('aria-pressed', 'true');
});

// Diálogo com formulário abre no primeiro campo (padrão da APG), e não no Fechar; ao fechar, o foco volta.
test('o diálogo com formulário abre com o foco no primeiro campo', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('celular-dialogo'));
  await page.goto('/configuracoes');
  const abrir = page.getByRole('button', { name: 'Excluir minha conta' });
  await abrir.click();
  const dialogo = page.getByRole('dialog', { name: 'Excluir a conta' });
  await expect(dialogo.getByLabel('Sua senha')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await expect(abrir).toBeFocused();
});

test('a página não rola para os lados no celular', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('celular-largura'));
  for (const caminho of ['/painel', '/lancamentos', '/lancamentos/novo', '/projecao', '/configuracoes']) {
    await page.goto(caminho);
    const larguraExcedente = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(larguraExcedente, caminho).toBeLessThanOrEqual(0);
  }
});

test('as telas de acesso e a dos códigos de recuperação não rolam para os lados no celular', async ({ page }) => {
  const excedente = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const caminho of ['/entrar', '/criar-conta', '/recuperar-conta']) {
    await page.goto(caminho);
    expect(await excedente(), caminho).toBeLessThanOrEqual(0);
  }
  await page.goto('/criar-conta');
  await page.getByLabel('Nome de usuário').fill(novoNomeDeUsuario('celular-codigos'));
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('list', { name: 'Códigos de recuperação' }).locator('code')).toHaveCount(10);
  expect(await excedente(), 'códigos').toBeLessThanOrEqual(0);
});
