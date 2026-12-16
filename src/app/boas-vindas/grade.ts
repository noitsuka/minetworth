import 'server-only';
import { z } from 'zod';
import { categoriaPeloNome } from '@/servidor/casos-de-uso/categorias';
import { criarRecorrencia, listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { ErroDeNegocio } from '@/servidor/erros';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { zDia, zId, zValor } from '@/servidor/validacao';
import { inicioDaContaFixa, serieRepetida } from './regras';
import type { ContaSugerida } from './sugestoes';

/**
 * Grade de contas fixas das boas-vindas e de "Adicionar várias": cada linha com valor vira uma
 * conta fixa mensal na conta escolhida, com a categoria da sugestão. Linha sem valor é conta que a
 * pessoa não tem, e o dia dela não importa. Linha igual a uma conta fixa que já existe não é criada de novo.
 * "Já paga" (só nas boas-vindas) diz que a deste mês já saiu do saldo, mesmo antes do vencimento.
 */
export async function salvarGrade(campos: Record<string, string>, itens: readonly ContaSugerida[]): Promise<{ preenchidas: number; criadas: number }> {
  const escolhidas = itens.filter((c) => campos[`${c.chave}-valor`]?.trim());
  // As chaves do esquema são os nomes dos campos, para cada erro aparecer na linha certa.
  const entrada = z
    .object({
      contaId: zId,
      ...Object.fromEntries(escolhidas.flatMap((c) => [[`${c.chave}-valor`, zValor], [`${c.chave}-dia`, zDia]])),
    })
    .parse(campos);
  let criadas = 0;
  await noEscopoDoUsuario(async (escopo) => {
    const existentes = await listarRecorrencias(escopo);
    for (const item of escolhidas) {
      // Chaves montadas em tempo de execução: o TypeScript não sabe o tipo de cada uma.
      const dia = entrada[`${item.chave}-dia`] as number;
      const serie = {
        tipo: item.tipo,
        descricao: item.descricao,
        valor: entrada[`${item.chave}-valor`] as number,
        contaId: entrada.contaId as string,
        inicio: inicioDaContaFixa(escopo.hoje, dia, campos[`${item.chave}-paga`] === 'on'),
        diaPreferido: dia,
      };
      if (serieRepetida(existentes, serie)) continue;
      const categoriaId = await categoriaPeloNome(escopo, item.categoria, item.tipo);
      // Nas boas-vindas a categoria sempre existe; no app ela pode ter sido renomeada ou excluída.
      if (!categoriaId) {
        throw new ErroDeNegocio(`Não encontramos a categoria ${item.categoria}. Cadastre ${item.descricao} em Nova conta fixa, escolhendo a categoria.`);
      }
      await criarRecorrencia(escopo, {
        ...serie,
        categoriaId,
        formaDePagamento: item.tipo === 'receita' ? 'transferencia' : 'boleto',
        frequencia: 'mensal',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      });
      criadas++;
    }
  });
  return { preenchidas: escolhidas.length, criadas };
}
