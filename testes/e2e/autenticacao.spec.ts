import { cadastrarEEntrar, expect, linkDoEmail, novoEmail, SENHA, test } from './apoio';

test('área logada sem sessão leva para a entrada e volta depois', async ({ page }) => {
  await page.goto('/lancamentos');
  await expect(page).toHaveURL(/\/entrar\?para=%2Flancamentos/);
});

test('cadastro, confirmação por e-mail e boas-vindas levam ao painel', async ({ page }) => {
  await cadastrarEEntrar(page, novoEmail('cadastro'));
  await expect(page.getByText(/Livre para gastar até/)).toBeVisible();
});

test('entrada recusada não diz se o e-mail existe', async ({ page }) => {
  const email = novoEmail('enumeracao');
  await cadastrarEEntrar(page, email);
  await page.context().clearCookies();

  for (const [quem, senha] of [
    [email, 'senha errada de proposito'],
    [novoEmail('inexistente'), SENHA],
  ]) {
    await page.goto('/entrar');
    await page.getByLabel('E-mail').fill(quem!);
    await page.getByLabel('Senha', { exact: true }).fill(senha!);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  }
});

test('cadastro com e-mail já usado responde igual e avisa o dono', async ({ page }) => {
  const email = novoEmail('repetido');
  await cadastrarEEntrar(page, email);
  await page.context().clearCookies();

  await page.goto('/criar-conta');
  await page.getByLabel('Como quer ser chamado').fill('Outra pessoa');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('outra senha qualquer longa');
  await page.getByText('Li e aceito').click();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();
  await expect(await linkDoEmail(email, /Tentativa de cadastro/)).toContain('/entrar');
});

test('recuperar a senha troca a senha e a antiga deixa de funcionar', async ({ page }) => {
  const email = novoEmail('recuperar');
  await cadastrarEEntrar(page, email);
  await page.context().clearCookies();

  await page.goto('/recuperar-senha');
  await page.getByLabel('E-mail da conta').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();

  await page.goto(await linkDoEmail(email, /Redefinição de senha/));
  await expect(page).toHaveURL(/\/redefinir-senha\?token=/);
  const nova = 'janela azul sobre a ponte';
  await page.getByLabel('Nova senha', { exact: true }).fill(nova);
  await page.getByLabel('Repita a nova senha').fill(nova);
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByText('Senha alterada. Entre com a nova senha.')).toBeVisible();

  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('E-mail ou senha incorretos.');

  await page.getByLabel('Senha', { exact: true }).fill(nova);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/painel/);
});

test('excluir a conta apaga os dados e impede nova entrada', async ({ page }) => {
  const email = novoEmail('excluir');
  await cadastrarEEntrar(page, email);

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Excluir minha conta' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Excluir a conta' });
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await dialogo.getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page).toHaveURL(/\?conta=excluida/);
  await expect(page.getByText('Sua conta e todos os seus dados foram excluídos.')).toBeVisible();

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
});
