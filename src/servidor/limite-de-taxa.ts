import 'server-only';
import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { ambiente } from './ambiente';
import { banco } from './banco/cliente';
import { ErroDeNegocio } from './erros';

/**
 * Limite de tentativas em janela fixa, guardado no Postgres. Em funções serverless
 * cada instância tem a própria memória, então um contador em memória não limitaria nada.
 *
 * As Server Actions chamam a API do Better Auth direto, sem passar pelo limite dele, que só
 * vale para as rotas HTTP (/api/auth/*, onde só ficaram os links dos e-mails).
 * As chaves são HMAC de IP e e-mail: o banco guarda contagens, não endereços.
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
 * IP do cliente. Na Vercel, x-forwarded-for é reescrito pela borda e não aceita valor
 * vindo do cliente; atrás de outro proxy, revise esta função.
 */
export async function ipDaRequisicao(): Promise<string> {
  const valor = (await headers()).get('x-forwarded-for') ?? '';
  return valor.split(',')[0]?.trim() || 'desconhecido';
}
