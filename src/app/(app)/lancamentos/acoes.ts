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
  registrarComRepeticao,
  registrarLancamento,
  registrarTransferencia,
} from '@/servidor/casos-de-uso/lancamentos';
import { ocorrenciasNoHorizonte } from '@/servidor/casos-de-uso/recorrencias';
import { ErroDeNegocio } from '@/servidor/erros';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zData, zEtiquetas, zId, zMarcado, zTexto, zTextoOpcional, zValor, zValorComSinalInformado } from '@/servidor/validacao';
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

const zTransferencia = z
  .object({
    tipo: z.literal('transferencia'),
    valor: zValor,
    descricao: zTexto(120),
    data: zData,
    origemId: z.uuid('Escolha a conta de origem.'),
    destinoId: z.uuid('Escolha a conta de destino.'),
    efetivado: zMarcado,
  })
  .refine((t) => t.origemId !== t.destinoId, { message: 'Escolha uma conta diferente da origem.', path: ['destinoId'] });

/** Volta para onde a pessoa estava, desde que seja um caminho interno do app. */
function destino(voltar: string | undefined, padrao: string, aviso: string): string {
  const base = voltar && /^\/(?!\/)[\w\-/?=&%.]*$/.test(voltar) ? voltar : padrao;
  return `${base}${base.includes('?') ? '&' : '?'}aviso=${aviso}`;
}

export async function registrar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let para: string;
  try {
    const { usuarioId } = await obterContexto();
    if (campos.tipo === 'transferencia') {
      const t = zTransferencia.parse(campos);
      await limitarEscritas(usuarioId, 1, 2);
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
      // Parcelas e conta fixa gravam várias linhas de uma vez, e o teto do dia conta cada uma (o +1 é o lançamento de mês passado).
      await limitarEscritas(usuarioId, 1, l.repetir ? ocorrenciasNoHorizonte(l.repetir) + 1 : l.parcelas);
      await noEscopoDoUsuario(async (escopo) => {
        if (l.repetir) {
          if (l.parcelas > 1) throw new ErroDeNegocio('Escolha entre parcelar e repetir.');
          await registrarComRepeticao(escopo, l, l.repetir);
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

const zEdicao = z
  .object({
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
    origemId: opcional(zId),
    destinoId: opcional(zId),
  })
  .refine((e) => !e.origemId || e.origemId !== e.destinoId, { message: 'Escolha uma conta diferente da origem.', path: ['destinoId'] });

export async function salvar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let para: string;
  try {
    await limitarEscritas((await obterContexto()).usuarioId);
    const e = zEdicao.parse(campos);
    // Ajuste aceita valor negativo; os demais tipos guardam o sinal pelo próprio tipo.
    // Dentro de um objeto, para o erro cair no campo valor e não num erro geral sem lugar na tela.
    const { valor } = z.object({ valor: e.ajuste ? zValorComSinalInformado : zValor }).parse({ valor: e.valor });
    if (valor === 0) throw new ErroDeNegocio('O valor não pode ser zero.');
    await noEscopoDoUsuario((escopo) => editarLancamento(escopo, e.id, { ...e, valor }));
    para = destino(campos.voltar, `/lancamentos?mes=${mesDaData(e.data)}`, 'lancamento-salvo');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(para as never);
}

export async function excluir(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  let para: string;
  try {
    const { id, alcance, voltar } = z
      .object({ id: zId, alcance: z.enum(['este', 'parcelamento']).default('este'), voltar: z.string().optional() })
      .parse(lerFormulario(dados));
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => excluirLancamento(escopo, id, alcance));
    para = destino(voltar, '/lancamentos', 'lancamento-excluido');
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect(para as never);
}

export async function duplicar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  let novo: string;
  try {
    const id = zId.parse(dados.get('id'));
    await limitarEscritas((await obterContexto()).usuarioId);
    novo = await noEscopoDoUsuario((escopo) => duplicarLancamento(escopo, id));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect(`/lancamentos/${novo}?aviso=lancamento-salvo` as never);
}

export async function estornar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let para: string;
  try {
    await limitarEscritas((await obterContexto()).usuarioId);
    const e = z.object({ id: zId, valor: zValor, data: zData, fatura: opcional(zFatura) }).parse(campos);
    await noEscopoDoUsuario((escopo) => estornarLancamento(escopo, e.id, { valor: e.valor, data: e.data, fatura: e.fatura }));
    // Fica na página do lançamento, que mostra o novo valor que ainda dá para estornar.
    const pagina = `/lancamentos/${e.id}${campos.voltar ? `?voltar=${encodeURIComponent(campos.voltar)}` : ''}`;
    para = destino(pagina, `/lancamentos/${e.id}`, 'estorno-registrado');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(para as never);
}
