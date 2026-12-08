import 'server-only';
import { headers } from 'next/headers';
import { ambiente, CHAVE_DE_TESTE_DO_TURNSTILE } from './ambiente';
import { consumirTentativa } from './limite-de-taxa';
import { registrarFalha } from './registro';

/*
 * Verificação contra robôs com o Cloudflare Turnstile, nas telas que conferem senha sem sessão (entrar, criar
 * conta, recuperar a conta). O formulário manda o token no campo `desafio`, e a Server Action o confere aqui
 * antes de qualquer contagem e de qualquer hash. O token aprovado abre o terço do orçamento de hashes que
 * fica fora do alcance de quem não resolveu a verificação (orcamentoDeHashes, em limite-de-taxa.ts). Sem
 * token, com token recusado ou com a Cloudflare fora do ar, o pedido segue com os tetos de quem não a
 * resolveu, e a falha da verificação nunca recusa um pedido sozinha. Ver docs/SEGURANCA.md.
 */

export type AcaoDoDesafio = 'entrar' | 'criar-conta' | 'recuperar-conta';
export type ConfiguracaoDoDesafio = { chave: string; nonce?: string } | null;

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
// Erros que dizem que a configuração está errada ou que a Cloudflare falhou, e não o visitante.
const ERROS_DO_LADO_DE_CA = ['missing-input-secret', 'invalid-input-secret', 'bad-request', 'internal-error'];

/** Chave pública do widget e o nonce da CSP desta página; null com a verificação desligada. */
export async function configuracaoDoDesafio(): Promise<ConfiguracaoDoDesafio> {
  const chave = ambiente().TURNSTILE_SITE_KEY;
  return chave ? { chave, nonce: (await headers()).get('x-nonce') ?? undefined } : null;
}

/** Aprovado só quando a Cloudflare aceita o token para esta ação e este endereço, e só na primeira vez que ele chega. */
export async function conferirDesafio(token: string | undefined, acao: AcaoDoDesafio): Promise<boolean> {
  const segredo = ambiente().TURNSTILE_SECRET_KEY;
  // 2048 caracteres é o tamanho máximo do token (documentação do Siteverify).
  if (!segredo || !token || token.length > 2048) return false;
  const chaveDeTeste = CHAVE_DE_TESTE_DO_TURNSTILE.test(segredo);
  // A Cloudflare pode aprovar o mesmo token em pedidos simultâneos; aqui ele vale uma vez nos 5 minutos de
  // validade. As chaves de teste aprovam sempre o mesmo token fictício, então ficam fora dessa conta.
  if (!chaveDeTeste && !(await consumirTentativa(`desafio:${token}`, 1, 300))) return false;

  let resultado: { success?: boolean; hostname?: string; action?: string; 'error-codes'?: string[] };
  try {
    // Sem o IP do visitante (`remoteip`, opcional): a Cloudflare já o recebe do navegador.
    const resposta = await fetch(SITEVERIFY, {
      method: 'POST',
      body: new URLSearchParams({ secret: segredo, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!resposta.ok) throw new Error(`Siteverify respondeu ${resposta.status}.`);
    resultado = await resposta.json();
  } catch (erro) {
    registrarFalha('desafio', erro);
    return false;
  }
  const erros = resultado['error-codes'] ?? [];
  if (erros.some((codigo) => ERROS_DO_LADO_DE_CA.includes(codigo))) registrarFalha('desafio', new Error(`Siteverify: ${erros.join(', ')}.`));
  if (resultado.success !== true) return false;
  // Com as chaves de teste, o Siteverify responde sempre example.com e nenhuma ação.
  return chaveDeTeste || (resultado.hostname === new URL(ambiente().BETTER_AUTH_URL).hostname && resultado.action === acao);
}
