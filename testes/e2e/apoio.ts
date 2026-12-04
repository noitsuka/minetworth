import { randomInt } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test as testeBase, expect, type Page } from '@playwright/test';

export { expect };

export const SENHA = 'lampada verde no corredor';

/** IP fictício da faixa privada, no cabeçalho que a borda da Vercel preencheria. */
export function ipDeTeste(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}

/**
 * Cada teste faz o papel de um cliente diferente, com IP próprio. No mesmo IP os testes
 * somariam cadastros e esbarrariam no limite de 5 por hora, que é o comportamento certo
 * para um cliente só.
 */
export const test = testeBase.extend({
  context: async ({ context }, usar) => {
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': ipDeTeste() });
    await usar(context);
  },
});

let contador = 0;

/** E-mail único por teste no domínio reservado .test. */
export function novoEmail(prefixo: string): string {
  return `${prefixo}-${Date.now()}-${contador++}@exemplo.test`;
}

/** Último link enviado para o endereço, lido do arquivo que o app grava nos testes. */
export async function linkDoEmail(para: string, assunto: RegExp): Promise<string> {
  const pasta = path.join(process.cwd(), '.dados', 'emails');
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    // O e-mail sai depois da resposta: no primeiro envio a pasta pode ainda não existir.
    const arquivos = (existsSync(pasta) ? readdirSync(pasta) : [])
      .filter((a) => a.includes(para.replace(/[^a-z0-9@._-]/gi, '_')))
      .sort()
      .reverse();
    for (const arquivo of arquivos) {
      const email = JSON.parse(readFileSync(path.join(pasta, arquivo), 'utf8')) as { assunto: string; texto: string };
      if (assunto.test(email.assunto)) {
        const link = email.texto.match(/https?:\/\/\S+/)?.[0];
        if (link) return link;
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Nenhum e-mail "${assunto}" para ${para}.`);
}

/**
 * Cadastro completo: formulário, confirmação por e-mail, entrada com a senha e boas-vindas
 * até o painel. O link de confirmação não abre sessão: quem o abre ainda precisa da senha.
 */
export async function cadastrarEEntrar(pagina: Page, email: string, opcoes: { pularBoasVindas?: boolean } = {}) {
  await pagina.goto('/criar-conta');
  await pagina.getByLabel('Como quer ser chamado').fill('Pessoa de teste');
  await pagina.getByLabel('E-mail').fill(email);
  await pagina.getByLabel('Senha').fill(SENHA);
  await pagina.getByText('Li e aceito').click();
  await pagina.getByRole('button', { name: 'Criar conta' }).click();
  await expect(pagina.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();

  await pagina.goto(await linkDoEmail(email, /Confirme seu e-mail/));
  await expect(pagina).toHaveURL(/\/entrar\?/);
  await expect(pagina.getByText('E-mail confirmado. Entre com sua senha para começar.')).toBeVisible();
  expect((await pagina.context().cookies()).some((c) => c.name.endsWith('session_token'))).toBe(false);
  await pagina.getByLabel('E-mail').fill(email);
  await pagina.getByLabel('Senha', { exact: true }).fill(SENHA);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await expect(pagina).toHaveURL(/\/boas-vindas/);

  await pagina.getByLabel('Saldo de hoje').fill('2.500,00');
  await pagina.getByRole('button', { name: 'Continuar' }).click();
  await expect(pagina).toHaveURL(/passo=2/);
  if (opcoes.pularBoasVindas !== false) {
    await pagina.getByRole('link', { name: 'Pular este passo' }).click();
    await pagina.getByRole('link', { name: 'Pular este passo' }).click();
    await pagina.getByRole('link', { name: 'Pular este passo' }).click();
    await pagina.getByRole('button', { name: 'Ir para o painel' }).click();
    await expect(pagina).toHaveURL(/\/painel/);
  }
}

export async function sair(pagina: Page) {
  await pagina.goto('/configuracoes');
  await pagina.context().clearCookies();
}
