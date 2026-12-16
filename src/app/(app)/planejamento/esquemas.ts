import { z } from 'zod';
import type { NovaDivida } from '@/servidor/casos-de-uso/dividas';
import { MAXIMO_DE_PARCELAS } from '@/servidor/casos-de-uso/lancamentos';
import { zCor, zData, zId, zMarcado, zMes, zTexto, zTextoOpcional, zValor } from '@/servidor/validacao';

/*
 * Entradas dos formulários do planejamento. Ficam fora de acoes.ts para serem testadas
 * sem sessão; as ações só ligam esquema, caso de uso e redirecionamento.
 */

/** Campo opcional de formulário: texto em branco vale como não preenchido. */
const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), esquema.optional());

const zAteHoje = (hoje: string) => zData.refine((d) => d <= hoje, 'Use a data de hoje ou de um dia que já passou.');

const zConta = z.uuid('Escolha a conta.');

const zInteiro = (minimo: number, maximo: number, mensagem: string) =>
  z.coerce.number(mensagem).int(mensagem).min(minimo, mensagem).max(maximo, mensagem);

export const esquemaDoOrcamento = z.object({
  categoriaId: z.uuid('Escolha a categoria.'),
  mes: zMes,
  valor: zValor,
  somenteEsteMes: zMarcado,
});

export const esquemaDaRemocaoDoOrcamento = esquemaDoOrcamento.pick({ categoriaId: true, mes: true });

export const esquemaDaMeta = (hoje: string) =>
  z.object({
    id: opcional(zId),
    nome: zTexto(60),
    valorAlvo: zValor,
    dataAlvo: opcional(zData.refine((d) => d >= hoje, 'Escolha uma data de hoje em diante ou deixe em branco.')),
    cor: zCor,
    contaId: opcional(zId),
    /** Só ao criar: o que já estava separado para a meta. */
    jaGuardado: opcional(zValor),
  });

export const esquemaDoMovimento = (hoje: string) =>
  z.object({
    metaId: zId,
    tipo: z.enum(['aporte', 'retirada'], 'Escolha entre guardar e retirar.'),
    valor: zValor,
    data: zAteHoje(hoje),
    observacao: zTextoOpcional(120),
  });

export const esquemaDaSituacao = z.object({ metaId: zId, situacao: z.enum(['ativa', 'concluida', 'arquivada']) });

const dadosDaDivida = { credor: zTexto(60), descricao: zTextoOpcional(60), encargos: zTextoOpcional(80) };

/**
 * "Em parcelas": as pagas antes do cadastro entram no total pago, sem virar lançamento,
 * e só as que faltam viram contas a pagar. Sem valor original, vale o total das parcelas.
 */
export const esquemaDaDivida = z
  .discriminatedUnion(
    'forma',
    [
      z
        .object({
          ...dadosDaDivida,
          forma: z.literal('parcelas'),
          totalDeParcelas: zInteiro(1, MAXIMO_DE_PARCELAS, `Use de 1 a ${MAXIMO_DE_PARCELAS} parcelas.`),
          parcelasPagas: opcional(zInteiro(0, MAXIMO_DE_PARCELAS, 'Use um número inteiro, como 0 ou 4.')),
          valorDaParcela: zValor,
          proximoVencimento: zData,
          contaId: zConta,
          valorOriginal: opcional(zValor),
        })
        .refine((d) => (d.parcelasPagas ?? 0) < d.totalDeParcelas, {
          path: ['parcelasPagas'],
          message: 'Deixe pelo menos uma parcela a pagar. Com todas pagas, a dívida já está quitada.',
        }),
      z
        .object({ ...dadosDaDivida, forma: z.literal('sem-parcelas'), valorOriginal: zValor, pagoAntes: opcional(zValor) })
        .refine((d) => (d.pagoAntes ?? 0) < d.valorOriginal, {
          path: ['pagoAntes'],
          message: 'O valor já pago precisa ser menor que o da dívida. Se já pagou tudo, ela está quitada.',
        }),
    ],
    'Escolha se a dívida tem parcelas.',
  )
  .transform((d): NovaDivida => {
    const comuns = { credor: d.credor, descricao: d.descricao, encargos: d.encargos };
    if (d.forma === 'sem-parcelas') {
      return { ...comuns, valorOriginal: d.valorOriginal, pagoAntesDoCadastro: d.pagoAntes ?? 0 };
    }
    const pagas = d.parcelasPagas ?? 0;
    return {
      ...comuns,
      valorOriginal: d.valorOriginal ?? d.totalDeParcelas * d.valorDaParcela,
      pagoAntesDoCadastro: pagas * d.valorDaParcela,
      cronograma: {
        quantidade: d.totalDeParcelas - pagas,
        valorDaParcela: d.valorDaParcela,
        primeiroVencimento: d.proximoVencimento,
        contaId: d.contaId,
      },
    };
  });

export const esquemaDoSaldo = (hoje: string) => z.object({ dividaId: zId, valor: zValor, data: zAteHoje(hoje) });

export const esquemaDoPagamento = (hoje: string) =>
  z.object({ dividaId: zId, valor: zValor, data: zAteHoje(hoje), contaId: zConta });

export const esquemaDaQuitacao = (hoje: string) =>
  z.object({ dividaId: zId, data: zAteHoje(hoje), valorFinal: opcional(zValor), contaId: opcional(zConta) });
