import { Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Aviso, CabecalhoDaPagina, Etiqueta, NavegadorDeMes, PontoDeCor, Secao } from '@/componentes/basicos';
import { Dialogo } from '@/componentes/dialogo';
import { Valor } from '@/componentes/valor';
import { ROTULOS_DOS_TIPOS } from '@/dominio/contas';
import { ehMesValido, fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { type LancamentoDetalhado, listarLancamentos } from '@/servidor/casos-de-uso/lancamentos';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ArquivarOuExcluir } from '../arquivar-ou-excluir';
import estilos from '../contas.module.css';
import { FormularioDeConta } from '../formulario-de-conta';
import { VoltarParaContas } from '../voltar';
import { AjustarSaldo } from './ajustar-saldo';

export const metadata: Metadata = { title: 'Conta' };

function detalhesDoLancamento(l: LancamentoDetalhado): string[] {
  const partes = [formatarData(l.data, 'diaMes')];
  if (l.tipo === 'transferencia' && l.contraparte) {
    partes.push(
      l.contraparte.tipo === 'cartao_credito' ? `pagamento da fatura do ${l.contraparte.nome}` : `${l.valor < 0 ? 'para' : 'de'} ${l.contraparte.nome}`,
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

  const { conta, lancamentos } = await noEscopoDoUsuario(async (escopo) => {
    const conta = (await listarContas(escopo, { incluirArquivadas: true })).find((c) => c.id === id);
    const lancamentos = conta && !conta.cartao ? await listarLancamentos(escopo, { de: inicio, ate: fimDoMes(inicio), contaId: id }) : [];
    return { conta, lancamentos };
  });
  if (!conta) notFound();
  if (conta.cartao) redirect(`/cartoes/${id}` as never);

  const caminho = `/contas/${id}`;
  const voltar = encodeURIComponent(mes === mesAtual ? caminho : `${caminho}?mes=${mes}`);

  return (
    <>
      <VoltarParaContas />
      <CabecalhoDaPagina
        titulo={
          <h1 className={estilos.titulo}>
            <PontoDeCor cor={conta.cor} />
            {conta.nome}
          </h1>
        }
        descricao={ROTULOS_DOS_TIPOS[conta.tipo]}
        acoes={
          <Dialogo
            rotuloDoBotao={
              <>
                <Pencil aria-hidden />
                Editar
              </>
            }
            titulo="Editar conta"
          >
            <FormularioDeConta conta={{ id: conta.id, nome: conta.nome, tipo: conta.tipo, cor: conta.cor }} />
          </Dialogo>
        }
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
            <Valor centavos={conta.saldo} oculto={oculto} />
          </p>
          <p className={estilos.explicacao}>Soma do que entrou e saiu até hoje. Lançamentos pendentes e com data futura ficam de fora.</p>
          {!conta.arquivada && <AjustarSaldo id={conta.id} />}
        </Secao>

        <Secao titulo="Lançamentos" rotuloId="lancamentos-da-conta">
          <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho={caminho} />
          {lancamentos.length === 0 ? (
            <p className={estilos.semLancamentos}>Nenhum lançamento em {formatarMes(mes)}.</p>
          ) : (
            <ul className={estilos.linhas}>
              {lancamentos.map((l) => (
                <li key={l.id} className={estilos.linha}>
                  <PontoDeCor cor={l.categoria?.cor ?? 'ardosia'} />
                  <div className={estilos.descricao}>
                    <Link href={`/lancamentos/${l.id}?voltar=${voltar}` as never}>{l.descricao}</Link>
                    <div className={estilos.detalhes}>
                      {detalhesDoLancamento(l).map((d) => (
                        <span key={d}>{d}</span>
                      ))}
                    </div>
                  </div>
                  <div className={`${estilos.valorDaLinha} ${l.efetivado ? '' : estilos.previsto}`}>
                    <Valor centavos={l.valor} sinal="sempre" colorir oculto={oculto} />
                    {!l.efetivado && <Etiqueta tom={l.data < hoje ? 'alerta' : 'previsto'}>{l.data < hoje ? 'Atrasado' : 'Pendente'}</Etiqueta>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Secao>
      </div>

      <ArquivarOuExcluir id={conta.id} arquivada={conta.arquivada} cartao={false} />
    </>
  );
}
