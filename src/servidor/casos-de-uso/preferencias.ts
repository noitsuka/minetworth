import 'server-only';
import { eq } from 'drizzle-orm';
import type { Moeda } from '@/dominio/dinheiro';
import { preferencia } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio } from '../erros';

export async function concluirBoasVindas({ tx, usuarioId }: Escopo): Promise<void> {
  await tx.update(preferencia).set({ concluiuBoasVindas: true, atualizadaEm: new Date() }).where(eq(preferencia.usuarioId, usuarioId));
}

function fusoExiste(fuso: string): boolean {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

export async function atualizarPreferencias({ tx, usuarioId }: Escopo, dados: { moeda: Moeda; fuso: string }): Promise<void> {
  if (!fusoExiste(dados.fuso)) throw new ErroDeNegocio('Fuso horário desconhecido.');
  await tx
    .update(preferencia)
    .set({ moeda: dados.moeda, fuso: dados.fuso, sincronizadoEm: null, atualizadaEm: new Date() })
    .where(eq(preferencia.usuarioId, usuarioId));
}
