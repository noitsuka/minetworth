import { ChevronLeft, ChevronRight, Forward, type LucideIcon, Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Aviso, BarraDeProgresso, CabecalhoDaPagina, Etiqueta, PontoDeCor, Secao } from '@/componentes/basicos';
import { classesDeBotao } from '@/componentes/botao';
import { Dialogo } from '@/componentes/dialogo';
import { textoDoValor, Valor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarMeses, formatarData, formatarMes, mesDaData } from '@/dominio/datas';
import { faturaParaPagar, type ItemDaFatura, itensDaFatura, listarFaturas, type ResumoDeFatura } from '@/servidor/casos-de-uso/cartoes';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ArquivarOuExcluir } from '../../contas/arquivar-ou-excluir';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import c from '../../contas/contas.module.css';
import { VoltarParaContas } from '../../contas/voltar';
import { levarSaldo } from '../acoes';
import estilos from '../cartoes.module.css';
import { EtiquetaDaFatura, nomeDaFatura } from '../fatura';
import { FormularioDeCartao } from '../formulario-de-cartao';
import { AcoesDaCompra } from './acoes-da-compra';
import { PagarFatura } from './pagar-fatura';

export const metadata: Metadata = { title: 'Cartão de crédito' };

function detalhesDoItem(item: ItemDaFatura): string[] {
  const partes = [formatarData(item.data, 'diaMes')];
  if (item.tipo === 'transferencia') partes.push('pagamento');
  if (item.tipo === 'ajuste') partes.push('ajuste');
  if (item.categoria) partes.push(item.categoria.nome);
  if (item.totalDeParcelas) partes.push(`parcela ${item.parcela}/${item.totalDeParcelas}`);
  return partes;
}

export default async function PaginaDoCartao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fatura?: string }>;
}) {
  const { id } = await params;
  const pedida = (await searchParams).fatura;
  const { hoje, ocultarValores: oculto } = await obterContexto();

  const { contas, faturas, escolhida, itens } = await noEscopoDoUsuario(async (escopo) => {
    const contas = await listarContas(escopo, { incluirArquivadas: true });
    if (!contas.some((conta) => conta.id === id && conta.cartao)) {
      return { contas, faturas: [] as ResumoDeFatura[], escolhida: undefined, itens: [] as ItemDaFatura[] };
    }
    const faturas = await listarFaturas(escopo, id);
    // Sem fatura válida na URL, abre na que falta pagar; se não houver, na atual.
    const alvo = faturas.some((f) => f.fatura === pedida) ? pedida : (await faturaParaPagar(escopo, id))?.fatura;
    const escolhida = faturas.find((f) => f.fatura === alvo) ?? faturas.at(-1);
    return { contas, faturas, escolhida, itens: escolhida ? await itensDaFatura(escopo, id, escolhida.fatura) : [] };
  });
  const conta = contas.find((x) => x.id === id);
  if (!conta) notFound();
  const { cartao } = conta;
  if (!cartao) redirect(`/contas/${id}` as never);
  // A lista sempre traz ao menos a fatura atual; sem ela, algo saiu do lugar.
  if (!escolhida) notFound();

  const ativo = !conta.arquivada;
  const posicao = faturas.indexOf(escolhida);
  const podePagar = ativo && escolhida.saldo > 0;
  const podeLevar = podePagar && (escolhida.situacao === 'fechada' || escolhida.situacao === 'vencida');
  const seguinte = formatarMes(mesDaData(adicionarMeses(escolhida.fatura, 1)), 'nomeDoMes');
  const voltar = encodeURIComponent(`/cartoes/${id}?fatura=${escolhida.fatura}`);
  const disponivel = cartao.limite - conta.limiteUtilizado;
  const contasParaPagar = contas
    .filter((x) => !x.cartao && !x.arquivada)
    .sort((a, b) => Number(!ehContaDoDiaADia(a.tipo)) - Number(!ehContaDoDiaADia(b.tipo)))
    .map((x) => ({ id: x.id, nome: x.nome }));

  const seta = (f: ResumoDeFatura | undefined, rotulo: string, Icone: LucideIcon) =>
    f ? (
      <Link
        href={`/cartoes/${id}?fatura=${f.fatura}` as never}
        className={classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true })}
        aria-label={`${rotulo}: ${formatarMes(mesDaData(f.fatura))}`}
      >
        <Icone aria-hidden />
      </Link>
    ) : (
      <span className={estilos.semSeta} />
    );

  return (
    <>
      <VoltarParaContas />
      <CabecalhoDaPagina
        titulo={
          <h1 className={c.titulo}>
            <PontoDeCor cor={conta.cor} />
            {conta.nome}
          </h1>
        }
        descricao={`Melhor dia de compra: dia ${cartao.diaFechamento}. Vencimento: dia ${cartao.diaVencimento}.`}
        acoes={
          <Dialogo
            rotuloDoBotao={
              <>
                <Pencil aria-hidden />
                Editar
              </>
            }
            titulo="Editar cartão"
          >
            <FormularioDeCartao cartao={{ id, nome: conta.nome, cor: conta.cor, ...cartao }} />
          </Dialogo>
        }
      />
      {conta.arquivada && (
        <div className={c.avisoDeArquivada}>
          <Aviso titulo="Cartão arquivado">
            Fica fora dos totais e não recebe compras nem pagamentos novos. Para voltar a usar, reative no fim da página.
          </Aviso>
        </div>
      )}

      <div className={estilos.grade}>
        <Secao>
          <div className={estilos.topoDaFatura}>
            <nav className={estilos.navegacao} aria-label="Escolher fatura">
              {seta(faturas[posicao - 1], 'Fatura anterior', ChevronLeft)}
              <h2>{nomeDaFatura(escolhida.fatura)}</h2>
              {seta(faturas[posicao + 1], 'Próxima fatura', ChevronRight)}
            </nav>
            <EtiquetaDaFatura situacao={escolhida.situacao} />
          </div>
          <p className={estilos.datas}>
            {hoje < escolhida.fechamento ? 'Fecha' : 'Fechou'} em <time dateTime={escolhida.fechamento}>{formatarData(escolhida.fechamento, 'diaMes')}</time>
            {' · '}
            {hoje > escolhida.vencimento ? 'Venceu' : 'Vence'} em <time dateTime={escolhida.vencimento}>{formatarData(escolhida.vencimento, 'diaMes')}</time>
          </p>

          <dl className={estilos.resumo}>
            <div className={estilos.principal}>
              <dt>{escolhida.saldo < 0 ? 'Pago a mais' : 'Saldo a pagar'}</dt>
              <dd>
                <Valor centavos={Math.abs(escolhida.saldo)} oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>
                <Valor centavos={escolhida.total} oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>Pago</dt>
              <dd>
                <Valor centavos={escolhida.pago} oculto={oculto} />
              </dd>
            </div>
          </dl>
          {escolhida.previsto > 0 && (
            <p className={estilos.nota}>
              O total inclui <Valor centavos={escolhida.previsto} oculto={oculto} /> de cobranças previstas, como assinaturas que ainda não foram cobradas.
            </p>
          )}

          {podePagar && (
            <div className={estilos.acoesDaFatura}>
              <PagarFatura
                cartaoId={id}
                fatura={escolhida.fatura}
                titulo={`Pagar a ${nomeDaFatura(escolhida.fatura, 'nomeDoMes').toLowerCase()}`}
                descricao={`${conta.nome}, ${hoje > escolhida.vencimento ? 'venceu' : 'vence'} em ${formatarData(escolhida.vencimento, 'diaMes')}.`}
                saldo={escolhida.saldo}
                contas={contasParaPagar}
                hoje={hoje}
              />
              {podeLevar && (
                <ConfirmacaoComErro
                  acao={levarSaldo}
                  campos={{ cartaoId: id, fatura: escolhida.fatura }}
                  rotulo={
                    <>
                      <Forward aria-hidden />
                      Levar saldo para a próxima fatura
                    </>
                  }
                  titulo={`Levar o saldo para a fatura de ${seguinte}?`}
                  descricao={`${oculto ? 'O saldo restante' : `O saldo de ${textoDoValor(escolhida.saldo)}`} sai desta fatura e entra na de ${seguinte}; a dívida total não muda. Os juros que o banco cobrar, lance como despesa no cartão.`}
                  confirmar="Levar saldo"
                  varianteDoBotao="secundario"
                />
              )}
            </div>
          )}

          <h3 className={estilos.tituloDosItens}>Lançamentos da fatura</h3>
          {itens.length === 0 ? (
            <p className={c.semLancamentos}>Nenhum lançamento nesta fatura.</p>
          ) : (
            <ul className={c.linhas}>
              {itens.map((item) => {
                const editar = `/lancamentos/${item.id}?voltar=${voltar}`;
                return (
                  <li key={item.id} className={`${c.linha} ${estilos.comMenu}`}>
                    <PontoDeCor cor={item.categoria?.cor ?? 'ardosia'} />
                    <div className={c.descricao}>
                      <Link href={editar as never}>{item.descricao}</Link>
                      <div className={c.detalhes}>
                        {detalhesDoItem(item).map((d) => (
                          <span key={d}>{d}</span>
                        ))}
                      </div>
                    </div>
                    <div className={`${c.valorDaLinha} ${item.efetivado ? '' : c.previsto}`}>
                      <Valor centavos={item.valor} sinal="sempre" colorir oculto={oculto} />
                      {item.estornoDeId && <Etiqueta tom="marca">Estorno</Etiqueta>}
                      {!item.efetivado && <Etiqueta tom="previsto">{item.tipo === 'transferencia' ? 'Agendado' : 'Prevista'}</Etiqueta>}
                    </div>
                    {ativo && item.tipo === 'despesa' && item.valor < 0 && item.efetivado && (
                      <div className={estilos.menuDoItem}>
                        <AcoesDaCompra
                          compra={{ id: item.id, descricao: item.descricao, valor: item.valor, parcelamentoId: item.parcelamentoId }}
                          cartaoId={id}
                          fatura={escolhida.fatura}
                          hoje={hoje}
                          editar={editar}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Secao>

        <div className={estilos.lateral}>
          <Secao titulo="Limite" rotuloId="limite">
            <p className={c.rotuloDoNumero}>Disponível</p>
            <p className={`${estilos.disponivel} ${disponivel < 0 ? c.negativo : ''}`}>
              <Valor centavos={disponivel} oculto={oculto} />
            </p>
            <BarraDeProgresso
              proporcao={cartao.limite > 0 ? conta.limiteUtilizado / cartao.limite : 0}
              rotulo="Limite usado"
              cor={disponivel < 0 ? 'var(--alerta)' : undefined}
            />
            <p className={estilos.usoDoLimite}>
              Usado <Valor centavos={conta.limiteUtilizado} oculto={oculto} /> de <Valor centavos={cartao.limite} oculto={oculto} />
            </p>
            <p className={estilos.nota}>Conta as compras registradas, inclusive as parcelas futuras. O valor oficial está no app do banco.</p>
          </Secao>

          <Secao titulo="Faturas" rotuloId="faturas">
            <ul className={estilos.faturas}>
              {faturas.toReversed().map((f) => (
                <li key={f.fatura} className={`${estilos.itemDaLista} ${f === escolhida ? estilos.escolhida : ''}`}>
                  <div className={estilos.cabecaDoItem}>
                    <Link href={`/cartoes/${id}?fatura=${f.fatura}` as never} aria-current={f === escolhida ? 'page' : undefined}>
                      {formatarMes(mesDaData(f.fatura))}
                    </Link>
                    <EtiquetaDaFatura situacao={f.situacao} />
                  </div>
                  <p className={estilos.datasDoItem}>
                    fecha {formatarData(f.fechamento, 'diaMes')} · vence {formatarData(f.vencimento, 'diaMes')}
                  </p>
                  <dl className={estilos.valoresDoItem}>
                    <div>
                      <dt>Total</dt>
                      <dd>
                        <Valor centavos={f.total} oculto={oculto} />
                      </dd>
                    </div>
                    <div>
                      <dt>Pago</dt>
                      <dd>
                        <Valor centavos={f.pago} oculto={oculto} />
                      </dd>
                    </div>
                    <div>
                      <dt>Saldo</dt>
                      <dd>
                        <Valor centavos={f.saldo} oculto={oculto} />
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </Secao>
        </div>
      </div>

      <ArquivarOuExcluir id={id} arquivada={conta.arquivada} cartao />
    </>
  );
}
