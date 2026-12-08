import { createHmac, randomInt } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { test as testeBase, expect, type Page } from '@playwright/test';
import { Client } from 'pg';
import { BANCO, SEGREDO } from './ambiente';

export { expect };

export const SENHA = 'lampada verde no corredor';

/** IP fictício da faixa privada, no cabeçalho que a borda da Vercel preencheria. */
export function ipDeTeste(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}

/**
 * Cada teste faz o papel de um cliente diferente, com IP próprio. No mesmo IP os testes
 * somariam cadastros e esbarrariam no limite de 3 por hora, que é o comportamento certo
 * para um cliente só.
 */
export const test = testeBase.extend({
  context: async ({ context }, usar) => {
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': ipDeTeste() });
    await usar(context);
  },
});

let contador = 0;

/** Nome de usuário único por teste, no formato que o cadastro aceita. */
export function novoNomeDeUsuario(prefixo: string): string {
  return `${prefixo.replace(/-/g, '.')}.${Date.now().toString(36)}${contador++}`;
}

/** Valor entre aspas simples para SQL sem parâmetros (ver noBanco). */
export const textoSql = (valor: string) => `'${valor.replaceAll("'", "''")}'`;

/**
 * Consulta direta no banco do E2E. O PGlite atende uma sessão só: quem chama espera a página parar
 * de pedir, e cada consulta vai sem parâmetros, numa mensagem só, que não se intercala com as do app.
 */
export async function noBanco(...consultas: string[]) {
  const cliente = new Client({ connectionString: BANCO });
  await cliente.connect();
  try {
    const linhas = [];
    for (const sql of consultas) linhas.push((await cliente.query(sql)).rows);
    return linhas.at(-1) ?? [];
  } finally {
    await cliente.end();
  }
}

/**
 * Põe a contagem de hashes de senha do dia no app inteiro (orcamentoDeHashes, em src/servidor/limite-de-taxa.ts)
 * em `contagem`; com null, apaga a contagem. A chave é o HMAC do nome com o segredo do E2E, como o app grava.
 */
export async function contagemDeHashesDoDia(contagem: number | null) {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const chave = textoSql(createHmac('sha256', SEGREDO).update(`hash:dia:${dia}`).digest('base64url'));
  await noBanco(
    `delete from limite_de_taxa where chave = ${chave}`,
    ...(contagem === null ? [] : [`insert into limite_de_taxa (chave, contagem, janela_iniciada_em) values (${chave}, ${contagem}, now())`]),
  );
}

/** Código de 6 números do app autenticador para o segredo em base32 (RFC 6238: SHA-1, 30 s). */
export function codigoDoAutenticador(segredo: string): string {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...segredo.replace(/=+$/, '').toUpperCase()].map((c) => alfabeto.indexOf(c).toString(2).padStart(5, '0')).join('');
  const chave = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac('sha1', chave).update(contador).digest();
  const inicio = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/**
 * Verificação automática com axe-core, regras WCAG 2.2 A e AA. Não substitui teste com leitor de tela e
 * teclado, mas pega rótulos faltando, contraste e ARIA inválido.
 */
export async function semViolacoesGraves(page: Page, onde = page.url()) {
  const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), onde).toEqual([]);
}

/** Preenche e envia a entrada. */
export async function entrarCom(pagina: Page, usuario: string, senha = SENHA) {
  await pagina.goto('/entrar');
  await pagina.getByLabel('Nome de usuário').fill(usuario);
  await pagina.getByLabel('Senha', { exact: true }).fill(senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
}

/**
 * Cadastro completo: formulário, códigos de recuperação mostrados uma vez, acesso imediato e
 * boas-vindas até o painel. Devolve os códigos para os testes de recuperação.
 */
export async function cadastrarEEntrar(pagina: Page, nomeDeUsuario: string, opcoes: { pularBoasVindas?: boolean } = {}) {
  await pagina.goto('/criar-conta');
  await pagina.getByLabel('Nome de usuário').fill(nomeDeUsuario);
  await pagina.getByLabel('Senha', { exact: true }).fill(SENHA);
  await pagina.getByLabel('Repita a senha').fill(SENHA);
  await pagina.getByRole('button', { name: 'Criar conta' }).click();
  const lista = pagina.getByRole('list', { name: 'Códigos de recuperação' }).locator('code');
  await expect(lista).toHaveCount(10);
  const codigos = await lista.allInnerTexts();
  expect((await pagina.context().cookies()).some((c) => c.name.endsWith('session_token'))).toBe(true);
  await pagina.getByRole('link', { name: 'Já guardei' }).click();
  await expect(pagina).toHaveURL(/\/boas-vindas/);

  await pagina.getByLabel('Saldo de hoje').fill('2.500,00');
  await pagina.getByRole('button', { name: 'Continuar' }).click();
  await expect(pagina).toHaveURL(/passo=2/);
  if (opcoes.pularBoasVindas !== false) {
    await pagina.getByRole('button', { name: 'Terminar depois' }).click();
    await expect(pagina).toHaveURL(/\/painel/);
  }
  return codigos;
}
