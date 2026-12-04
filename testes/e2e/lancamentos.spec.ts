import { cadastrarEEntrar, expect, ipDeTeste, novoEmail, test } from './apoio';

test.describe.configure({ mode: 'serial' });

test('boas-vindas completas, despesa, compra parcelada, edição e exclusão', async ({ page }) => {
  await cadastrarEEntrar(page, novoEmail('lancamentos'), { pularBoasVindas: false });

  // Passo 2: renda
  await page.getByLabel('Valor líquido').fill('4.300,00');
  await page.getByLabel('Dia em que cai').fill('5');
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Passo 3: uma conta fixa
  await page.getByRole('group', { name: 'Aluguel' }).getByLabel('Valor').fill('1.450,00');
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Passo 4: cartão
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
  await cadastrarEEntrar(ana, novoEmail('ana'));
  await ana.goto('/lancamentos/novo');
  await ana.getByLabel('Valor', { exact: true }).fill('10,00');
  await ana.getByLabel('Descrição').fill('Particular da Ana');
  await ana.getByLabel('Categoria').selectOption({ label: 'Lazer' });
  await ana.getByRole('button', { name: 'Registrar despesa' }).click();
  await ana.getByRole('link', { name: 'Particular da Ana' }).click();
  await expect(ana).toHaveURL(/\/lancamentos\/[0-9a-f-]{36}/);
  const endereco = new URL(ana.url()).pathname;

  const bruno = await browser.newPage({ extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });
  await cadastrarEEntrar(bruno, novoEmail('bruno'));
  const resposta = await bruno.goto(endereco);
  expect(resposta?.status()).toBe(404);
  await bruno.goto('/lancamentos?busca=Particular');
  await expect(bruno.getByText('Nenhum lançamento com esses filtros')).toBeVisible();
});
