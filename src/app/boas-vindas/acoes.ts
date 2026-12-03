'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { adicionarMeses, montarData, separarData, diasNoMes } from '@/dominio/datas';
import { categoriaPeloNome } from '@/servidor/casos-de-uso/categorias';
import { criarCartao, criarConta } from '@/servidor/casos-de-uso/contas';
import { concluirBoasVindas } from '@/servidor/casos-de-uso/preferencias';
import { criarRecorrencia } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { lerFormulario, zId, zMarcado, zTexto, zValor, zValorComSinal } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../(app)/resultado';
import { CONTAS_SUGERIDAS } from './sugestoes';

const zDia = z.coerce.number('Informe o dia.').int().min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.');

/** Próxima data com o dia pedido a partir do mês de hoje (dia 31 vira o último dia em meses curtos). */
function dataNoMes(hoje: string, dia: number, proximoMes = false): string {
  const base = proximoMes ? adicionarMeses(hoje, 1) : hoje;
  const { ano, mes } = separarData(base);
  return montarData(ano, mes, Math.min(dia, diasNoMes(ano, mes)));
}

export async function salvarContaPrincipal(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const entrada = z
      .object({
        nome: zTexto(40),
        tipo: z.enum(['corrente', 'poupanca', 'carteira_digital', 'pagamento', 'dinheiro'], 'Escolha o tipo.'),
        saldo: zValorComSinal,
      })
      .parse(campos);
    await noEscopoDoUsuario((escopo) => criarConta(escopo, { nome: entrada.nome, tipo: entrada.tipo, cor: 'azul', saldoInicial: entrada.saldo }));
  } catch (erro) {
    return falha(erro, campos);
  }
  redirect('/boas-vindas?passo=2');
}

export async function salvarRenda(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const entrada = z
      .object({ descricao: zTexto(120), valor: zValor, dia: zDia, contaId: zId, jaRecebi: zMarcado })
      .parse(campos);
    await noEscopoDoUsuario(async (escopo) => {
      const categoriaId = await categoriaPeloNome(escopo, 'Salário', 'receita');
      if (!categoriaId) throw new Error('Categoria Salário ausente.');
      const desteMes = dataNoMes(escopo.hoje, entrada.dia);
      // Se o dia deste mês já passou e o dinheiro não entrou, a série começa neste mês, pendente.
      const inicio = desteMes >= escopo.hoje || !entrada.jaRecebi ? desteMes : dataNoMes(escopo.hoje, entrada.dia, true);
      await criarRecorrencia(escopo, {
        tipo: 'receita',
        descricao: entrada.descricao,
        valor: entrada.valor,
        contaId: entrada.contaId,
        categoriaId,
        formaDePagamento: 'transferencia',
        frequencia: 'mensal',
        inicio,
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
  const escolhidas = CONTAS_SUGERIDAS.filter((c) => campos[`${c.chave}-valor`]?.trim());
  try {
    const contaId = zId.parse(campos.contaId);
    const itens = escolhidas.map((c) => ({
      ...c,
      valor: zValor.parse(campos[`${c.chave}-valor`]),
      dia: zDia.parse(campos[`${c.chave}-dia`]),
    }));
    await noEscopoDoUsuario(async (escopo) => {
      for (const item of itens) {
        const categoriaId = await categoriaPeloNome(escopo, item.categoria, 'despesa');
        if (!categoriaId) throw new Error(`Categoria ${item.categoria} ausente.`);
        await criarRecorrencia(escopo, {
          tipo: 'despesa',
          descricao: item.descricao,
          valor: item.valor,
          contaId,
          categoriaId,
          formaDePagamento: 'boleto',
          frequencia: 'mensal',
          inicio: dataNoMes(escopo.hoje, item.dia),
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
    const entrada = z
      .object({
        nome: zTexto(40),
        limite: zValor,
        diaFechamento: zDia,
        diaVencimento: zDia,
        faturaAtual: z.string().optional(),
      })
      .parse(campos);
    const faturaAtual = entrada.faturaAtual?.trim() ? zValor.parse(entrada.faturaAtual) : 0;
    await noEscopoDoUsuario((escopo) =>
      criarCartao(escopo, {
        nome: entrada.nome,
        cor: 'violeta',
        limite: entrada.limite,
        diaFechamento: entrada.diaFechamento,
        diaVencimento: entrada.diaVencimento,
        saldoDaFaturaAtual: faturaAtual,
      }),
    );
  } catch (erro) {
    return falha(erro, campos);
  }
  redirect('/boas-vindas?passo=5');
}

export async function concluir(): Promise<void> {
  await noEscopoDoUsuario(concluirBoasVindas);
  redirect('/painel');
}
