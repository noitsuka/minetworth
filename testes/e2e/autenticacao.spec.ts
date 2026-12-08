import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { cadastrarEEntrar, codigoDoAutenticador, entrarCom, expect, ipDeTeste, noBanco, novoNomeDeUsuario, SENHA, semViolacoesGraves, test, textoSql } from './apoio';

const ENTRADA_RECUSADA = 'Nome de usuário ou senha incorretos.';
// Uma resposta só para conta inexistente, código errado ou usado e segundo fator ausente.
const RECUPERACAO_RECUSADA = /^Não deu para trocar a senha com esses dados\./;
const NOVA_SENHA = 'janela azul sobre a ponte';
const FORMATO_DO_CODIGO = /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/;

const alerta = (pagina: Page) => pagina.getByRole('main').getByRole('alert');
const listaDeCodigos = (onde: Page | Locator) => onde.getByRole('list', { name: 'Códigos de recuperação' }).locator('code');

async function recuperar(pagina: Page, usuario: string, codigo: string, opcoes: { senha?: string; segundoFator?: string } = {}) {
  const senha = opcoes.senha ?? NOVA_SENHA;
  await pagina.goto('/recuperar-conta');
  await pagina.getByLabel('Nome de usuário').fill(usuario);
  await pagina.getByLabel('Código de recuperação').fill(codigo);
  if (opcoes.segundoFator) await pagina.getByLabel('Código da verificação em duas etapas').fill(opcoes.segundoFator);
  await pagina.getByLabel('Nova senha', { exact: true }).fill(senha);
  await pagina.getByLabel('Repita a nova senha').fill(senha);
  await pagina.getByRole('button', { name: 'Trocar a senha' }).click();
}

/** Ativa a verificação em duas etapas pela tela de Configurações; devolve o segredo do app e os códigos de reserva. */
async function ativarDoisFatores(pagina: Page): Promise<{ segredo: string; reservas: string[] }> {
  await pagina.goto('/configuracoes');
  await pagina.getByRole('button', { name: 'Ativar', exact: true }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Verificação em duas etapas' });
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByRole('button', { name: 'Continuar' }).click();
  const segredo = (await dialogo.locator('code').first().textContent())!.trim();
  const reservas = (await dialogo.locator('details ul code').allTextContents()).map((c) => c.trim());
  await dialogo.getByLabel('Código de 6 números').fill(codigoDoAutenticador(segredo));
  await dialogo.getByRole('button', { name: 'Confirmar e ativar' }).click();
  await expect(pagina.getByRole('button', { name: 'Desativar' })).toBeVisible();
  return { segredo, reservas };
}

/** Sai pela casca da área logada. */
async function sair(pagina: Page) {
  await pagina.goto('/painel');
  await pagina.getByRole('button', { name: 'Sair' }).click();
  await expect(pagina).toHaveURL(/\/entrar/);
}

test('área logada sem sessão leva para a entrada e volta depois', async ({ page }) => {
  await page.goto('/lancamentos');
  await expect(page).toHaveURL(/\/entrar\?para=%2Flancamentos/);
});

test('cadastro e boas-vindas levam ao painel', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('cadastro'));
  await expect(page.getByText(/Livre para gastar até/)).toBeVisible();
});

test('o cadastro avisa dos termos e da política antes do botão e guarda as versões aceitas, sem caixa de consentimento', async ({ page }) => {
  await page.goto('/criar-conta');
  const aviso = page.getByText('Ao criar a conta, você aceita os');
  await expect(aviso.getByRole('link', { name: /termos de uso/ })).toHaveAttribute('href', '/termos');
  await expect(aviso.getByRole('link', { name: /política de privacidade/ })).toHaveAttribute('href', '/privacidade');
  await expect(page.getByRole('checkbox')).toHaveCount(0);

  const nome = novoNomeDeUsuario('aceite');
  await cadastrarEEntrar(page, nome);
  await page.goto('about:blank');
  const [conta] = await noBanco(
    `select versao_dos_termos, versao_da_politica, termos_aceitos_em > now() - interval '10 minutes' as agora from "user" where username = ${textoSql(nome)}`,
  );
  // A data de vigência no topo de cada texto é a versão gravada.
  await page.goto('/termos');
  await expect(page.locator('time').first()).toHaveAttribute('datetime', conta!.versao_dos_termos);
  await page.goto('/privacidade');
  await expect(page.locator('time').first()).toHaveAttribute('datetime', conta!.versao_da_politica);
  expect(conta!.agora).toBe(true);
});

test('os códigos de recuperação aparecem uma vez, logo depois do cadastro, e saem num .txt montado no navegador', async ({ page }) => {
  const nome = novoNomeDeUsuario('Codigos');
  await page.goto('/criar-conta');
  await page.getByLabel('Nome de usuário').fill(nome);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(listaDeCodigos(page)).toHaveCount(10);
  const codigos = await listaDeCodigos(page).allInnerTexts();
  expect(new Set(codigos).size).toBe(10);
  for (const codigo of codigos) expect(codigo).toMatch(FORMATO_DO_CODIGO);
  // A tela continua no cadastro (nada de redirecionar e perder os códigos), com o foco no título novo.
  await expect(page).toHaveURL(/\/criar-conta$/);
  await expect(page.getByRole('heading', { name: 'Guarde seus códigos de recuperação' })).toBeFocused();
  await expect(page.getByText('Quem perde a senha e os códigos perde a conta.', { exact: false })).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar arquivo' }).click()]);
  expect(download.suggestedFilename()).toBe('minetworth-codigos-de-recuperacao.txt');
  const arquivo = readFileSync((await download.path())!, 'utf8');
  // O arquivo traz o nome normalizado, o mesmo que a tela mostra e que a entrada aceita.
  expect(arquivo).toContain(`Nome de usuário: ${nome.toLowerCase()}`);
  for (const codigo of codigos) expect(arquivo).toContain(codigo);

  // Recarregar não traz os códigos de volta: a conta já está aberta e segue para as boas-vindas.
  await page.reload();
  await expect(page).toHaveURL(/\/boas-vindas/);
  const html = await page.content();
  for (const codigo of codigos) expect(html).not.toContain(codigo);
});

test('saída encerra a sessão, e a entrada aceita o nome com outras maiúsculas', async ({ page }) => {
  const nome = novoNomeDeUsuario('saida');
  await cadastrarEEntrar(page, nome);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  await page.goto('/painel');
  await expect(page).toHaveURL(/\/entrar/);

  await entrarCom(page, nome.toUpperCase());
  await expect(page).toHaveURL(/\/painel/);
});

test('entrada recusada não diz se o nome de usuário existe', async ({ page }) => {
  const nome = novoNomeDeUsuario('enumeracao');
  await cadastrarEEntrar(page, nome);
  await page.context().clearCookies();

  for (const [quem, senha] of [
    [nome, 'senha errada de proposito'],
    [novoNomeDeUsuario('inexistente'), SENHA],
  ] as const) {
    await entrarCom(page, quem, senha);
    await expect(alerta(page)).toHaveText(ENTRADA_RECUSADA);
  }
});

test('cadastro recusa nome já usado, mesmo com outras maiúsculas, e nome reservado', async ({ page }) => {
  const nome = novoNomeDeUsuario('repetido');
  await cadastrarEEntrar(page, nome);
  await page.context().clearCookies();

  for (const [tentativa, erro] of [
    [nome.toUpperCase(), 'Esse nome de usuário já está em uso. Escolha outro.'],
    ['Adm1n', 'Esse nome não pode ser usado. Escolha outro.'],
  ] as const) {
    await page.goto('/criar-conta');
    await page.getByLabel('Nome de usuário').fill(tentativa);
    await page.getByLabel('Senha', { exact: true }).fill('outra senha qualquer longa');
    await page.getByLabel('Repita a senha').fill('outra senha qualquer longa');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByText(erro)).toBeVisible();
    await expect(page.getByLabel('Nome de usuário')).toBeFocused();
    await expect(listaDeCodigos(page)).toHaveCount(0);
  }
});

test('recuperar a senha com um código encerra as sessões, e o código não vale de novo', async ({ page, browser }) => {
  const nome = novoNomeDeUsuario('recuperar');
  const codigos = await cadastrarEEntrar(page, nome);

  const outro = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  const pagina = await outro.newPage();
  // Minúsculas e espaços no lugar dos hífens, como alguém copiaria de um papel.
  await recuperar(pagina, nome, codigos[0]!.toLowerCase().replaceAll('-', ' '));
  await expect(pagina).toHaveURL(/\/entrar\?senha=redefinida&restantes=9$/);
  const aviso = pagina.getByRole('main').getByRole('status');
  await expect(aviso).toContainText('Senha alterada, e todas as sessões da conta foram encerradas.');
  await expect(aviso).toContainText('Restam 9 códigos de recuperação.');
  // A recuperação não abre sessão.
  expect((await outro.cookies()).some((c) => c.name.endsWith('session_token'))).toBe(false);

  // A sessão aberta no cadastro caiu.
  await page.goto('/configuracoes');
  await expect(page).toHaveURL(/\/entrar/);

  // O mesmo código de novo, e um nome que não existe: a mesma resposta.
  await recuperar(pagina, nome, codigos[0]!, { senha: 'outra frase bem comprida' });
  await expect(alerta(pagina)).toHaveText(RECUPERACAO_RECUSADA);
  await recuperar(pagina, novoNomeDeUsuario('ninguem'), codigos[1]!);
  await expect(alerta(pagina)).toHaveText(RECUPERACAO_RECUSADA);

  // Código fora do formato: o erro fica no campo, com o foco nele.
  await recuperar(pagina, nome, 'ABC-123');
  await expect(pagina.getByText('Confira o código: são 16 letras e números, em quatro grupos de quatro.')).toBeVisible();
  await expect(pagina.getByLabel('Código de recuperação')).toBeFocused();

  // A senha antiga deixou de valer; a nova entra.
  await entrarCom(pagina, nome);
  await expect(alerta(pagina)).toHaveText(ENTRADA_RECUSADA);
  await entrarCom(pagina, nome, NOVA_SENHA);
  await expect(pagina).toHaveURL(/\/painel/);
  await outro.close();
});

test('código inventado, vindo de vários IPs, não trava a recuperação do dono', async ({ page, browser }) => {
  const nome = novoNomeDeUsuario('alvo');
  const codigos = await cadastrarEEntrar(page, nome);

  // Mais tentativas que o teto por nome (5 por hora): ele só conta falhas do segundo fator com o código certo.
  for (let tentativa = 1; tentativa <= 6; tentativa++) {
    const atacante = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
    const pagina = await atacante.newPage();
    await recuperar(pagina, nome, 'AAAA-BBBB-CCCC-DDDD');
    await expect(alerta(pagina)).toHaveText(RECUPERACAO_RECUSADA);
    await atacante.close();
  }
  await recuperar(page, nome, codigos[0]!);
  await expect(page).toHaveURL(/\/entrar\?senha=redefinida&restantes=9$/);
});

test('conta com verificação em duas etapas só troca a senha com o código do app, e o 2FA continua ligado', async ({ page }) => {
  const nome = novoNomeDeUsuario('recuperar-2fa');
  const codigos = await cadastrarEEntrar(page, nome);
  const { segredo } = await ativarDoisFatores(page);
  await page.context().clearCookies();

  // Só com a folha de códigos, nada muda.
  await recuperar(page, nome, codigos[0]!);
  await expect(alerta(page)).toHaveText(RECUPERACAO_RECUSADA);

  // Restam 9: a tentativa sem o segundo fator não gastou o código.
  await recuperar(page, nome, codigos[0]!, { segundoFator: codigoDoAutenticador(segredo) });
  await expect(page).toHaveURL(/\/entrar\?senha=redefinida&restantes=9$/);

  await entrarCom(page, nome, NOVA_SENHA);
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  await page.getByLabel('Código').fill(codigoDoAutenticador(segredo));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel/);
});

test('gerar novos códigos em Configurações pede a senha, mostra os novos uma vez e invalida os antigos', async ({ page }) => {
  const nome = novoNomeDeUsuario('novos-codigos');
  const antigos = await cadastrarEEntrar(page, nome);

  await page.goto('/configuracoes');
  await expect(page.getByText('10 restantes')).toBeVisible();
  await page.getByRole('button', { name: 'Gerar novos códigos' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Novos códigos de recuperação de senha' });
  await dialogo.getByLabel('Sua senha').fill('senha errada de proposito');
  await dialogo.getByRole('button', { name: 'Gerar códigos' }).click();
  await expect(dialogo.getByRole('alert')).toHaveText('Senha atual incorreta.');

  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByRole('button', { name: 'Gerar códigos' }).click();
  await expect(listaDeCodigos(dialogo)).toHaveCount(10);
  const novos = await listaDeCodigos(dialogo).allInnerTexts();
  expect(novos.filter((c) => antigos.includes(c))).toEqual([]);
  await semViolacoesGraves(page, 'diálogo com os códigos novos');

  // Os antigos já não valem: o Esc não pode levar os novos embora antes de "Já guardei".
  await page.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await page.getByRole('button', { name: 'Gerar novos códigos' }).click();
  await expect(listaDeCodigos(dialogo)).toHaveText(novos);

  // "Já guardei" descarta os códigos da tela: reabrir pede a senha de novo.
  await dialogo.getByRole('button', { name: 'Já guardei' }).click();
  await expect(dialogo).toBeHidden();
  await page.getByRole('button', { name: 'Gerar novos códigos' }).click();
  await expect(dialogo.getByLabel('Sua senha')).toBeVisible();
  await expect(dialogo.locator('code')).toHaveCount(0);
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();

  await page.context().clearCookies();
  await recuperar(page, nome, antigos[0]!);
  await expect(alerta(page)).toHaveText(RECUPERACAO_RECUSADA);
  await recuperar(page, nome, novos[0]!);
  await expect(page).toHaveURL(/restantes=9$/);
});

test('conta antiga entra com o e-mail, escolhe o nome de usuário e o e-mail sai da conta', async ({ page }) => {
  // Uma conta do tempo do e-mail, gravada direto no banco como o Better Auth gravava, com o hash de src/servidor/senha.ts.
  const id = `legado-${randomUUID()}`;
  const email = `${id}@exemplo.test`;
  const senha = 'senha local da conta antiga';
  const sal = randomBytes(16);
  const hash = scryptSync(senha.normalize('NFKC'), sal, 64, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  const senhaGuardada = ['scrypt', 2 ** 17, 8, 1, sal.toString('base64'), hash.toString('base64')].join('$');
  await noBanco(
    `insert into "user" (id, name, email, email_verified) values (${textoSql(id)}, 'Conta antiga', ${textoSql(email)}, false)`,
    `insert into account (id, user_id, account_id, provider_id, password) values (${textoSql(randomUUID())}, ${textoSql(id)}, ${textoSql(id)}, 'credential', ${textoSql(senhaGuardada)})`,
    `insert into preferencia (usuario_id, concluiu_boas_vindas) values (${textoSql(id)}, true)`,
  );

  await entrarCom(page, email, senha);
  await expect(page).toHaveURL(/\/escolher-nome/);
  // Nenhuma tela abre antes da escolha.
  await page.goto('/lancamentos');
  await expect(page).toHaveURL(/\/escolher-nome/);

  await expect(page.getByRole('button', { name: 'Sair e escolher depois' })).toBeVisible();
  await semViolacoesGraves(page, 'escolha do nome da conta antiga');

  const nome = novoNomeDeUsuario('antiga');
  await page.getByRole('textbox', { name: 'Nome de usuário' }).fill(nome);
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(listaDeCodigos(page)).toHaveCount(10);
  await page.getByRole('link', { name: 'Já guardei' }).click();
  await expect(page).toHaveURL(/\/painel/);

  await page.goto('about:blank');
  expect(await noBanco(`select id, email, username from "user" where id = ${textoSql(id)}`)).toEqual([{ id, email: null, username: nome }]);

  // O e-mail não entra mais; o nome escolhido, sim, com a mesma senha.
  await page.context().clearCookies();
  await entrarCom(page, email, senha);
  await expect(alerta(page)).toHaveText('E-mail ou senha incorretos.');
  await entrarCom(page, nome, senha);
  await expect(page).toHaveURL(/\/painel/);
});

test('sessão vencida no banco volta para a entrada', async ({ page }) => {
  const nome = novoNomeDeUsuario('vencida');
  await cadastrarEEntrar(page, nome);
  await expect(page.getByText(/Livre para gastar até/)).toBeVisible();
  await page.goto('about:blank');
  await noBanco(`update session set expires_at = now() - interval '1 minute' where user_id = (select id from "user" where username = ${textoSql(nome)})`);

  await page.goto('/painel');
  await expect(page).toHaveURL(/\/entrar/);
});

test('excluir a conta apaga os dados e impede nova entrada', async ({ page }) => {
  const nome = novoNomeDeUsuario('excluir');
  await cadastrarEEntrar(page, nome);

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Excluir minha conta' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Excluir a conta' });
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await dialogo.getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page).toHaveURL(/\?conta=excluida/);
  await expect(page.getByText('Sua conta e todos os seus dados foram excluídos.')).toBeVisible();

  await entrarCom(page, nome);
  await expect(alerta(page)).toHaveText(ENTRADA_RECUSADA);
});

test('nenhuma rota HTTP do Better Auth responde: só as Server Actions chegam a ele', async ({ request }) => {
  for (const rota of ['sign-in/username', 'sign-in/email', 'sign-up/email', 'conta-por-usuario/criar', 'conta-por-usuario/redefinir', 'get-session', 'change-password']) {
    expect((await request.post(`/api/auth/${rota}`, { data: {} })).status(), `POST ${rota}`).toBe(404);
    expect((await request.get(`/api/auth/${rota}`)).status(), `GET ${rota}`).toBe(404);
  }
});

test('verificação em duas etapas: a chave vale 10 minutos, fechar o diálogo não a troca, e a entrada pede o código', async ({ page }) => {
  const nome = novoNomeDeUsuario('dois-fatores');
  await cadastrarEEntrar(page, nome);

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

  // Prazo vencido, simulado no banco.
  await page.waitForLoadState('networkidle');
  await noBanco(`update verification set expires_at = now() - interval '1 minute' where identifier = '2fa-pendente:' || (select id from "user" where username = ${textoSql(nome)})`);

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
  await entrarCom(page, nome);
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  await page.getByLabel('Código').fill(codigoDoAutenticador(segredo));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel/);
});

test('senhas erradas de outro IP põem o nome em espera, mas o dono entra no navegador de sempre', async ({ page, browser }) => {
  const nome = novoNomeDeUsuario('bloqueio');
  const codigos = await cadastrarEEntrar(page, nome);
  // Sem a sessão, mas com o cookie do navegador reconhecido que o cadastro deixou.
  await page.context().clearCookies({ name: /session_token$/ });

  const atacante = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  const pagina = await atacante.newPage();
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    await entrarCom(pagina, nome, 'senha errada de proposito');
    await expect(alerta(pagina)).toHaveText(tentativa < 5 ? ENTRADA_RECUSADA : /^Muitas senhas erradas para este nome de usuário/);
  }
  // A espera vale para qualquer navegador desconhecido, mesmo com a senha certa, e a senha nem é conferida.
  await entrarCom(pagina, nome);
  await expect(alerta(pagina)).toHaveText(/^Muitas senhas erradas para este nome de usuário/);
  await atacante.close();

  await entrarCom(page, nome);
  await expect(page).toHaveURL(/\/painel/);

  // Num navegador novo, o código de recuperação também acaba com a espera.
  const outroAparelho = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  const novo = await outroAparelho.newPage();
  await recuperar(novo, nome, codigos[0]!);
  await expect(novo).toHaveURL(/\/entrar\?senha=redefinida&restantes=9$/);
  await entrarCom(novo, nome, NOVA_SENHA);
  await expect(novo).toHaveURL(/\/painel/);
  await outroAparelho.close();
});

test('2FA: código de reserva entra, o navegador reconhecido não pula o segundo fator, e desativar volta a pedir só a senha', async ({ page }) => {
  const nome = novoNomeDeUsuario('reserva');
  await cadastrarEEntrar(page, nome);
  const { reservas } = await ativarDoisFatores(page);
  expect(reservas.length).toBeGreaterThan(0);

  await sair(page);
  await entrarCom(page, nome);
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  await page.getByLabel('Código').fill(reservas[0]!);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel/);

  // O mesmo navegador, já reconhecido, ainda passa pelo segundo fator; o código de reserva usado não vale de novo.
  await sair(page);
  await entrarCom(page, nome);
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  await page.getByLabel('Código').fill(reservas[0]!);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(alerta(page)).toHaveText('Código incorreto ou expirado.');
  await page.getByLabel('Código').fill(reservas[1]!);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel/);

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Desativar' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Desativar verificação em duas etapas' });
  await dialogo.getByLabel('Sua senha').fill(SENHA);
  await dialogo.getByRole('button', { name: 'Desativar' }).click();
  await expect(page.getByRole('button', { name: 'Ativar', exact: true })).toBeVisible();
  await sair(page);
  await entrarCom(page, nome);
  await expect(page).toHaveURL(/\/painel/);
});

test('configurações abre com uma sessão criada há mais de 15 minutos', async ({ page }) => {
  // A lista de sessões já dependeu de uma API que exige sessão recente e derrubava a tela.
  const nome = novoNomeDeUsuario('sessao-antiga');
  await cadastrarEEntrar(page, nome);
  await expect(page.getByText(/Livre para gastar até/)).toBeVisible();
  await page.goto('about:blank');
  await noBanco(`update session set created_at = now() - interval '1 hour' where user_id = (select id from "user" where username = ${textoSql(nome)})`);

  const resposta = await page.goto('/configuracoes');
  expect(resposta?.status()).toBe(200);
  await expect(page.getByText('Sessões abertas', { exact: true })).toBeVisible();
});
