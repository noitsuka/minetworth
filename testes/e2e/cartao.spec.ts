import type { Page } from '@playwright/test';
import { cadastrarEEntrar, expect, novoNomeDeUsuario, semViolacoesGraves, test } from './apoio';

/*
 * Cadastro do cartão representando o dia de hoje. A conta começa com R$ 2.500,00 (cadastrarEEntrar).
 * Melhor dia de compra 1 e vencimento 8: em qualquer dia do mês, a última fatura fechou no dia 1º deste
 * mês e vence (ou venceu) no dia 8 deste mês, então ela sempre cabe no "Ainda a pagar" do painel.
 */

async function preencherCartao(pagina: Page, nome: string) {
  await pagina.getByLabel('Nome do cartão').fill(nome);
  await pagina.getByLabel('Limite total').fill('5.000,00');
  await pagina.getByLabel('Melhor dia de compra').fill('1');
  await pagina.getByLabel('Dia do vencimento').fill('8');
}

const valorDe = (pagina: Page, rotulo: string) => pagina.locator('dt', { hasText: rotulo }).locator('xpath=following-sibling::dd[1]');
const disponivel = (pagina: Page) => pagina.getByRole('region', { name: 'Limite' }).getByText(/^R\$/).first();

test('cartão com a fatura já paga, nas boas-vindas: nada a pagar, o saldo da conta não muda e o limite fica inteiro', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('cartao-pago'), { pularBoasVindas: false });
  await page.getByRole('link', { name: 'Pular este passo' }).click();
  await expect(page).toHaveURL(/passo=3/);
  await page.getByRole('link', { name: 'Pular este passo' }).click();
  await expect(page).toHaveURL(/passo=4/);
  await page.getByRole('button', { name: 'Sim' }).click();
  await preencherCartao(page, 'Cartão pago');
  // "Já paguei" vem marcado: quem já pagou não informa nada.
  await expect(page.getByRole('radio', { name: 'Já paguei' })).toBeChecked();
  await expect(page.getByText('O pagamento já saiu do saldo da sua conta, então nada é lançado.')).toBeVisible();
  await expect(page.getByText('Limite disponível: R$ 5.000,00')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar cartão' }).click();
  await page.getByRole('button', { name: 'Ir para o painel' }).click();
  await expect(page).toHaveURL(/\/painel/);

  await expect(page.getByText('Nas suas contas hoje').locator('xpath=following-sibling::*[1]')).toHaveText('R$ 2.500,00');
  const cartoes = page.getByRole('region', { name: 'Cartões', exact: true });
  await expect(cartoes.getByText('Sem fatura a pagar')).toBeVisible();
  await expect(cartoes.getByText('0% do limite usado')).toBeVisible();

  await cartoes.getByRole('link', { name: 'Cartão pago' }).click();
  await expect(page.getByRole('heading', { name: /Fatura de/ })).toBeVisible();
  await expect(valorDe(page, 'Saldo a pagar')).toHaveText('R$ 0,00');
  await expect(disponivel(page)).toHaveText('R$ 5.000,00');
  // A fechada aparece paga e vazia, com o caminho para corrigir se a pessoa errou.
  await page.getByRole('link', { name: /Fatura anterior/ }).click();
  await expect(page.getByText('Ela fechou sem nada registrado aqui.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Corrigir valor' })).toBeVisible();
});

test('cartão com a fatura paga em parte: o que falta fica a pagar no painel e no cartão, sem mexer na conta', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('cartao-parte'));
  await page.goto('/cartoes/novo');
  await preencherCartao(page, 'Cartão em parte');
  await page.getByRole('radio', { name: 'Paguei uma parte' }).check();
  await page.getByLabel('Quanto falta pagar').fill('300,00');
  await page.getByLabel(/Gastos desde/).fill('120,00');
  await expect(page.getByText('Limite disponível: R$ 4.580,00')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar cartão' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cartão criado.' })).toBeVisible();

  // Abre na fatura fechada, a que falta pagar.
  await expect(valorDe(page, 'Saldo a pagar')).toHaveText('R$ 300,00');
  await expect(page.getByRole('link', { name: 'Saldo da fatura ao cadastrar o cartão' })).toBeVisible();
  await expect(disponivel(page)).toHaveText('R$ 4.580,00');
  await page.getByRole('link', { name: /Próxima fatura/ }).click();
  await expect(valorDe(page, 'Saldo a pagar')).toHaveText('R$ 120,00');

  await page.goto('/painel');
  await expect(page.getByText('Nas suas contas hoje').locator('xpath=following-sibling::*[1]')).toHaveText('R$ 2.500,00');
  await expect(valorDe(page, 'Ainda a pagar')).toContainText('−R$ 300,00');
  await expect(page.getByText(/^Livre para gastar até/).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 2.200,00');
});

test('compra parcelada antiga: só as parcelas que faltam, no limite e nas faturas; cancelar as futuras devolve o limite', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('cartao-parcelas'));
  await page.goto('/cartoes/novo');
  await preencherCartao(page, 'Cartão parcelado');
  await page.getByRole('button', { name: 'Adicionar compra parcelada' }).click();
  await expect(page.getByLabel('Descrição')).toBeFocused();
  await page.getByLabel('Descrição').fill('Geladeira');
  await page.getByLabel('Valor da parcela').fill('250,00');
  await page.getByLabel('Parcela atual').fill('5');
  await page.getByLabel('Total de parcelas').fill('10');
  await expect(page.getByText(/^Faltam 6 parcelas/)).toBeVisible();
  await expect(page.getByText('Limite disponível: R$ 3.500,00')).toBeVisible();
  await semViolacoesGraves(page, 'cadastro do cartão com compra parcelada');
  await page.getByRole('button', { name: 'Adicionar cartão' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cartão criado.' })).toBeVisible();

  await expect(disponivel(page)).toHaveText('R$ 3.500,00');
  await expect(page.getByText(/parcela 5\/10/)).toBeVisible();
  await expect(valorDe(page, 'Saldo a pagar')).toHaveText('R$ 250,00');
  await page.getByRole('link', { name: /Próxima fatura/ }).click();
  await expect(page.getByText(/parcela 6\/10/)).toBeVisible();

  // No cartão já cadastrado, outra compra antiga entra pelo mesmo formulário.
  await page.getByRole('button', { name: 'Compra parcelada antiga' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByLabel('Descrição').fill('Celular');
  await dialogo.getByLabel('Valor da parcela').fill('100,00');
  await dialogo.getByLabel('Parcela atual').fill('10');
  await dialogo.getByLabel('Total de parcelas').fill('10');
  await dialogo.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Compra parcelada registrada nas faturas.' })).toBeVisible();
  await expect(disponivel(page)).toHaveText('R$ 3.400,00');

  await page.getByRole('button', { name: 'Ações da compra Geladeira' }).click();
  await page.getByRole('button', { name: 'Cancelar parcelas futuras' }).click();
  await page.getByRole('button', { name: 'Cancelar parcelas', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Parcelas futuras canceladas.' })).toBeVisible();
  await expect(disponivel(page)).toHaveText('R$ 4.900,00');

  // Nada disso é gasto do mês: as compras são de antes do app.
  await page.goto('/painel');
  await expect(valorDe(page, 'Gasto')).toHaveText('R$ 0,00');
});
