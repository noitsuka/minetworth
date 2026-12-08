import type { Page } from '@playwright/test';
import { cadastrarEEntrar, expect, ipDeTeste, novoNomeDeUsuario, SENHA, test } from './apoio';

test.describe.configure({ mode: 'serial' });

/** De qualquer passo das boas-vindas direto ao painel. */
async function terminarDepois(pagina: Page) {
  await pagina.getByRole('button', { name: 'Terminar depois' }).click();
  await expect(pagina).toHaveURL(/\/painel/);
}

test('boas-vindas completas, despesa, compra parcelada, edição e exclusão', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('lancamentos'), { pularBoasVindas: false });

  // Passo 2: renda
  await page.getByLabel('Quanto cai na conta').fill('4.300,00');
  await page.getByLabel('Dia em que cai').fill('5');
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Passo 3: uma conta fixa; o dia vem vazio e é pedido junto com o valor
  await page.getByRole('group', { name: 'Aluguel' }).getByLabel('Valor').fill('1.450,00');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('group', { name: 'Aluguel' }).getByText('Informe o dia.')).toBeVisible();
  await page.getByRole('group', { name: 'Aluguel' }).getByLabel('Dia').fill('10');
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Passo 4: cartão, depois da pergunta
  await page.getByRole('button', { name: 'Sim' }).click();
  await expect(page.getByLabel('Nome do cartão')).toBeFocused();
  await page.getByLabel('Nome do cartão').fill('Cartão de teste');
  await page.getByLabel('Limite total').fill('5.000,00');
  await page.getByLabel('Melhor dia de compra').fill('3');
  await page.getByLabel('Dia do vencimento').fill('10');
  await page.getByRole('button', { name: 'Adicionar cartão' }).click();
  await expect(page.getByText('Cartão de teste')).toBeVisible();
  await expect(page.getByText('Aluguel, todo dia')).toBeVisible();
  await page.getByRole('button', { name: 'Ir para o painel' }).click();
  // Espera o redirecionamento da ação: sem isso, ele chega depois e tira a página do formulário.
  await expect(page).toHaveURL(/\/painel/);
  // O cartão recém-cadastrado aparece no painel, mesmo sem fatura a pagar.
  const cartoes = page.getByRole('region', { name: 'Cartões', exact: true });
  await expect(cartoes.getByRole('link', { name: 'Cartão de teste' })).toBeVisible();
  await expect(cartoes.getByText('Sem fatura a pagar')).toBeVisible();

  // Despesa paga na conta
  await page.goto('/lancamentos/novo');
  await page.getByLabel('Valor', { exact: true }).fill('82,00');
  await page.getByLabel('Descrição').fill('Farmácia');
  await page.getByLabel('Categoria').selectOption({ label: 'Saúde' });
  await page.getByRole('button', { name: 'Registrar despesa' }).click();
  await expect(page.getByRole('status')).toContainText('Despesa registrada.');
  await expect(page.getByRole('link', { name: 'Farmácia' })).toBeVisible();

  // Compra parcelada no cartão
  await page.goto('/lancamentos/novo');
  await page.getByLabel('Valor', { exact: true }).fill('1.000,00');
  await page.getByLabel('Descrição').fill('Notebook');
  await page.getByLabel('Pago com').selectOption({ label: 'Cartão de teste' });
  await page.getByLabel('Categoria').selectOption({ label: 'Compras' });
  await page.getByText('Parcelar, repetir e observações').click();
  await page.getByLabel('Parcelas').fill('3');
  await expect(page.getByText('3x de R$ 333,33; a primeira com R$ 333,34.')).toBeVisible();
  await page.getByRole('button', { name: 'Registrar despesa' }).click();
  await expect(page.getByText(/parcela 1\/3/)).toBeVisible();

  // Edição do valor da farmácia
  await page.getByRole('link', { name: 'Farmácia' }).click();
  await page.getByLabel('Valor', { exact: true }).fill('95,50');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toContainText('Alterações salvas.');
  await expect(page.getByText('−R$ 95,50')).toBeVisible();

  // Cancelar a exclusão não apaga nada (já houve um Cancelar que disparava a ação).
  await page.getByRole('link', { name: 'Farmácia' }).click();
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();
  // Nenhum POST pode sair do Cancelar; sem esta espera, o reload correria com a exclusão.
  const houvePost = page.waitForRequest((r) => r.method() === 'POST', { timeout: 1_000 }).then(
    () => true,
    () => false,
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await houvePost).toBe(false);
  await page.reload();
  await expect(page.getByLabel('Descrição')).toHaveValue('Farmácia');

  // Exclusão com confirmação: espera o aviso da ação antes de conferir a lista.
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByRole('status')).toContainText('Lançamento excluído.');
  await expect(page.getByRole('link', { name: 'Farmácia' })).toHaveCount(0);
});

test('isolamento: ninguém abre o lançamento de outra pessoa pelo endereço', async ({ browser }) => {
  const ana = await browser.newPage({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  await cadastrarEEntrar(ana, novoNomeDeUsuario('ana'), { pularBoasVindas: false });
  await terminarDepois(ana);
  await ana.goto('/lancamentos/novo');
  await ana.getByLabel('Valor', { exact: true }).fill('10,00');
  await ana.getByLabel('Descrição').fill('Particular da Ana');
  await ana.getByLabel('Categoria').selectOption({ label: 'Lazer' });
  await ana.getByRole('button', { name: 'Registrar despesa' }).click();
  await ana.getByRole('link', { name: 'Particular da Ana' }).click();
  await expect(ana).toHaveURL(/\/lancamentos\/[0-9a-f-]{36}/);
  const endereco = new URL(ana.url()).pathname;

  const bruno = await browser.newPage({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  await cadastrarEEntrar(bruno, novoNomeDeUsuario('bruno'), { pularBoasVindas: false });
  await terminarDepois(bruno);
  const resposta = await bruno.goto(endereco);
  expect(resposta?.status()).toBe(404);
  await bruno.goto('/lancamentos?busca=Particular');
  await expect(bruno.getByText('Nenhum lançamento com esses filtros')).toBeVisible();
});

test('filtro: reenvio durante o pendente, foco depois do envio e campos que seguem o endereço', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('filtro'));
  await page.goto('/lancamentos');
  const filtrar = page.getByRole('button', { name: 'Filtrar' });
  const tipo = page.getByLabel('Tipo', { exact: true });
  const busca = page.getByLabel('Buscar pela descrição');

  // A primeira resposta demora: quem muda o tipo e filtra de novo não perde a escolha quando ela chega.
  await page.route(/\/lancamentos\?.*tipo=despesa/, async (rota) => {
    if (rota.request().headers()['rsc']) await new Promise((r) => setTimeout(r, 2_000));
    await rota.continue();
  });
  await tipo.selectOption('despesa');
  await filtrar.click();
  await expect(filtrar).toHaveAttribute('aria-busy', 'true');
  await expect(filtrar).not.toHaveAttribute('aria-disabled', 'true');
  await tipo.selectOption('receita');
  await filtrar.click();
  await expect(page).toHaveURL(/tipo=receita/);
  await expect(filtrar).not.toHaveAttribute('aria-busy', 'true');
  await expect(tipo).toHaveValue('receita');
  await expect(filtrar).toBeFocused();

  // Enter na busca: o campo volta remontado com a query nova, e o foco volta a ele.
  await busca.fill('mercado');
  await busca.press('Enter');
  await expect(page.getByRole('heading', { name: 'Busca: “mercado”' })).toBeVisible();
  await expect(busca).toBeFocused();

  // Query trocada por link: o que foi digitado sem enviar não fica no campo.
  await busca.fill('não enviado');
  await page.getByRole('link', { name: 'Limpar', exact: true }).click();
  await expect(page).toHaveURL(/\/lancamentos$/);
  await expect(busca).toHaveValue('');
  await expect(tipo).toHaveValue('');
});

test('boas-vindas: terminar depois já no passo 1 leva ao painel, que convida a cadastrar a conta', async ({ page }) => {
  await page.goto('/criar-conta');
  await page.getByLabel('Nome de usuário').fill(novoNomeDeUsuario('passo-1'));
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.getByRole('link', { name: 'Já guardei' }).click();
  await expect(page.getByText('Passo 1 de 4', { exact: true })).toBeVisible();
  await terminarDepois(page);
  await expect(page.getByRole('heading', { name: 'Nenhuma conta cadastrada' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Adicionar conta' })).toBeVisible();
});
