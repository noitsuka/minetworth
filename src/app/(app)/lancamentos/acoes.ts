'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { FORMAS_DE_PAGAMENTO } from '@/dominio/contas';
import { mesDaData } from '@/dominio/datas';
import { LISTA_DE_FREQUENCIAS } from '@/dominio/recorrencia';
import { faturaParaPagar, pagarFatura } from '@/servidor/casos-de-uso/cartoes';
import { obterConta } from '@/servidor/casos-de-uso/contas';
import {
  duplicarLancamento,
  editarLancamento,
  estornarLancamento,
  excluirLancamento,
  registrarLancamento,
  registrarTransferencia,
} from '@/servidor/casos-de-uso/lancamentos';
import { criarRecorrencia } from '@/servidor/casos-de-uso/recorrencias';
import { ErroDeNegocio } from '@/servidor/erros';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zData, zEtiquetas, zId, zMarcado, zTexto, zTextoOpcional, zValor, zValorComSinal } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../resultado';

const opcional = <T extends z.ZodType>(esquema: T) =>
  z.union([z.literal('').transform(() => null), esquema.nullable()]).optional().transform((v) => v ?? null);

const zFatura = z.string().regex(/^\d{4}-\d{2}-01$/, 'Fatura inválida.');

const zReceitaOuDespesa = z.object({
  tipo: z.enum(['despesa', 'receita']),
  valor: zValor,
  descricao: zTexto(120),
  data: zData,
  contaId: zId,
  categoriaId: z.uuid('Escolha uma categoria.'),
  efetivado: zMarcado,
  formaDePagamento: opcional(z.enum(FORMAS_DE_PAGAMENTO)),
  parcelas: z.coerce.number().int('Número de parcelas inválido.').min(1, 'Mínimo de 1 parcela.').max(480, 'Máximo de 480 parcelas.').default(1),
  fatura: opcional(zFatura),
  repetir: opcional(z.enum(LISTA_DE_FREQUENCIAS)),
  observacoes: zTextoOpcional(500),
  etiquetas: zEtiquetas,
});

const zTransferencia = z.object({
  tipo: z.literal('transferencia'),
  valor: zValor,
  descricao: zTexto(120),
  data: zData,
  origemId: z.uuid('Escolha a conta de origem.'),
  destinoId: z.uuid('Escolha a conta de destino.'),
  efetivado: zMarcado,
});

/** Volta para onde a pessoa estava, desde que seja um caminho interno do app. */
function destino(voltar: string | undefined, padrao: string, aviso: string): string {
  const base = voltar && /^\/(?!\/)[\w\-/?=&%.]*$/.test(voltar) ? voltar : padrao;
  return `${base}${base.includes('?') ? '&' : '?'}aviso=${aviso}`;
}

export async function registrar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let para: string;
  try {
    await limitarEscritas((await obterContexto()).usuarioId);
    if (campos.tipo === 'transferencia') {
      const t = zTransferencia.parse(campos);
      await noEscopoDoUsuario(async (escopo) => {
        const alvo = await obterConta(escopo, t.destinoId);
        if (alvo.cartao) {
          // Transferir para o cartão é pagar a fatura em aberto mais antiga.
          const fatura = await faturaParaPagar(escopo, alvo.id);
          if (!fatura) throw new ErroDeNegocio('Esse cartão não tem fatura para pagar.');
          await pagarFatura(escopo, { cartaoId: alvo.id, fatura: fatura.fatura, contaId: t.origemId, valor: t.valor, data: t.data });
        } else {
          await registrarTransferencia(escopo, { ...t, fatura: null });
        }
      });
      para = destino(campos.voltar, `/lancamentos?mes=${mesDaData(t.data)}`, 'transferencia-registrada');
    } else {
      const l = zReceitaOuDespesa.parse(campos);
      await noEscopoDoUsuario(async (escopo) => {
        if (l.repetir) {
          if (l.parcelas > 1) throw new ErroDeNegocio('Escolha entre parcelar e repetir.');
          await criarRecorrencia(escopo, {
            tipo: l.tipo,
            descricao: l.descricao,
            valor: l.valor,
            contaId: l.contaId,
            categoriaId: l.categoriaId,
            formaDePagamento: l.formaDePagamento,
            frequencia: l.repetir,
            inicio: l.data,
            fim: null,
            observacoes: l.observacoes,
            primeiraJaEfetivada: l.efetivado && l.data <= escopo.hoje,
          });
        } else {
          await registrarLancamento(escopo, { ...l, etiquetas: l.etiquetas });
        }
      });
      const aviso = l.repetir ? 'serie-criada' : l.tipo === 'despesa' ? 'despesa-registrada' : 'receita-registrada';
      para = destino(campos.voltar, `/lancamentos?mes=${mesDaData(l.data)}`, aviso);
    }
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(para as never);
}

const zEdicao = z.object({
  id: zId,
  valor: z.string(),
  descricao: zTexto(120),
  data: zData,
  contaId: zId,
  categoriaId: opcional(zId),
  efetivado: zMarcado,
  formaDePagamento: opcional(z.enum(FORMAS_DE_PAGAMENTO)),
  fatura: opcional(zFatura),
  observacoes: zTextoOpcional(500),
  etiquetas: zEtiquetas,
  aplicarAsProximas: zMarcado,
  ajuste: zMarcado,
});

export async function salvar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let para: string;
  try {
    const e = zEdicao.parse(campos);
    // Ajuste aceita valor negativo; os demais tipos guardam o sinal pelo próprio tipo.
    const valor = e.ajuste ? zValorComSinal.parse(e.valor) : zValor.parse(e.valor);
    if (valor === 0) throw new ErroDeNegocio('O valor não pode ser zero.');
    await noEscopoDoUsuario((escopo) => editarLancamento(escopo, e.id, { ...e, valor }));
    para = destino(campos.voltar, `/lancamentos?mes=${mesDaData(e.data)}`, 'lancamento-salvo');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(para as never);
}

export async function excluir(dados: FormData): Promise<void> {
  const { id, alcance, voltar } = z
    .object({ id: zId, alcance: z.enum(['este', 'parcelamento']).default('este'), voltar: z.string().optional() })
    .parse(lerFormulario(dados));
  await noEscopoDoUsuario((escopo) => excluirLancamento(escopo, id, alcance));
  revalidatePath('/', 'layout');
  redirect(destino(voltar, '/lancamentos', 'lancamento-excluido') as never);
}

export async function duplicar(dados: FormData): Promise<void> {
  const id = zId.parse(dados.get('id'));
  const novo = await noEscopoDoUsuario((escopo) => duplicarLancamento(escopo, id));
  revalidatePath('/', 'layout');
  redirect(`/lancamentos/${novo}?aviso=lancamento-salvo` as never);
}

export async function estornar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const e = z.object({ id: zId, valor: zValor, data: zData, fatura: opcional(zFatura) }).parse(campos);
    await noEscopoDoUsuario((escopo) => estornarLancamento(escopo, e.id, { valor: e.valor, data: e.data, fatura: e.fatura }));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  return { ok: true, mensagem: 'Estorno registrado.' };
}
