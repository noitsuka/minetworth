import 'server-only';
import { createHmac, hkdfSync, randomInt, timingSafeEqual } from 'node:crypto';
import { and, count, eq, isNull } from 'drizzle-orm';
import { ambiente } from './ambiente';
import { banco } from './banco/cliente';
import { codigoDeRecuperacao } from './banco/esquema';
import type { Banco, Transacao } from './banco/transacao';

/*
 * Códigos de recuperação de senha: a única forma de trocar a senha sem estar logado, porque o app
 * não guarda e-mail. São outros que não os códigos do 2FA. Cada código vale uma vez; o banco guarda
 * só o verificador, e nem código nem verificador vão para log ou resposta além da que os mostra.
 */

export const QUANTIDADE_DE_CODIGOS = 10;

/** Base32 de Crockford: sem I, L, O e U, que se confundem com 1, 0 e V na leitura. */
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 16 símbolos de 32 possíveis: 80 bits por código. */
const TAMANHO = 16;

/** Códigos novos, em grupos de 4: "7KQ2-M9XD-4TPA-HC3B". randomInt usa o gerador criptográfico do sistema. */
export function gerarCodigos(): string[] {
  return Array.from({ length: QUANTIDADE_DE_CODIGOS }, () =>
    Array.from({ length: TAMANHO }, () => ALFABETO[randomInt(ALFABETO.length)])
      .join('')
      .replace(/(.{4})(?!$)/g, '$1-'),
  );
}

/**
 * Como foi digitado ou colado: minúsculas, espaços e hífens valem; I e L contam como 1, e O como 0,
 * como manda o Crockford. A numeração do arquivo baixado (" 3. ") também vale: copiar a linha inteira
 * é o jeito natural no Bloco de Notas. Devolve os 16 símbolos, ou null se não for um código possível.
 */
export function normalizarCodigo(texto: string): string | null {
  const codigo = texto
    .replace(/^\s*\d{1,2}[.)]\s*/, '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  return new RegExp(`^[${ALFABETO}]{${TAMANHO}}$`).test(codigo) ? codigo : null;
}

let chave: Buffer | undefined;

/** Chave própria, derivada do segredo do Better Auth com um rótulo que nenhum outro uso compartilha. */
function chaveDosVerificadores(): Buffer {
  chave ??= Buffer.from(hkdfSync('sha256', ambiente().BETTER_AUTH_SECRET, '', 'minetworth:verificador-do-codigo-de-recuperacao-de-senha', 32));
  return chave;
}

/** HMAC do usuário com o código: o mesmo código em outra conta dá outro verificador, e quem lê o banco não tem o código. */
export function verificadorDoCodigo(usuarioId: string, codigoNormalizado: string): string {
  return createHmac('sha256', chaveDosVerificadores()).update(`${usuarioId}:${codigoNormalizado}`).digest('base64url');
}

const bancoDaAplicacao = () => banco() as unknown as Banco;

/** Apaga os códigos antigos e grava os novos na mesma transação; devolve os novos, para mostrar uma vez. */
export async function substituirCodigos(usuarioId: string, tx?: Transacao): Promise<string[]> {
  const codigos = gerarCodigos();
  const gravar = async (t: Transacao) => {
    await t.delete(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, usuarioId));
    await t
      .insert(codigoDeRecuperacao)
      .values(codigos.map((c) => ({ usuarioId, verificador: verificadorDoCodigo(usuarioId, normalizarCodigo(c)!) })));
  };
  if (tx) await gravar(tx);
  else await bancoDaAplicacao().transaction(gravar);
  return codigos;
}

/**
 * Se o código ainda vale, sem gastá-lo. Comparação em tempo constante contra cada verificador
 * não usado do usuário; o gasto de verdade é o UPDATE condicional de gastarCodigo.
 */
export async function codigoDisponivel(usuarioId: string, verificador: string): Promise<boolean> {
  const linhas = await bancoDaAplicacao()
    .select({ verificador: codigoDeRecuperacao.verificador })
    .from(codigoDeRecuperacao)
    .where(and(eq(codigoDeRecuperacao.usuarioId, usuarioId), isNull(codigoDeRecuperacao.usadoEm)));
  const esperado = Buffer.from(verificador);
  let achou = false;
  for (const linha of linhas) {
    const guardado = Buffer.from(linha.verificador);
    achou = (guardado.length === esperado.length && timingSafeEqual(guardado, esperado)) || achou;
  }
  return achou;
}

/** Gasta o código numa única instrução: de dois pedidos simultâneos com o mesmo código, só um recebe a linha. */
export async function gastarCodigo(tx: Transacao, usuarioId: string, verificador: string): Promise<boolean> {
  const gastos = await tx
    .update(codigoDeRecuperacao)
    .set({ usadoEm: new Date() })
    .where(and(eq(codigoDeRecuperacao.usuarioId, usuarioId), eq(codigoDeRecuperacao.verificador, verificador), isNull(codigoDeRecuperacao.usadoEm)))
    .returning({ id: codigoDeRecuperacao.id });
  return gastos.length === 1;
}

export async function contarCodigosRestantes(usuarioId: string, tx?: Transacao): Promise<number> {
  const [linha] = await (tx ?? bancoDaAplicacao())
    .select({ restantes: count() })
    .from(codigoDeRecuperacao)
    .where(and(eq(codigoDeRecuperacao.usuarioId, usuarioId), isNull(codigoDeRecuperacao.usadoEm)));
  return linha?.restantes ?? 0;
}
