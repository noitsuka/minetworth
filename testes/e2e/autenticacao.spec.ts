import { Client } from 'pg';
import { BANCO } from './ambiente';
import { cadastrarEEntrar, expect, ipDeTeste, linkDoEmail, novoEmail, SENHA, test } from './apoio';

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

test('as rotas HTTP do Better Auth não aceitam POST: só as Server Actions gravam', async ({ request }) => {
  for (const rota of ['sign-in/email', 'sign-up/email', 'delete-user', 'change-password', 'request-password-reset']) {
    const resposta = await request.post(`/api/auth/${rota}`, { data: {} });
    expect(resposta.status(), rota).toBe(405);
  }
});

test('senhas erradas de outro IP não bloqueiam a entrada do dono da conta', async ({ page, browser }) => {
  const email = novoEmail('bloqueio');
  await cadastrarEEntrar(page, email);
  await page.context().clearCookies();

  const atacante = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  const pagina = await atacante.newPage();
  for (let tentativa = 0; tentativa < 9; tentativa++) {
    await pagina.goto('/entrar');
    await pagina.getByLabel('E-mail').fill(email);
    await pagina.getByLabel('Senha', { exact: true }).fill('senha errada de proposito');
    await pagina.getByRole('button', { name: 'Entrar' }).click();
    await expect(pagina.getByRole('main').getByRole('alert')).toHaveText(tentativa < 8 ? 'E-mail ou senha incorretos.' : /Muitas tentativas/);
  }
  await atacante.close();

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/painel/);
});

test('configurações abre com uma sessão criada há mais de 15 minutos', async ({ page }) => {
  // A lista de sessões já dependeu de uma API que exige sessão recente e derrubava a tela.
  const email = novoEmail('sessao-antiga');
  await cadastrarEEntrar(page, email);
  // O PGlite atende uma sessão só: espera o painel terminar e sai dele antes de abrir outra
  // conexão, e manda a consulta numa mensagem só (sem parâmetros), que não se intercala.
  await expect(page.getByText(/Livre para gastar até/)).toBeVisible();
  await page.goto('about:blank');
  const cliente = new Client({ connectionString: BANCO });
  await cliente.connect();
  await cliente.query(`update session set created_at = now() - interval '1 hour' where user_id = (select id from "user" where email = '${email.replaceAll("'", "''")}')`);
  await cliente.end();

  const resposta = await page.goto('/configuracoes');
  expect(resposta?.status()).toBe(200);
  await expect(page.getByText('Sessões abertas', { exact: true })).toBeVisible();
});
