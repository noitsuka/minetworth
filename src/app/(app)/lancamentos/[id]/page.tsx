import { Copy, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { z } from 'zod';
import { CabecalhoDaPagina, LinkDeVolta, Secao } from '@/componentes/basicos';
import { textoDoValor, Valor } from '@/componentes/valor';
import { formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { obterLancamento, pernasDaTransferencia, totalEstornado } from '@/servidor/casos-de-uso/lancamentos';
import { ErroDeNegocio } from '@/servidor/erros';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import doCartao from '../../cartoes/cartoes.module.css';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import { AcaoComErro } from '../acao-com-erro';
import { duplicar, excluir } from '../acoes';
import { FormularioDeLancamento } from '../formulario-de-lancamento';
import estilos from '../lancamentos.module.css';
import { FormularioDeEstorno } from './formulario-de-estorno';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ voltar?: string }> };

// A página e o título da aba leem o mesmo lançamento, numa consulta só por requisição.
const carregar = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  return noEscopoDoUsuario(async (escopo) => {
    try {
      const lancamento = await obterLancamento(escopo, id);
      return {
        lancamento,
        pernas: lancamento.transferenciaId ? await pernasDaTransferencia(escopo, lancamento.transferenciaId) : null,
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
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dados = await carregar((await params).id);
  return { title: dados ? dados.lancamento.descricao : 'Não encontrado' };
}

export default async function PaginaDoLancamento({ params, searchParams }: Props) {
  const dados = await carregar((await params).id);
  if (!dados) notFound();
  const voltar = z.string().regex(/^\/(?!\/)[\w\-/?=&%.]*$/).optional().catch(undefined).parse((await searchParams).voltar);
  const { lancamento: l, pernas, estornado, contas, categorias, hoje } = dados;
  const { ocultarValores } = await obterContexto();
  const conta = contas.find((c) => c.id === l.contaId);
  const nome = (id: string) => contas.find((c) => c.id === id)?.nome;
  const faturaPaga = pernas?.entrada.fatura;
  // Transferência que sai do cartão é devolução de crédito: o formulário só oferece contas como origem e moveria a perna do cartão.
  const devolucao = pernas && contas.some((c) => c.id === pernas.saida.contaId && c.cartao) ? pernas : null;
  const titulo =
    l.tipo === 'transferencia'
      ? devolucao
        ? 'Devolução de crédito'
        : faturaPaga
          ? 'Editar pagamento de fatura'
          : 'Editar transferência'
      : l.tipo === 'ajuste'
        ? l.parcelamentoId
          ? 'Editar compra parcelada antiga'
          : l.fatura
            ? 'Editar ajuste da fatura'
            : 'Editar ajuste de saldo'
        : l.tipo === 'receita'
          ? 'Editar receita'
          : 'Editar despesa';
  const descricao = pernas
    ? `De ${nome(pernas.saida.contaId)} para ${nome(pernas.entrada.contaId)}${faturaPaga ? `, fatura de ${formatarMes(mesDaData(faturaPaga), 'nomeDoMes')}` : devolucao ? ', devolução de crédito' : ''}`
    : conta && `${conta.nome}${l.totalDeParcelas ? `, parcela ${l.parcela} de ${l.totalDeParcelas}` : ''}`;
  const aEstornar = -l.valor - estornado;
  // Despesa ainda não paga, ou compra com data futura fora de um parcelamento, não recebe estorno: o certo é corrigir o valor ou excluir.
  const podeEstornar = l.tipo === 'despesa' && l.valor < 0 && aEstornar > 0 && l.efetivado && (l.parcelamentoId !== null || l.data <= hoje);
  const dasPernas = [l.contaId, pernas?.saida.contaId, pernas?.entrada.contaId];

  // O LinkDeVolta diz o nome da tela de cima: a lista, ou a conta ou o cartão de onde a pessoa veio.
  const contaDaVolta = voltar?.match(/^\/(?:contas|cartoes)\/([0-9a-f-]{36})/)?.[1];
  const rotuloDaVolta =
    !voltar || voltar.startsWith('/lancamentos')
      ? 'Lançamentos'
      : voltar.startsWith('/calendario')
        ? 'Calendário'
        : ((contaDaVolta && nome(contaDaVolta)) ?? 'Voltar');

  return (
    <>
      <LinkDeVolta href={voltar ?? '/lancamentos'}>{rotuloDaVolta}</LinkDeVolta>
      <CabecalhoDaPagina titulo={titulo} descricao={descricao} />
      <Secao className={estilos.cartaoDoFormulario}>
        {devolucao ? (
          <>
            <dl className={doCartao.resumo}>
              <div>
                <dt>Data</dt>
                <dd>{formatarDataCurta(l.data, hoje)}</dd>
              </div>
              <div>
                <dt>Valor</dt>
                <dd>
                  <Valor centavos={devolucao.entrada.valor} oculto={ocultarValores} />
                </dd>
              </div>
            </dl>
            <p className={doCartao.nota}>Para corrigir, exclua e registre de novo em &quot;Devolver crédito&quot;, na página do cartão.</p>
          </>
        ) : (
          <FormularioDeLancamento
            contas={contas.filter((c) => !c.arquivada || dasPernas.includes(c.id)).map((c) => ({ id: c.id, nome: c.nome, ciclo: c.cartao }))}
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
              transferencia: pernas && { origemId: pernas.saida.contaId, destinoId: pernas.entrada.contaId, fatura: pernas.entrada.fatura },
            }}
          />
        )}

        <div className={estilos.acoesDoLancamento}>
          {(l.tipo === 'receita' || l.tipo === 'despesa') && !l.estornoDeId && (
            <AcaoComErro acao={duplicar} campos={{ id: l.id }} botao={{ variante: 'secundario', pequeno: true }}>
              <Copy aria-hidden />
              Duplicar para hoje
            </AcaoComErro>
          )}
          {/* A chave remonta o diálogo, fechado e vazio, depois de cada estorno registrado. */}
          {podeEstornar && <FormularioDeEstorno key={aEstornar} id={l.id} hoje={hoje} maximo={aEstornar} noCartao={Boolean(conta?.cartao)} voltar={voltar} />}
          <ConfirmacaoComErro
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
            <ConfirmacaoComErro
              acao={excluir}
              campos={{ id: l.id, alcance: 'parcelamento', ...(voltar && { voltar }) }}
              rotulo="Excluir todas as parcelas"
              titulo="Excluir a compra inteira?"
              descricao={
                l.tipo === 'ajuste'
                  ? 'As parcelas que faltavam desta compra saem das faturas.'
                  : `As ${l.totalDeParcelas} parcelas saem do histórico e das faturas. Para uma compra cancelada na loja, prefira "Estornar" ou cancele só as parcelas futuras no cartão.`
              }
              confirmar="Excluir todas"
            />
          )}
        </div>
      </Secao>
    </>
  );
}
