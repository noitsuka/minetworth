import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { ambiente } from './ambiente';
import { banco } from './banco/cliente';
import { ErroDeNegocio } from './erros';

/**
 * Limite de tentativas em janela fixa, guardado no Postgres. Em funções serverless
 * cada instância tem a própria memória, então um contador em memória não limitaria nada.
 *
 * As Server Actions chamam a API do Better Auth direto, e ele não tem rota HTTP no app: os
 * limites de entrada, cadastro e recuperação são todos estes.
 * As chaves são HMAC de IP, nome de usuário e e-mail: o banco guarda contagens, não identificadores.
 */
export async function consumirTentativa(chave: string, limite: number, janelaEmSegundos: number, peso = 1): Promise<boolean> {
  const hash = createHmac('sha256', ambiente().BETTER_AUTH_SECRET).update(chave).digest('base64url');
  const { rows } = await banco().execute<{ contagem: number }>(sql`
    insert into limite_de_taxa (chave, contagem, janela_iniciada_em)
    values (${hash}, ${peso}, now())
    on conflict (chave) do update set
      contagem = case
        when limite_de_taxa.janela_iniciada_em < now() - make_interval(secs => ${janelaEmSegundos}) then ${peso}
        else limite_de_taxa.contagem + ${peso}
      end,
      janela_iniciada_em = case
        when limite_de_taxa.janela_iniciada_em < now() - make_interval(secs => ${janelaEmSegundos}) then now()
        else limite_de_taxa.janela_iniciada_em
      end
    returning contagem`);

  if (Math.random() < 0.01) {
    await banco().execute(sql`delete from limite_de_taxa where janela_iniciada_em < now() - interval '1 day'`);
  }
  return (rows[0]?.contagem ?? Number.POSITIVE_INFINITY) <= limite;
}

/**
 * Teto de gravações por usuário: 60 por minuto. Uso normal não chega perto; o limite
 * existe para um script com sessão válida não encher o banco nem a conta da hospedagem.
 */
export async function limitarEscritas(usuarioId: string, peso = 1): Promise<void> {
  if (!(await consumirTentativa(`escrita:usuario:${usuarioId}`, 60, 60, peso))) {
    throw new ErroDeNegocio('Muitas gravações seguidas. Espere um minuto e tente de novo.');
  }
}

/**
 * Teto diário de hashes de senha por IP, somando todas as telas. Cada hash (scrypt de 128 MiB) custa
 * uns 0,35 s de CPU, e o plano grátis da Vercel tem 4 h por mês: no teto, um IP gasta perto de 7% do
 * mês (contas em docs/IMPLANTACAO.md, seção 5). Conta antes do hash, com peso igual ao número de hashes.
 */
export const cotaDeHashes = (ip: string) => [`hash:ip:${ip}`, 100, 24 * 60 * 60] as const;
export const COTA_DE_HASHES_ESGOTADA = 'Muitas tentativas com senha nesta conexão. Tente de novo daqui a algumas horas.';

/**
 * IP do cliente. Na Vercel, x-forwarded-for é reescrito pela borda e não aceita valor
 * vindo do cliente; atrás de outro proxy, revise esta função.
 *
 * Ação enviada a uma página que não a tem: o Next a reenvia por fetch à página que tem, com
 * x-action-forwarded (next/dist/server/app-render/action-handler.js, createForwardedActionResponse).
 * Esse segundo pedido passa de novo pela borda e chegaria com o IP da própria função, então todos
 * os reenviados dividem uma chave só. O app não reenvia ações no uso normal; quem faz isso é um script.
 */
export async function ipDaRequisicao(): Promise<string> {
  const cabecalhos = await headers();
  if (cabecalhos.has('x-action-forwarded')) return 'encaminhado';
  const valor = cabecalhos.get('x-forwarded-for') ?? '';
  return chaveDoIp(valor.split(',')[0]?.trim() || 'desconhecido');
}

/**
 * IPv4 fica como veio. IPv6 vira o prefixo /64: um provedor comum entrega um /64 inteiro a cada
 * cliente, e contar por endereço daria 2^64 chaves a uma pessoa só. IPv4 mapeado (::ffff:a.b.c.d) volta a IPv4.
 */
export function chaveDoIp(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  // O IPv4 escrito no fim de um IPv6 ocupa dois grupos.
  const texto = ip.toLowerCase().replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => `${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`);
  const [esquerda = [], direita] = texto.split('::').map((parte) => (parte ? parte.split(':') : []));
  const grupos = direita ? [...esquerda, ...Array<string>(8 - esquerda.length - direita.length).fill('0'), ...direita] : esquerda;
  const numeros = grupos.map((g) => parseInt(g, 16));
  if (numeros.slice(0, 5).every((n) => n === 0) && numeros[5] === 0xffff) {
    return [numeros[6]! >> 8, numeros[6]! & 255, numeros[7]! >> 8, numeros[7]! & 255].join('.');
  }
  return `${numeros
    .slice(0, 4)
    .map((n) => n.toString(16))
    .join(':')}::/64`;
}
