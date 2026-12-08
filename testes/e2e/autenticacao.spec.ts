import { Client } from 'pg';
import { BANCO } from './ambiente';
import type { Page } from '@playwright/test';
import { cadastrarEEntrar, codigoDoAutenticador, expect, ipDeTeste, linkDoEmail, novoEmail, quantosEmails, SENHA, test } from './apoio';

async function preencherCadastro(pagina: Page, email: string) {
  await pagina.goto('/criar-conta');
  await pagina.getByLabel('Como quer ser chamado').fill('Pessoa de teste');
  await pagina.getByLabel('E-mail').fill(email);
  await pagina.getByLabel('Senha').fill(SENHA);
  await pagina.getByText('Li e aceito').click();
  await pagina.getByRole('button', { name: 'Criar conta' }).click();
}

async function entrarCom(pagina: Page, email: string, senha = SENHA) {
  await pagina.goto('/entrar');
  await pagina.getByLabel('E-mail').fill(email);
  await pagina.getByLabel('Senha', { exact: true }).fill(senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
}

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

test('com sessão aberta, só os links dos e-mails respondem em /api/auth: o token da sessão não chega ao JavaScript', async ({ page }) => {
  await cadastrarEEntrar(page, novoEmail('rotas-get'));
  for (const rota of ['get-session', 'list-sessions', 'list-accounts']) {
    expect((await page.request.get(`/api/auth/${rota}`)).status(), rota).toBe(404);
  }
  // Os dois links continuam chegando ao Better Auth, que recusa o token inválido.
  expect((await page.request.get('/api/auth/verify-email?token=invalido', { maxRedirects: 0 })).status()).not.toBe(404);
  expect((await page.request.get('/api/auth/reset-password/invalido', { maxRedirects: 0 })).status()).not.toBe(404);
});

test('a tela do cadastro diz onde o e-mail foi parar e deixa trocar o endereço', async ({ page }) => {
  const email = novoEmail('tela-do-cadastro');
  await preencherCadastro(page, email);
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();
  // O E2E não tem RESEND_API_KEY: o e-mail vai para .dados/emails, e a tela diz isso.
  await expect(page.getByText('Ambiente local: nenhum e-mail sai deste computador.')).toBeVisible();
  await expect(page.getByText(/link vale por 24 horas/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Criar conta com outro e-mail' }).click();
  await expect(page.getByLabel('E-mail')).toHaveValue('');
  await expect(page.getByLabel('Como quer ser chamado')).toBeFocused();
});

test('entrar sem confirmar o e-mail manda no máximo um link a cada 5 minutos', async ({ page }) => {
  const email = novoEmail('sem-confirmar');
  await preencherCadastro(page, email);
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();
  expect(quantosEmails(email)).toBe(1);

  for (let tentativa = 0; tentativa < 3; tentativa++) {
    await entrarCom(page, email);
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(/Falta confirmar o seu e-mail\. Ambiente local: há menos de 5 minutos/);
  }
  expect(quantosEmails(email)).toBe(1);

  // Senha errada não diz que a conta existe nem manda e-mail.
  await entrarCom(page, email, 'senha errada de proposito');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  expect(quantosEmails(email)).toBe(1);
});

test('o mesmo endereço recebe no máximo 5 e-mails de cadastro por dia, mesmo com um IP novo a cada tentativa', async ({ browser }) => {
  const email = novoEmail('cota');
  for (let tentativa = 1; tentativa <= 6; tentativa++) {
    const contexto = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
    const pagina = await contexto.newPage();
    await preencherCadastro(pagina, email);
    // A primeira tentativa cria a conta; as outras avisam o dono. Todas gastam a mesma cota.
    await expect(pagina.getByRole('heading', { name: tentativa <= 5 ? 'Confira seu e-mail' : 'O e-mail não saiu' })).toBeVisible();
    await contexto.close();
  }
  expect(quantosEmails(email)).toBe(5);
});

test('verificação em duas etapas: a chave vale 10 minutos, fechar o diálogo não a troca, e a entrada pede o código', async ({ page }) => {
  const email = novoEmail('dois-fatores');
  await cadastrarEEntrar(page, email);

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Ativar', exact: true }).click();
  let dialogo = page.getByRole('dialog', { name: 'Verificação em duas etapas' });
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByRole('button', { name: 'Continuar' }).click();
  const chave = dialogo.locator('code').first();
  await expect(chave).toBeVisible();
  const primeiroSegredo = (await chave.textContent())!.trim();

  // Fechar e reabrir dentro do prazo mostra a mesma chave, sem pedir a senha de novo.
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toBeHidden();
  await page.getByRole('button', { name: 'Ativar', exact: true }).click();
  dialogo = page.getByRole('dialog', { name: 'Verificação em duas etapas' });
  await expect(dialogo.locator('code').first()).toHaveText(primeiroSegredo);
  await expect(dialogo.getByLabel('Sua senha')).toHaveCount(0);

  // Prazo vencido, simulado no banco. O PGlite atende uma sessão só: espera a página parar de pedir
  // e manda uma consulta sem parâmetros, que não se intercala com as do app.
  await page.waitForLoadState('networkidle');
  const cliente = new Client({ connectionString: BANCO });
  await cliente.connect();
  await cliente.query(
    `update verification set expires_at = now() - interval '1 minute' where identifier = '2fa-pendente:' || (select id from "user" where email = '${email.replaceAll("'", "''")}')`,
  );
  await cliente.end();

  await dialogo.getByLabel('Código de 6 números').fill(codigoDoAutenticador(primeiroSegredo));
  await dialogo.getByRole('button', { name: 'Confirmar e ativar' }).click();
  await expect(dialogo.getByRole('alert')).toContainText('Esta chave venceu');
  // A chave vencida e os códigos dela saem da tela: guardá-los não serviria para nada.
  await expect(dialogo.locator('code')).toHaveCount(0);
  await expect(dialogo.getByLabel('Código de 6 números')).toHaveCount(0);
  await expect(dialogo.getByLabel('Sua senha')).toBeFocused();
  // Fechar e reabrir não traz a chave vencida de volta.
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toBeHidden();
  await page.getByRole('button', { name: 'Ativar', exact: true }).click();
  dialogo = page.getByRole('dialog', { name: 'Verificação em duas etapas' });
  await expect(dialogo.getByRole('alert')).toContainText('Esta chave venceu');
  await expect(dialogo.locator('code')).toHaveCount(0);
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialogo.locator('code').first()).not.toHaveText(primeiroSegredo);
  const segredo = (await dialogo.locator('code').first().textContent())!.trim();
  await dialogo.getByLabel('Código de 6 números').fill(codigoDoAutenticador(segredo));
  await dialogo.getByRole('button', { name: 'Confirmar e ativar' }).click();
  // O aviso tira o ?aviso= do endereço assim que aparece; o que fica é a mensagem e o botão de desativar.
  await expect(page.getByRole('status').filter({ hasText: 'Verificação em duas etapas ativada.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desativar' })).toBeVisible();

  await page.context().clearCookies();
  await entrarCom(page, email);
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  await page.getByLabel('Código').fill(codigoDoAutenticador(segredo));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel/);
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
