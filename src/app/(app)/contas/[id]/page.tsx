import { CalendarDays } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Aviso, CabecalhoDaPagina, Etiqueta, LinkDeVolta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Linha, Lista } from '@/componentes/lista';
import { Valor } from '@/componentes/valor';
import { ROTULOS_DOS_TIPOS } from '@/dominio/contas';
import { ehMesValido, fimDoMes, formatarDataCurta, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { type LancamentoDetalhado, listarLancamentos } from '@/servidor/casos-de-uso/lancamentos';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { situacaoDoLancamento } from '../../lancamentos/situacao';
import { ArquivarOuExcluir } from '../arquivar-ou-excluir';
import { contasDoUsuario, tituloDaConta } from '../contas-do-usuario';
import estilos from '../contas.module.css';
import { EditarConta } from '../formulario-de-conta';
import { AjustarSaldo } from './ajustar-saldo';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return tituloDaConta(params);
}

function detalhesDoLancamento(l: LancamentoDetalhado, hoje: string): string[] {
  const partes = [formatarDataCurta(l.data, hoje)];
  if (l.tipo === 'transferencia' && l.contraparte) {
    // Do cartão para a conta só entra a devolução do crédito.
    const cartao = l.contraparte.tipo === 'cartao_credito';
    partes.push(
      cartao && l.valor > 0
        ? `devolução de crédito do ${l.contraparte.nome}`
        : cartao
          ? `pagamento da fatura do ${l.contraparte.nome}`
          : `${l.valor < 0 ? 'para' : 'de'} ${l.contraparte.nome}`,
    );
  }
  if (l.tipo === 'ajuste') partes.push('ajuste de saldo');
  if (l.categoria) partes.push(l.categoria.nome);
  if (l.totalDeParcelas) partes.push(`parcela ${l.parcela}/${l.totalDeParcelas}`);
  if (l.estornoDeId) partes.push('estorno');
  return partes;
}

export default async function PaginaDaConta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mes?: string }>;
}) {
  const { id } = await params;
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const pedido = (await searchParams).mes;
  const mesAtual = mesDaData(hoje);
  const mes = pedido && ehMesValido(pedido) ? pedido : mesAtual;
  const inicio = primeiroDiaDoMes(mes);

  const conta = (await contasDoUsuario()).find((c) => c.id === id);
  if (!conta) notFound();
  if (conta.cartao) redirect(`/cartoes/${id}` as never);
  const lancamentos = await noEscopoDoUsuario((escopo) => listarLancamentos(escopo, { de: inicio, ate: fimDoMes(inicio), contaId: id }));

  const caminho = `/contas/${id}`;
  const voltar = encodeURIComponent(mes === mesAtual ? caminho : `${caminho}?mes=${mes}`);
  const tipo = ROTULOS_DOS_TIPOS[conta.tipo];

  return (
    <>
      <LinkDeVolta href="/contas">Contas e cartões</LinkDeVolta>
      <CabecalhoDaPagina
        titulo={
          <h1 className={estilos.titulo}>
            <PontoDeCor cor={conta.cor} />
            {conta.nome}
          </h1>
        }
        // O tipo só aparece quando diz algo além do nome ("Carteira digital").
        descricao={tipo.toLowerCase() === conta.nome.toLowerCase() ? undefined : tipo}
        acoes={<EditarConta conta={{ id: conta.id, nome: conta.nome, tipo: conta.tipo, cor: conta.cor }} />}
      />
      {conta.arquivada && (
        <div className={estilos.avisoDeArquivada}>
          <Aviso titulo="Conta arquivada">Fica fora dos totais e não recebe lançamentos novos. Para voltar a usar, reative no fim da página.</Aviso>
        </div>
      )}

      <div className={estilos.detalhe}>
        <Secao>
          <p className={estilos.rotuloDoNumero}>Saldo hoje</p>
          <p className={`${estilos.numero} ${conta.saldo < 0 ? estilos.negativo : ''}`}>
            <Valor centavos={conta.saldo} oculto={oculto} destaque />
          </p>
          <p className={estilos.explicacao}>Soma do que entrou e saiu até hoje. O que ainda está a pagar ou a receber fica de fora.</p>
          {/* Ocultar valores só revalida a página: a chave remonta o campo, que guarda o valor inicial. */}
          {!conta.arquivada && <AjustarSaldo key={oculto ? 'oculto' : String(conta.saldo)} id={conta.id} saldo={oculto ? null : conta.saldo} />}
        </Secao>

        <Secao titulo="Lançamentos" rotuloId="lancamentos-da-conta">
          <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho={caminho} />
          {lancamentos.length === 0 ? (
            <Vazio
              icone={CalendarDays}
              titulo={`Nenhum lançamento em ${formatarMes(mes)}`}
              link={conta.arquivada ? undefined : { href: `/lancamentos/novo?contaId=${id}&voltar=${voltar}`, rotulo: 'Novo lançamento' }}
            />
          ) : (
            <Lista rotulo={`Lançamentos de ${formatarMes(mes)}`}>
              {lancamentos.map((l) => {
                const situacao = situacaoDoLancamento(l, hoje);
                return (
                  <Linha
                    key={l.id}
                    href={`/lancamentos/${l.id}?voltar=${voltar}`}
                    inicio={<PontoDeCor cor={l.categoria?.cor ?? 'ardosia'} />}
                    titulo={l.descricao}
                    detalhes={detalhesDoLancamento(l, hoje).join(' · ')}
                    valor={
                      <>
                        <Valor centavos={l.valor} sinal="sempre" colorir oculto={oculto} className={l.efetivado ? undefined : estilos.previsto} />
                        {situacao && <Etiqueta tom={situacao.tom}>{situacao.rotulo}</Etiqueta>}
                      </>
                    }
                  />
                );
              })}
            </Lista>
          )}
        </Secao>
      </div>

      <ArquivarOuExcluir id={conta.id} arquivada={conta.arquivada} cartao={false} />
    </>
  );
}
