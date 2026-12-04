import { Copy, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { CabecalhoDaPagina, Secao } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { ConfirmarAcao } from '@/componentes/dialogo';
import { textoDoValor } from '@/componentes/valor';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { obterLancamento, totalEstornado } from '@/servidor/casos-de-uso/lancamentos';
import { ErroDeNegocio } from '@/servidor/erros';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { duplicar, excluir } from '../acoes';
import { FormularioDeLancamento } from '../formulario-de-lancamento';
import estilos from '../lancamentos.module.css';
import { FormularioDeEstorno } from './formulario-de-estorno';

export const metadata: Metadata = { title: 'Editar lançamento' };

export default async function PaginaDoLancamento({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ voltar?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const voltar = z.string().regex(/^\/(?!\/)[\w\-/?=&%.]*$/).optional().catch(undefined).parse((await searchParams).voltar);

  const dados = await noEscopoDoUsuario(async (escopo) => {
    try {
      return {
        lancamento: await obterLancamento(escopo, id),
        estornado: await totalEstornado(escopo, id),
        contas: await listarContas(escopo, { incluirArquivadas: true }),
        categorias: await listarCategorias(escopo, { incluirArquivadas: true }),
        hoje: escopo.hoje,
      };
    } catch (erro) {
      if (erro instanceof ErroDeNegocio) return null;
      throw erro;
    }
  });
  if (!dados) notFound();
  const { lancamento: l, estornado, contas, categorias, hoje } = dados;
  const conta = contas.find((c) => c.id === l.contaId);
  const titulo = l.tipo === 'transferencia' ? 'Editar transferência' : l.tipo === 'ajuste' ? 'Editar ajuste de saldo' : l.tipo === 'receita' ? 'Editar receita' : 'Editar despesa';
  const aEstornar = -l.valor - estornado;
  // Despesa ainda não paga em conta não recebe estorno: o certo é corrigir o valor ou excluir.
  const podeEstornar = l.tipo === 'despesa' && l.valor < 0 && aEstornar > 0 && (l.efetivado || Boolean(conta?.cartao));

  return (
    <>
      <CabecalhoDaPagina titulo={titulo} descricao={conta ? `${conta.nome}${l.totalDeParcelas ? `, parcela ${l.parcela} de ${l.totalDeParcelas}` : ''}` : undefined} />
      <Secao className={estilos.cartaoDoFormulario}>
        <FormularioDeLancamento
          contas={contas.filter((c) => !c.arquivada || c.id === l.contaId).map((c) => ({ id: c.id, nome: c.nome, ciclo: c.cartao }))}
          categorias={categorias.filter((c) => !c.arquivada || c.id === l.categoriaId).map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo }))}
          hoje={hoje}
          voltar={voltar}
          edicao={{
            id: l.id,
            tipo: l.tipo,
            valor: l.valor,
            descricao: l.descricao,
            data: l.data,
            contaId: l.contaId,
            categoriaId: l.categoriaId,
            efetivado: l.efetivado,
            formaDePagamento: l.formaDePagamento,
            fatura: l.fatura,
            observacoes: l.observacoes,
            etiquetas: l.etiquetas,
            parcela: l.parcela,
            totalDeParcelas: l.totalDeParcelas,
            ehEstorno: Boolean(l.estornoDeId),
          }}
        />

        <div className={estilos.acoesDoLancamento}>
          {(l.tipo === 'receita' || l.tipo === 'despesa') && (
            <form action={duplicar}>
              <input type="hidden" name="id" value={l.id} />
              <Botao type="submit" variante="secundario" pequeno>
                <Copy aria-hidden />
                Duplicar para hoje
              </Botao>
            </form>
          )}
          {/* A chave remonta o diálogo, fechado e vazio, depois de cada estorno registrado. */}
          {podeEstornar && <FormularioDeEstorno key={aEstornar} id={l.id} hoje={hoje} maximo={aEstornar} noCartao={Boolean(conta?.cartao)} voltar={voltar} />}
          <ConfirmarAcao
            acao={excluir}
            campos={{ id: l.id, alcance: 'este', ...(voltar && { voltar }) }}
            rotulo={
              <>
                <Trash2 aria-hidden />
                {l.totalDeParcelas ? 'Excluir esta parcela' : 'Excluir'}
              </>
            }
            titulo={l.tipo === 'transferencia' ? 'Excluir transferência?' : 'Excluir lançamento?'}
            descricao={
              l.tipo === 'transferencia'
                ? 'Saem as duas pontas da transferência, e o saldo das duas contas volta ao que era.'
                : `“${l.descricao}”, de ${textoDoValor(l.valor)}, sai do histórico e dos saldos. Não dá para desfazer.`
            }
            confirmar="Excluir"
          />
          {l.parcelamentoId && (
            <ConfirmarAcao
              acao={excluir}
              campos={{ id: l.id, alcance: 'parcelamento', ...(voltar && { voltar }) }}
              rotulo="Excluir todas as parcelas"
              titulo="Excluir a compra inteira?"
              descricao={`As ${l.totalDeParcelas} parcelas saem do histórico e das faturas. Para uma compra cancelada na loja, prefira "Estornar" ou cancele só as parcelas futuras no cartão.`}
              confirmar="Excluir todas"
            />
          )}
        </div>
      </Secao>
    </>
  );
}
