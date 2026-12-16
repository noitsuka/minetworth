import { ChevronLeft, ChevronRight, Forward, type LucideIcon, ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Aviso, BarraDeProgresso, CabecalhoDaPagina, Etiqueta, LinkDeVolta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { classesDeBotao } from '@/componentes/botao';
import { IconeDoLink } from '@/componentes/pendente';
import { Linha, Lista, TabelaDeValores } from '@/componentes/lista';
import { textoDoValor, Valor } from '@/componentes/valor';
import { faturaAtual } from '@/dominio/cartao';
import { adicionarMeses, formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import {
  creditoParaDevolver,
  faturaParaPagar,
  type ItemDaFatura,
  itensDaFatura,
  listarFaturas,
  type ResumoDeFatura,
} from '@/servidor/casos-de-uso/cartoes';
import { estornadoPorCompra } from '@/servidor/casos-de-uso/lancamentos';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ArquivarOuExcluir } from '../../contas/arquivar-ou-excluir';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import { contasDoUsuario, tituloDaConta } from '../../contas/contas-do-usuario';
import c from '../../contas/contas.module.css';
import { situacaoDoLancamento } from '../../lancamentos/situacao';
import { levarSaldo } from '../acoes';
import estilos from '../cartoes.module.css';
import { contasParaPagar, EtiquetaDaFatura, nomeDaFatura, quandoDaFatura } from '../fatura';
import { EditarCartao } from '../formulario-de-cartao';
import { AcoesDaCompra } from './acoes-da-compra';
import { AdicionarParceladaAntiga, CorrigirFatura } from './ajustes-do-cartao';
import { DevolverCredito } from './devolver-credito';
import { PagarFatura } from './pagar-fatura';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return tituloDaConta(params);
}

/** Faturas futuras na lista lateral, além da atual. As demais continuam a uma seta de distância. */
const FATURAS_FUTURAS_NA_LISTA = 2;

function detalhesDoItem(item: ItemDaFatura, hoje: string): string[] {
  const partes = [formatarDataCurta(item.data, hoje)];
  // A transferência que sai do cartão é a devolução do crédito para uma conta.
  if (item.tipo === 'transferencia') partes.push(item.valor < 0 ? 'devolução de crédito' : 'pagamento');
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

  const contas = await contasDoUsuario();
  const conta = contas.find((x) => x.id === id);
  if (!conta) notFound();
  const { cartao } = conta;
  if (!cartao) redirect(`/contas/${id}` as never);

  const { faturas, escolhida, itens, estornado, credito } = await noEscopoDoUsuario(async (escopo) => {
    const faturas = await listarFaturas(escopo, id);
    // Sem fatura válida na URL, abre na que falta pagar; se não houver, na atual.
    const alvo = faturas.some((f) => f.fatura === pedida) ? pedida : (await faturaParaPagar(escopo, id))?.fatura;
    const escolhida = faturas.find((f) => f.fatura === alvo) ?? faturas.at(-1);
    const itens = escolhida ? await itensDaFatura(escopo, id, escolhida.fatura) : [];
    const compras = itens.filter((i) => i.tipo === 'despesa' && i.valor < 0).map((i) => i.id);
    return { faturas, escolhida, itens, estornado: await estornadoPorCompra(escopo, compras), credito: await creditoParaDevolver(escopo, id) };
  });
  // A lista sempre traz ao menos a fatura atual; sem ela, algo saiu do lugar.
  if (!escolhida) notFound();

  const ativo = !conta.arquivada;
  const posicao = faturas.indexOf(escolhida);
  // A futura só é cobrada depois da atual; quem quer adiantar paga a mais na atual, e o crédito passa adiante.
  const podePagar = ativo && escolhida.saldo > 0 && escolhida.situacao !== 'futura';
  const podeLevar = podePagar && (escolhida.situacao === 'fechada' || escolhida.situacao === 'vencida');
  const podeCorrigir = ativo && escolhida.situacao !== 'futura';
  const seguinte = formatarMes(mesDaData(adicionarMeses(escolhida.fatura, 1)), 'nomeDoMes');
  // Crédito que passou desta fatura para a seguinte (pagamento a mais ou estorno maior que a fatura).
  const abatidoNaSeguinte = escolhida.saldo === 0 ? escolhida.pago - escolhida.devolvido + escolhida.creditoAnterior - escolhida.total : 0;
  const voltar = encodeURIComponent(`/cartoes/${id}?fatura=${escolhida.fatura}`);
  const disponivel = cartao.limite - conta.limiteUtilizado;
  const ultimaDaLista = adicionarMeses(faturaAtual(cartao, hoje), FATURAS_FUTURAS_NA_LISTA);
  const faturasDaLista = faturas.filter((f) => f.fatura <= ultimaDaLista || f === escolhida).toReversed();

  // Trocar de fatura anima como trocar de mês, no sentido da seta.
  const seta = (f: ResumoDeFatura | undefined, rotulo: string, Icone: LucideIcon, tipo: 'mes-anterior' | 'mes-seguinte') =>
    f ? (
      <Link
        href={`/cartoes/${id}?fatura=${f.fatura}` as never}
        transitionTypes={[tipo]}
        className={classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true })}
        aria-label={`${rotulo}: ${formatarMes(mesDaData(f.fatura))}`}
      >
        <IconeDoLink>
          <Icone aria-hidden />
        </IconeDoLink>
      </Link>
    ) : (
      <span className={estilos.semSeta} />
    );

  return (
    <>
      <LinkDeVolta href="/contas">Contas e cartões</LinkDeVolta>
      <CabecalhoDaPagina
        titulo={
          <h1 className={c.titulo}>
            <PontoDeCor cor={conta.cor} />
            {conta.nome}
          </h1>
        }
        descricao={`Melhor dia de compra: dia ${cartao.diaFechamento}. Vencimento: dia ${cartao.diaVencimento}.`}
        acoes={
          <>
            {ativo && credito > 0 && (
              // A chave muda a cada devolução, também com os valores ocultos: remonta o diálogo, fechado.
              <DevolverCredito
                key={`${oculto}:${credito}`}
                cartaoId={id}
                cartaoNome={conta.nome}
                credito={oculto ? null : credito}
                contas={contasParaPagar(contas)}
                hoje={hoje}
              />
            )}
            {ativo && <AdicionarParceladaAntiga cartaoId={id} ciclo={cartao} hoje={hoje} />}
            <EditarCartao cartao={{ id, nome: conta.nome, cor: conta.cor, ...cartao }} hoje={hoje} />
          </>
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
              {seta(faturas[posicao - 1], 'Fatura anterior', ChevronLeft, 'mes-anterior')}
              <h2>{nomeDaFatura(escolhida.fatura)}</h2>
              {seta(faturas[posicao + 1], 'Próxima fatura', ChevronRight, 'mes-seguinte')}
            </nav>
            <EtiquetaDaFatura situacao={escolhida.situacao} />
          </div>
          <p className={estilos.datas}>
            {hoje < escolhida.fechamento ? 'Fecha' : 'Fechou'} em <time dateTime={escolhida.fechamento}>{formatarDataCurta(escolhida.fechamento, hoje)}</time>
            {' · '}
            {hoje > escolhida.vencimento ? 'Venceu' : 'Vence'} em <time dateTime={escolhida.vencimento}>{formatarDataCurta(escolhida.vencimento, hoje)}</time>
          </p>

          <dl className={estilos.resumo}>
            <div className={estilos.principal}>
              <dt>{escolhida.saldo < 0 ? 'Pago a mais' : 'Saldo a pagar'}</dt>
              <dd>
                <Valor centavos={Math.abs(escolhida.saldo)} oculto={oculto} destaque />
              </dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>
                <Valor centavos={escolhida.total} oculto={oculto} />
              </dd>
            </div>
            {escolhida.creditoAnterior > 0 && (
              <div>
                <dt>Crédito da fatura anterior</dt>
                <dd>
                  <Valor centavos={escolhida.creditoAnterior} oculto={oculto} />
                </dd>
              </div>
            )}
            <div>
              <dt>Pago</dt>
              <dd>
                <Valor centavos={escolhida.pago} oculto={oculto} />
              </dd>
            </div>
            {escolhida.devolvido > 0 && (
              <div>
                <dt>Crédito devolvido</dt>
                <dd>
                  <Valor centavos={escolhida.devolvido} oculto={oculto} />
                </dd>
              </div>
            )}
          </dl>
          {escolhida.previsto > 0 && (
            <p className={estilos.nota}>
              O total inclui <Valor centavos={escolhida.previsto} oculto={oculto} /> de cobranças agendadas, como assinaturas que ainda não foram cobradas.
            </p>
          )}
          {abatidoNaSeguinte > 0 && (
            <p className={estilos.nota}>
              <Valor centavos={abatidoNaSeguinte} oculto={oculto} /> de crédito abatidos na fatura de {seguinte}.
            </p>
          )}

          {(podePagar || podeCorrigir) && (
            <div className={estilos.acoesDaFatura}>
              {/* Trocar de fatura ou mudar o saldo remonta o formulário: o valor sugerido é o desta fatura. */}
              {podePagar && (
                <PagarFatura
                  key={`${escolhida.fatura}:${escolhida.saldo}`}
                  cartaoId={id}
                  cartaoNome={conta.nome}
                  fatura={escolhida.fatura}
                  vencimento={escolhida.vencimento}
                  saldo={escolhida.saldo}
                  contas={contasParaPagar(contas)}
                  hoje={hoje}
                />
              )}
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
                  descricao={`${oculto ? 'O saldo restante' : `O saldo de ${textoDoValor(escolhida.saldo)}`} sai desta fatura e entra na de ${seguinte}; a dívida total não muda. Lance como despesa no cartão os juros que o banco cobrar.`}
                  confirmar="Levar saldo"
                  varianteDoBotao="secundario"
                  varianteDoConfirmar="primario"
                />
              )}
              {podeCorrigir && (
                <CorrigirFatura key={`corrigir:${escolhida.fatura}:${escolhida.saldo}`} cartaoId={id} fatura={escolhida.fatura} saldo={oculto ? null : escolhida.saldo} />
              )}
            </div>
          )}

          <h3 className={estilos.tituloDosItens}>Lançamentos da fatura</h3>
          {itens.length === 0 ? (
            // Só a atual e a última fechada aparecem sem lançamentos: as outras existem por causa deles.
            <Vazio icone={ReceiptText} titulo="Nenhum lançamento nesta fatura">
              {hoje < escolhida.fechamento
                ? `As compras feitas antes de ${formatarDataCurta(escolhida.fechamento, hoje)} entram nela.`
                : 'Ela fechou sem nada registrado aqui. Se o banco mostra um valor a pagar, use Corrigir valor.'}
            </Vazio>
          ) : (
            <Lista rotulo="Lançamentos da fatura">
              {itens.map((item) => {
                const editar = `/lancamentos/${item.id}?voltar=${voltar}`;
                // Fora do parcelamento, a compra com data futura ainda não aconteceu: não há o que estornar.
                const aEstornar =
                  item.tipo === 'despesa' && (item.parcelamentoId !== null || item.data <= hoje) ? -item.valor - (estornado.get(item.id) ?? 0) : 0;
                const situacao = situacaoDoLancamento({ ...item, fatura: escolhida.fatura }, hoje);
                return (
                  <Linha
                    key={item.id}
                    href={editar}
                    inicio={<PontoDeCor cor={item.categoria?.cor ?? 'ardosia'} />}
                    titulo={item.descricao}
                    detalhes={detalhesDoItem(item, hoje).join(' · ')}
                    valor={
                      <>
                        <Valor centavos={item.valor} sinal="sempre" colorir oculto={oculto} className={item.efetivado ? undefined : c.previsto} />
                        {item.estornoDeId && <Etiqueta tom="marca">Estorno</Etiqueta>}
                        {situacao && <Etiqueta tom={situacao.tom}>{situacao.rotulo}</Etiqueta>}
                      </>
                    }
                    acoes={
                      // Sem menu, o lugar dele fica reservado: os valores seguem alinhados. A compra parcelada antiga
                      // (ajuste com parcelamento) tem menu para editar e cancelar as parcelas, sem estorno.
                      ativo && item.valor < 0 && item.efetivado && (item.tipo === 'despesa' || (item.tipo === 'ajuste' && item.parcelamentoId)) ? (
                        // A chave remonta o menu, com a folha fechada, depois de cada estorno registrado.
                        <AcoesDaCompra
                          key={aEstornar}
                          compra={{ id: item.id, descricao: item.descricao, aEstornar, parcelamentoId: item.parcelamentoId }}
                          cartaoId={id}
                          fatura={escolhida.fatura}
                          hoje={hoje}
                          editar={editar}
                        />
                      ) : (
                        <span className={estilos.semMenu} />
                      )
                    }
                  />
                );
              })}
            </Lista>
          )}
        </Secao>

        <div className={estilos.lateral}>
          <Secao titulo="Limite" rotuloId="limite">
            <p className={c.rotuloDoNumero}>Disponível</p>
            <p className={`${estilos.disponivel} ${disponivel < 0 ? c.negativo : ''}`}>
              <Valor centavos={disponivel} oculto={oculto} />
            </p>
            <BarraDeProgresso
              tom="consumo"
              proporcao={cartao.limite > 0 ? conta.limiteUtilizado / cartao.limite : 0}
              rotulo="Limite usado"
              texto={oculto ? undefined : `${textoDoValor(conta.limiteUtilizado)} de ${textoDoValor(cartao.limite)}`}
            />
            <p className={estilos.usoDoLimite}>
              Usado <Valor centavos={conta.limiteUtilizado} oculto={oculto} /> de <Valor centavos={cartao.limite} oculto={oculto} />
            </p>
            <p className={estilos.nota}>Conta as compras registradas, inclusive as parcelas futuras. O valor oficial está no app do banco.</p>
          </Secao>

          <Secao titulo="Faturas" rotuloId="faturas" className={estilos.faturas}>
            {/* Os rótulos viram cabeçalho uma vez; a fatura em exibição fica marcada no link. O saldo vem logo
                depois do mês: no celular é a coluna que aparece sem rolar. */}
            <TabelaDeValores
              legenda={`Faturas do ${conta.nome}`}
              colunas={['Fatura', 'Saldo', 'Total', 'Pago']}
              linhas={faturasDaLista.map((f) => ({
                chave: f.fatura,
                titulo: (
                  <>
                    <span className={estilos.mesDaFatura}>
                      <Link
                        href={`/cartoes/${id}?fatura=${f.fatura}` as never}
                        transitionTypes={[f.fatura < escolhida.fatura ? 'mes-anterior' : 'mes-seguinte']}
                        aria-current={f === escolhida ? 'page' : undefined}
                        className={estilos.linkDaFatura}
                      >
                        {formatarMes(mesDaData(f.fatura), 'nomeDoMes').slice(0, 3)} {f.fatura.slice(0, 4)}
                      </Link>
                      <EtiquetaDaFatura situacao={f.situacao} />
                    </span>
                    <span className={estilos.quandoDaFatura}>{quandoDaFatura(f, hoje, f.fatura)}</span>
                  </>
                ),
                valores: [
                  <Valor key="saldo" centavos={f.saldo} oculto={oculto} className={estilos.saldoDaFatura} />,
                  <Valor key="total" centavos={f.total} oculto={oculto} />,
                  <Valor key="pago" centavos={f.pago} oculto={oculto} />,
                ],
              }))}
            />
          </Secao>
        </div>
      </div>

      <ArquivarOuExcluir id={id} arquivada={conta.arquivada} cartao />
    </>
  );
}
