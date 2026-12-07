import { ArrowDown, ArrowUp, CalendarClock, ChartBar, Check, Eye, EyeOff, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarraDeProgresso, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { GraficoDeSaldo } from '@/componentes/graficos/grafico-de-saldo';
import plano from '@/componentes/graficos/plano.module.css';
import { Linha, Lista } from '@/componentes/lista';
import { Valor, textoDoValor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarMeses, diferencaEmDias, ehMesValido, fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import type { PassoDaProjecao } from '@/dominio/projecao';
import { DIAS_DOS_PROXIMOS, obterPainel, type Painel } from '@/servidor/casos-de-uso/painel';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { alternarValoresOcultos } from '../acoes-da-sessao';
import { PagarFatura } from '../cartoes/[id]/pagar-fatura';
import { contasParaPagar, EtiquetaDaFatura, quandoDaFatura } from '../cartoes/fatura';
import { AcaoComErro } from '../lancamentos/acao-com-erro';
import { alternarEfetivado } from '../lancamentos/acoes-rapidas';
import estilos from './painel.module.css';

export const metadata: Metadata = { title: 'Painel' };

const capitalizar = (texto: string) => `${texto[0]!.toUpperCase()}${texto.slice(1)}`;

/** A conta que dá o número, em linhas e com os mesmos valores: livre = saldo do dia mais apertado − reservado em metas. */
function ContaDoLivre({ p, oculto, hoje }: { p: Painel; oculto: boolean; hoje: string }) {
  const { menorSaldo, primeiroDiaNegativo } = p.projecao!;
  const livre = p.livreParaGastar ?? 0;
  return (
    <>
      <dl className={estilos.conta}>
        <div>
          <dt>
            Saldo no dia mais apertado <span className={estilos.semQuebra}>({menorSaldo.data === hoje ? 'hoje' : formatarData(menorSaldo.data, 'diaMes')})</span>
          </dt>
          <dd>
            <Valor centavos={menorSaldo.saldo} oculto={oculto} />
          </dd>
        </div>
        {p.reservado > 0 && (
          <>
            <div>
              <dt>Reservado em metas</dt>
              <dd>
                <Valor centavos={-p.reservado} oculto={oculto} />
              </dd>
            </div>
            <div className={estilos.resultado}>
              <dt>Livre para gastar</dt>
              <dd>
                <Valor centavos={livre} oculto={oculto} />
              </dd>
            </div>
          </>
        )}
      </dl>
      {livre < 0 && (
        <p className={estilos.explicacao}>
          {primeiroDiaNegativo
            ? `As contas passam do que entra antes delas, e o saldo fica negativo em ${formatarData(primeiroDiaNegativo, 'diaMes')}.`
            : 'O saldo não fica negativo, mas para pagar tudo será preciso usar parte da reserva.'}
        </p>
      )}
    </>
  );
}

/** "hoje", "amanhã", "em 6 dias": o prazo pesa mais que a data no que vence em breve. */
function prazo(data: string, hoje: string): string {
  const dias = diferencaEmDias(hoje, data);
  return dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`;
}

export default async function PaginaDoPainel({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const contexto = await obterContexto();
  const pedido = (await searchParams).mes;
  const mesAtual = mesDaData(contexto.hoje);
  const mes = pedido && ehMesValido(pedido) ? pedido : mesAtual;
  const p = await noEscopoDoUsuario((escopo) => obterPainel(escopo, mes));
  const oculto = contexto.ocultarValores;
  const fimDoPeriodo = fimDoMes(primeiroDiaDoMes(mes));
  const nomeDoMes = formatarMes(mes, 'nomeDoMes');

  const cabecalho = (
    <header className={estilos.cabecalho}>
      <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/painel" titulo secao="Painel" />
    </header>
  );
  // O rótulo muda com o estado; aria-pressed junto faria o leitor anunciar "Mostrar valores, pressionado".
  const alternarValores = (
    <form action={alternarValoresOcultos}>
      <Botao type="submit" variante="fantasma" pequeno>
        {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        <span className={estilos.rotuloDoAlternar}>{oculto ? 'Mostrar valores' : 'Ocultar valores'}</span>
      </Botao>
    </form>
  );

  if (p.contas.length === 0) {
    return (
      <>
        {cabecalho}
        <Secao>
          <Vazio icone={Wallet} titulo="Nenhuma conta cadastrada" nivel={2} link={{ href: '/contas/nova', rotulo: 'Adicionar conta' }}>
            Cadastre a conta onde seu dinheiro fica, com o saldo de hoje. A partir dela o painel mostra quanto está livre até o fim do mês.
          </Vazio>
        </Secao>
      </>
    );
  }

  const proximos = p.proximos?.slice(0, 5) ?? [];
  const foraDaLista = (p.proximos?.length ?? 0) - proximos.length;
  const aPagar = (p.proximos ?? []).reduce((total, passo) => (passo.valor < 0 ? total - passo.valor : total), 0);
  const contasDoDiaADia = p.contas.filter((c) => ehContaDoDiaADia(c.tipo));
  // Uma categoria só não vira "Outras": aparece pelo nome.
  const categoriasVisiveis = p.categorias.length > 7 ? p.categorias.slice(0, 6) : p.categorias;
  const outras = p.categorias.slice(categoriasVisiveis.length);
  const totalDasOutras = outras.reduce((total, c) => total + c.total, 0);
  // "Outras" soma várias categorias e pode passar da maior: a escala vai até a maior das duas.
  const escalaDasCategorias = Math.max(...categoriasVisiveis.map((c) => c.total), totalDasOutras, 1);
  const gastoTotal = p.despesas.pagas;
  // Um bloco por cartão, com as faturas na ordem de vencimento: a primeira é a que pesa agora.
  const faturasPorCartao = [...Map.groupBy(p.faturas, (f) => f.cartaoId)];
  const nomeDoPasso = (passo: PassoDaProjecao) => {
    const cartao = passo.tipo === 'fatura' && p.contas.find((c) => c.id === passo.cartaoId);
    // O mês já está no prazo ao lado; sem ele o nome cabe numa linha.
    return cartao ? `Fatura ${cartao.nome}` : passo.descricao;
  };
  // Como em /contas: só a fatura que já fechou e ainda tem saldo pode ser paga.
  const pagarFatura = (cartaoId: string | undefined, fatura: string | undefined) => {
    const f = p.faturas.find((g) => g.cartaoId === cartaoId && g.fatura === fatura && (g.situacao === 'fechada' || g.situacao === 'vencida') && g.saldo > 0);
    return (
      f && (
        <div className={estilos.pagar}>
          <PagarFatura
            cartaoId={f.cartaoId}
            cartaoNome={f.cartaoNome}
            fatura={f.fatura}
            vencimento={f.vencimento}
            saldo={f.saldo}
            contas={contasParaPagar(p.contas)}
            hoje={contexto.hoje}
          />
        </div>
      )
    );
  };
  const comparacao =
    p.gastoNoMesmoPontoDoMesAnterior && p.gastoNoMesmoPontoDoMesAnterior > 0
      ? gastoTotal / p.gastoNoMesmoPontoDoMesAnterior - 1
      : null;
  // Pelo percentual escrito: abaixo de 0,5% a tela diz "0%", e a seta mentiria.
  const sentido = comparacao === null || Math.round(Math.abs(comparacao) * 100) === 0 ? 0 : Math.sign(comparacao);

  return (
    // Na troca de mês, o gráfico do saldo esmaece enquanto o mês novo não chega.
    <div className={plano.trocaDePeriodo}>
      {cabecalho}
      <div className={estilos.grade}>
        <Secao className={estilos.principal}>
          {p.momento === 'atual' && p.livreParaGastar !== null ? (
            <>
              <div className={estilos.topoDoPrincipal}>
                <h2 className={estilos.rotuloDoNumero}>Livre para gastar até {formatarData(fimDoPeriodo, 'diaMes')}</h2>
                {alternarValores}
              </div>
              <p className={`${estilos.numero} ${p.livreParaGastar < 0 ? estilos.negativo : ''}`}>
                <Valor centavos={p.livreParaGastar} oculto={oculto} destaque />
              </p>
              <ContaDoLivre p={p} oculto={oculto} hoje={contexto.hoje} />
            </>
          ) : (
            <>
              <div className={estilos.topoDoPrincipal}>
                <h2 className={estilos.rotuloDoNumero}>
                  {p.momento === 'passado' ? `Saldo nas contas em ${formatarData(fimDoPeriodo, 'diaMes')}` : `Saldo previsto para ${formatarData(fimDoPeriodo, 'diaMes')}`}
                </h2>
                {alternarValores}
              </div>
              <p className={estilos.numero}>
                <Valor centavos={p.saldoDiario.at(-1)?.saldo ?? 0} oculto={oculto} destaque />
              </p>
              <p className={estilos.explicacao}>
                {p.momento === 'passado'
                  ? `Soma das contas do dia a dia no último dia de ${nomeDoMes}, sem investimentos e cartões.`
                  : `Saldo de hoje mais o que está previsto para entrar e sair até o fim de ${nomeDoMes}.`}
              </p>
            </>
          )}
          <GraficoDeSaldo
            pontos={p.saldoDiario}
            hoje={p.momento === 'atual' ? contexto.hoje : undefined}
            oculto={oculto}
            rotulo={`Saldo das contas dia a dia em ${formatarMes(mes)}`}
            legenda
            destaque={
              p.momento === 'atual' && p.projecao && !oculto
                ? {
                    data: p.projecao.menorSaldo.data,
                    saldo: p.projecao.menorSaldo.saldo,
                    rotulo: `Dia mais apertado: ${textoDoValor(p.projecao.menorSaldo.saldo)}`,
                  }
                : null
            }
          />
        </Secao>

        <Secao
          titulo="Vence em breve"
          rotuloId="vence-em-breve"
          descricao={
            aPagar > 0 && (
              <>
                <strong className={estilos.totalAPagar}>
                  <Valor centavos={aPagar} oculto={oculto} />
                </strong>{' '}
                a pagar em {DIAS_DOS_PROXIMOS} dias
              </>
            )
          }
          link={{ href: '/calendario', rotulo: 'Calendário' }}
          className={estilos.lateral}
        >
          {p.proximos === null ? (
            <Vazio icone={CalendarClock} titulo="Os próximos vencimentos aparecem no mês atual" link={{ href: '/painel', rotulo: 'Ir para o mês atual' }} />
          ) : proximos.length === 0 ? (
            <Vazio icone={CalendarClock} titulo={`Nada vence nos próximos ${DIAS_DOS_PROXIMOS} dias`} />
          ) : (
            <ul className={estilos.proximos}>
              {proximos.map((passo) => {
                const pagar = passo.tipo === 'fatura' && pagarFatura(passo.cartaoId, passo.fatura);
                const dias = diferencaEmDias(contexto.hoje, passo.data);
                return (
                  <li key={passo.id} className={pagar ? estilos.comPagar : undefined}>
                    <p className={estilos.oQue}>{nomeDoPasso(passo)}</p>
                    <p className={estilos.quando}>
                      {passo.emAtraso ? (
                        <Etiqueta tom="alerta">Atrasada</Etiqueta>
                      ) : (
                        <>
                          <time dateTime={passo.data}>{formatarData(passo.data, 'diaMes')}</time>
                          {' · '}
                          <span className={dias <= 1 ? estilos.proximo : undefined}>{prazo(passo.data, contexto.hoje)}</span>
                        </>
                      )}
                      {passo.certeza === 'previsto' && passo.tipo === 'fatura' && ' · inclui cobranças previstas'}
                    </p>
                    <Valor centavos={passo.valor} sinal="sempre" colorir oculto={oculto} className={estilos.valorDoPasso} />
                    {pagar ||
                      (passo.tipo !== 'fatura' && passo.certeza === 'previsto' && (
                        <div className={estilos.marcar}>
                          <AcaoComErro acao={alternarEfetivado} campos={{ id: passo.id, efetivado: 'sim' }}>
                            <Botao
                              type="submit"
                              variante="secundario"
                              pequeno
                              icone
                              aria-label={`Marcar ${passo.descricao} como ${passo.valor > 0 ? 'recebido' : 'pago'}`}
                              title={passo.valor > 0 ? 'Marcar como recebido' : 'Marcar como pago'}
                            >
                              <Check aria-hidden />
                            </Botao>
                          </AcaoComErro>
                        </div>
                      ))}
                  </li>
                );
              })}
            </ul>
          )}
          {foraDaLista > 0 && (
            <p className={estilos.foraDaLista}>
              Mais {foraDaLista} nos próximos {DIAS_DOS_PROXIMOS} dias, no calendário.
            </p>
          )}
        </Secao>

        <Secao titulo={`${capitalizar(nomeDoMes)} em números`} className={estilos.numeros}>
          <dl className={estilos.indicadores}>
            <div>
              <dt>Recebido</dt>
              <dd>
                <Valor centavos={p.receitas.recebidas} oculto={oculto} />
              </dd>
              {p.receitas.previstas > 0 && (
                <dd className={estilos.detalhe}>
                  <Valor centavos={p.receitas.previstas} oculto={oculto} /> a receber
                </dd>
              )}
            </div>
            <div>
              <dt>Gasto</dt>
              <dd>
                <Valor centavos={gastoTotal} oculto={oculto} />
              </dd>
              <dd className={estilos.detalhe}>{p.momento === 'atual' ? 'do dia 1º até hoje, ' : ''}pela data da compra, inclusive no cartão</dd>
            </div>
            <div>
              <dt>A pagar</dt>
              <dd>
                <Valor centavos={p.despesas.pendentes} oculto={oculto} />
              </dd>
              <dd className={estilos.detalhe}>contas pendentes do mês, fora as faturas</dd>
            </div>
            {comparacao !== null && (
              <div>
                <dt>Comparado ao mês passado</dt>
                {/* Seta e texto dizem o sentido; a cor só reforça. */}
                <dd className={`${estilos.comparacao} ${sentido > 0 ? estilos.subiu : sentido < 0 ? estilos.desceu : ''}`}>
                  {sentido > 0 && <ArrowUp aria-hidden />}
                  {sentido < 0 && <ArrowDown aria-hidden />}
                  {formatarPercentual(Math.abs(comparacao))}
                </dd>
                <dd className={estilos.detalhe}>
                  {sentido > 0 ? 'a mais' : sentido < 0 ? 'a menos' : 'o mesmo'} que de 1º a {formatarData(adicionarMeses(contexto.hoje, -1), 'diaMes')}
                  {!oculto && ` (${textoDoValor(p.gastoNoMesmoPontoDoMesAnterior ?? 0)})`}
                </dd>
              </div>
            )}
          </dl>
        </Secao>

        <Secao
          titulo="Gastos por categoria"
          rotuloId="gastos-por-categoria"
          descricao={p.momento === 'atual' ? 'Do dia 1º até hoje' : undefined}
          link={{ href: '/relatorios', rotulo: 'Relatórios' }}
          className={estilos.categorias}
        >
          {p.categorias.length === 0 ? (
            <Vazio icone={ChartBar} titulo={p.momento === 'futuro' ? `Nenhum gasto em ${nomeDoMes} ainda` : `Nenhum gasto registrado em ${nomeDoMes}`} />
          ) : (
            <ul className={estilos.listaDeCategorias}>
              {categoriasVisiveis.map((c) => (
                <li key={c.categoriaId}>
                  <span className={estilos.nomeDaCategoria}>
                    <PontoDeCor cor={c.cor} />
                    {c.nome}
                  </span>
                  <Valor centavos={c.total} oculto={oculto} />
                  {/* Com uma categoria só, a barra seria sempre cheia e não compararia nada. */}
                  {p.categorias.length > 1 && (
                    <div className={estilos.barra}>
                      <BarraDeProgresso proporcao={c.total / escalaDasCategorias} />
                    </div>
                  )}
                </li>
              ))}
              {outras.length > 0 && (
                <li>
                  {/* Ponto vazado: nenhuma cor de categoria real. */}
                  <span className={estilos.nomeDaCategoria}>
                    <span className={estilos.pontoDasOutras} aria-hidden />
                    Outras {outras.length} categorias
                  </span>
                  <Valor centavos={totalDasOutras} oculto={oculto} />
                  <div className={estilos.barra}>
                    <BarraDeProgresso proporcao={totalDasOutras / escalaDasCategorias} />
                  </div>
                </li>
              )}
            </ul>
          )}
        </Secao>

        <Secao
          titulo="Contas e cartões"
          rotuloId="contas-e-cartoes"
          descricao={p.momento === 'atual' ? undefined : 'Saldos e faturas de hoje'}
          link={{ href: '/contas', rotulo: 'Ver todas' }}
          className={estilos.contas}
        >
          <Lista rotulo="Contas do dia a dia">
            {contasDoDiaADia.map((c) => (
              <Linha
                key={c.id}
                href={`/contas/${c.id}`}
                inicio={<PontoDeCor cor={c.cor} />}
                titulo={c.nome}
                valor={<Valor centavos={c.saldo} oculto={oculto} className={c.saldo < 0 ? estilos.negativo : undefined} />}
              />
            ))}
          </Lista>
          <p className={estilos.total}>
            <span>Total nas contas</span>
            <Valor centavos={p.saldoEmContas} oculto={oculto} className={p.saldoEmContas < 0 ? estilos.negativo : undefined} />
          </p>
          {faturasPorCartao.length > 0 && (
            <ul className={estilos.cartoes} aria-label="Cartões de crédito">
              {faturasPorCartao.map(([cartaoId, [primeira, ...seguintes]]) => {
                const cartao = p.contas.find((c) => c.id === cartaoId);
                return (
                  primeira && (
                    <li key={cartaoId} className={estilos.cartao}>
                      <PontoDeCor cor={cartao?.cor ?? 'ardosia'} />
                      <div className={estilos.sobreOCartao}>
                        <Link href={`/cartoes/${cartaoId}?fatura=${primeira.fatura}` as never} className={estilos.alvo}>
                          {primeira.cartaoNome}
                        </Link>
                        <p>
                          <EtiquetaDaFatura situacao={primeira.situacao} /> {quandoDaFatura(primeira, contexto.hoje)}
                        </p>
                        {seguintes.map((f) => (
                          <p key={f.fatura} className={estilos.seguinte}>
                            {capitalizar(formatarMes(mesDaData(f.fatura), 'nomeDoMes'))}: <Valor centavos={f.saldo} oculto={oculto} />,{' '}
                            {quandoDaFatura(f, contexto.hoje)}
                          </p>
                        ))}
                      </div>
                      <Valor centavos={primeira.saldo} oculto={oculto} className={estilos.valorDoCartao} />
                      <LimiteUsado cartao={cartao} oculto={oculto} />
                    </li>
                  )
                );
              })}
            </ul>
          )}
        </Secao>
      </div>
    </div>
  );
}

/** A barra mede o limite do cartão inteiro, não a fatura: quanto mais cheia, menos sobra para comprar. */
function LimiteUsado({ cartao, oculto }: { cartao: Painel['contas'][number] | undefined; oculto: boolean }) {
  if (!cartao?.cartao) return null;
  const { limite } = cartao.cartao;
  const usado = cartao.limiteUtilizado / Math.max(limite, 1);
  return (
    <div className={estilos.limite}>
      <BarraDeProgresso
        tom="consumo"
        proporcao={usado}
        rotulo={`Limite usado do ${cartao.nome}`}
        texto={oculto ? undefined : `${textoDoValor(cartao.limiteUtilizado)} de ${textoDoValor(limite)}`}
      />
      <small>{formatarPercentual(usado)} do limite usado</small>
    </div>
  );
}
