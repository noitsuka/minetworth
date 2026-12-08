'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { definirEfetivado, obterLancamento } from '@/servidor/casos-de-uso/lancamentos';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { zData, zId } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../resultado';

/**
 * Marca como pago (ou recebido, com a data de hoje) ou volta para pendente. Se a regra recusar,
 * o motivo volta para a tela. Não navega: redirecionar levaria a página para o topo. Ao marcar,
 * o nome e a data de antes vão num cookie de um minuto, que o aviso com "Desfazer" lê quando a
 * página volta do servidor (aviso-da-acao.tsx). Desfazer manda `data` para o lançamento voltar ao
 * vencimento que tinha.
 */
export async function alternarEfetivado(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const efetivado = dados.get('efetivado') === 'sim';
  try {
    const id = zId.parse(dados.get('id'));
    const dataAnterior = efetivado || !dados.get('data') ? null : zData.parse(dados.get('data'));
    await limitarEscritas((await obterContexto()).usuarioId);
    const desfazer = await noEscopoDoUsuario(async (escopo) => {
      const antes = await obterLancamento(escopo, id);
      // A data volta só para o que estava pago: num lançamento pendente, `data` seria uma edição de data por fora do formulário.
      await definirEfetivado(escopo, id, efetivado, efetivado ? { data: escopo.hoje } : dataAnterior && antes.efetivado ? { data: dataAnterior } : {});
      return { id, nome: antes.descricao, data: antes.data, recebido: antes.valor > 0, transferencia: antes.tipo === 'transferencia' };
    });
    // Nome do cookie repetido em aviso-da-acao.tsx: um arquivo 'use server' só exporta funções.
    if (efetivado) {
      (await cookies()).set('aviso-desfazer', JSON.stringify(desfazer), {
        path: '/',
        maxAge: 60,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
      });
    }
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (erro) {
    return falha(erro);
  }
}
