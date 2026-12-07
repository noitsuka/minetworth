'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { categoriaPeloNome } from '@/servidor/casos-de-uso/categorias';
import { criarCartao, criarConta } from '@/servidor/casos-de-uso/contas';
import { concluirBoasVindas } from '@/servidor/casos-de-uso/preferencias';
import { criarRecorrencia, editarRecorrencia, listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zId, zMarcado, zTexto, zTextoOpcional, zValor, zValorComSinal } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../(app)/resultado';
import { inicioDaContaFixa, inicioDaRenda, mudaOInicio, nomeDaContaPrincipal, serieRepetida } from './regras';
import { CONTAS_SUGERIDAS } from './sugestoes';

const zDia = z.coerce.number('Informe o dia.').int('Use um dia de 1 a 31.').min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.');

const limitar = async () => limitarEscritas((await obterContexto()).usuarioId);

export async function salvarContaPrincipal(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    await limitar();
    const entrada = z
      .object({
        nome: zTextoOpcional(40),
        tipo: z.enum(['corrente', 'poupanca', 'carteira_digital', 'pagamento', 'dinheiro'], 'Escolha o tipo.'),
        saldo: zValorComSinal,
      })
      .parse(campos);
    const nome = nomeDaContaPrincipal(entrada.nome, entrada.tipo);
    await noEscopoDoUsuario((escopo) => criarConta(escopo, { nome, tipo: entrada.tipo, cor: 'azul', saldoInicial: entrada.saldo }));
  } catch (erro) {
    return falha(erro, campos);
  }
  redirect('/boas-vindas?passo=2');
}

export async function salvarRenda(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    await limitar();
    const entrada = z
      .object({ descricao: zTexto(120), valor: zValor, dia: zDia, contaId: zId, jaRecebi: zMarcado })
      .parse(campos);
    await noEscopoDoUsuario(async (escopo) => {
      const categoriaId = await categoriaPeloNome(escopo, 'Salário', 'receita');
      if (!categoriaId) throw new Error('Categoria Salário ausente.');
      const serie = {
        tipo: 'receita' as const,
        descricao: entrada.descricao,
        valor: entrada.valor,
        contaId: entrada.contaId,
        inicio: inicioDaRenda(escopo.hoje, entrada.dia, entrada.jaRecebi),
        diaPreferido: entrada.dia,
      };
      const repetida = serieRepetida(await listarRecorrencias(escopo), serie);
      if (repetida) {
        if (mudaOInicio(repetida, serie.inicio)) {
          await editarRecorrencia(escopo, repetida.id, {
            ...serie,
            categoriaId: repetida.categoria.id,
            formaDePagamento: repetida.formaDePagamento,
            frequencia: repetida.frequencia,
            fim: repetida.fim,
            observacoes: repetida.observacoes,
          });
        }
        return;
      }
      await criarRecorrencia(escopo, {
        ...serie,
        categoriaId,
        formaDePagamento: 'transferencia',
        frequencia: 'mensal',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      });
    });
  } catch (erro) {
    return falha(erro, campos);
  }
  redirect('/boas-vindas?passo=3');
}

export async function salvarContasFixas(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  // Linha sem valor é conta que a pessoa não tem: o dia dela não importa.
  const escolhidas = CONTAS_SUGERIDAS.filter((c) => campos[`${c.chave}-valor`]?.trim());
  try {
    await limitar();
    // As chaves do esquema são os nomes dos campos, para cada erro aparecer na linha certa.
    const entrada = z
      .object({
        contaId: zId,
        ...Object.fromEntries(escolhidas.flatMap((c) => [[`${c.chave}-valor`, zValor], [`${c.chave}-dia`, zDia]])),
      })
      .parse(campos);
    await noEscopoDoUsuario(async (escopo) => {
      const existentes = await listarRecorrencias(escopo);
      for (const item of escolhidas) {
        // Chaves montadas em tempo de execução: o TypeScript não sabe o tipo de cada uma.
        const serie = {
          tipo: 'despesa' as const,
          descricao: item.descricao,
          valor: entrada[`${item.chave}-valor`] as number,
          contaId: entrada.contaId as string,
          inicio: inicioDaContaFixa(escopo.hoje, entrada[`${item.chave}-dia`] as number),
          diaPreferido: entrada[`${item.chave}-dia`] as number,
        };
        if (serieRepetida(existentes, serie)) continue;
        const categoriaId = await categoriaPeloNome(escopo, item.categoria, 'despesa');
        if (!categoriaId) throw new Error(`Categoria ${item.categoria} ausente.`);
        await criarRecorrencia(escopo, {
          ...serie,
          categoriaId,
          formaDePagamento: 'boleto',
          frequencia: 'mensal',
          fim: null,
          observacoes: null,
          primeiraJaEfetivada: false,
        });
      }
    });
  } catch (erro) {
    return falha(erro, campos);
  }
  redirect('/boas-vindas?passo=4');
}

export async function salvarCartao(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    await limitar();
    const entrada = z
      .object({
        nome: zTexto(40),
        limite: zValor,
        diaFechamento: zDia,
        diaVencimento: zDia,
        // Campo opcional: vazio ou zero quer dizer fatura sem compras.
        faturaAtual: zValorComSinal.refine((v) => v >= 0, 'O valor da fatura não pode ser negativo.'),
      })
      .parse(campos);
    await noEscopoDoUsuario((escopo) =>
      criarCartao(escopo, {
        nome: entrada.nome,
        cor: 'violeta',
        limite: entrada.limite,
        diaFechamento: entrada.diaFechamento,
        diaVencimento: entrada.diaVencimento,
        saldoDaFaturaAtual: entrada.faturaAtual,
      }),
    );
  } catch (erro) {
    return falha(erro, campos);
  }
  redirect('/boas-vindas?passo=5');
}

export async function concluir(): Promise<void> {
  await limitar();
  await noEscopoDoUsuario(concluirBoasVindas);
  redirect('/painel');
}
