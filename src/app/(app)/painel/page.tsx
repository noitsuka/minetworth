import { CalendarClock, Eye, EyeOff, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BarraDeProgresso, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { GraficoDeSaldo } from '@/componentes/graficos/grafico-de-saldo';
import { Valor, textoDoValor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { ehMesValido, fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { DIAS_DOS_PROXIMOS, obterPainel, type Painel } from '@/servidor/casos-de-uso/painel';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { alternarValoresOcultos } from '../acoes-da-sessao';
import { PagarFatura } from '../cartoes/[id]/pagar-fatura';
import { contasParaPagar, EtiquetaDaFatura, quandoDaFatura } from '../cartoes/fatura';
import { AcaoComErro } from '../lancamentos/acao-com-erro';
import { alternarEfetivado } from '../lancamentos/acoes-rapidas';
import estilos from './painel.module.css';

export const metadata: Metadata = { title: 'Painel' };

/** A conta que dá o número, com os mesmos valores: livre = saldo do dia mais apertado − reservado. */
function explicacaoDoLivre(p: Painel, oculto: boolean, hoje: string): string {
  const projecao = p.projecao!;
  const fim = formatarData(fimDoMes(primeiroDiaDoMes(p.mes)), 'diaMes');
  if (oculto) return `É o saldo do dia mais apertado até ${fim}${p.reservado > 0 ? ', menos o que está reservado em metas' : ''}.`;
  const { data, saldo } = projecao.menorSaldo;
  const dia = data === hoje ? 'hoje' : formatarData(data, 'diaMes');
  const conta = `É o saldo do dia mais apertado até ${fim} (${dia}, ${textoDoValor(saldo)})${p.reservado > 0 ? ` menos ${textoDoValor(p.reservado)} reservados em metas` : ''}.`;
  if ((p.livreParaGastar ?? 0) >= 0) {
    return `${conta} Até lá entram ${textoDoValor(projecao.entradas)} e saem ${textoDoValor(projecao.saidas)}, entre contas e faturas.`;
  }
  if (projecao.primeiroDiaNegativo) {
    return `${conta} As contas passam do que entra antes delas, e o saldo fica negativo em ${formatarData(projecao.primeiroDiaNegativo, 'diaMes')}.`;
  }
  return `${conta} O saldo não fica negativo, mas para pagar tudo será preciso usar parte da reserva.`;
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
      <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/painel" titulo />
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
          <Vazio
            icone={Wallet}
            titulo="Nenhuma conta cadastrada"
            acao={<LinkDeBotao href="/contas/nova">Adicionar conta</LinkDeBotao>}
          >
            Cadastre a conta onde seu dinheiro fica, com o saldo de hoje. A partir dela o painel mostra quanto está livre até o fim do mês.
          </Vazio>
        </Secao>
      </>
    );
  }

  const proximos = p.proximos?.slice(0, 5) ?? [];
  const foraDaLista = (p.proximos?.length ?? 0) - proximos.length;
  const contasDoDiaADia = p.contas.filter((c) => ehContaDoDiaADia(c.tipo));
  const maiorCategoria = Math.max(...p.categorias.map((c) => c.total), 1);
  // Uma categoria só não vira "Outras": aparece pelo nome.
  const categoriasVisiveis = p.categorias.length > 7 ? p.categorias.slice(0, 6) : p.categorias;
  const outras = p.categorias.slice(categoriasVisiveis.length);
  const totalDasOutras = outras.reduce((total, c) => total + c.total, 0);
  const gastoTotal = p.despesas.pagas;
  // Como em /contas: só a fatura que já fechou e ainda tem saldo pode ser paga.
  const pagarFatura = (cartaoId: string | undefined, fatura: string | undefined) => {
    const f = p.faturas.find((g) => g.cartaoId === cartaoId && g.fatura === fatura && (g.situacao === 'fechada' || g.situacao === 'vencida') && g.saldo > 0);
    return (
      f && (
        <div className={estilos.acao}>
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

  return (
    <>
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
                <Valor centavos={p.livreParaGastar} oculto={oculto} />
              </p>
              <p className={estilos.explicacao}>{explicacaoDoLivre(p, oculto, contexto.hoje)}</p>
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
                <Valor centavos={p.saldoDiario.at(-1)?.saldo ?? 0} oculto={oculto} />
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
          {p.saldoDiario.length > 0 && (
            <ul className={estilos.legenda} aria-label="Legenda do gráfico">
              {p.momento !== 'futuro' && <li className={estilos.legendaRealizado}>Realizado</li>}
              {p.momento !== 'passado' && <li className={estilos.legendaPrevisto}>Previsto</li>}
            </ul>
          )}
        </Secao>

        <Secao titulo="Vence em breve" link={{ href: '/calendario', rotulo: 'Calendário' }} className={estilos.lateral}>
          {p.proximos === null ? (
            <Vazio
              icone={CalendarClock}
              titulo="Os próximos vencimentos aparecem no mês atual"
              acao={
                <LinkDeBotao href="/painel" variante="secundario" pequeno>
                  Ir para o mês atual
                </LinkDeBotao>
              }
            />
          ) : proximos.length === 0 ? (
            <Vazio icone={CalendarClock} titulo={`Nada vence nos próximos ${DIAS_DOS_PROXIMOS} dias`} />
          ) : (
            <ul className={estilos.proximos}>
              {proximos.map((passo) => (
                <li key={passo.id}>
                  <div className={estilos.quando}>
                    {passo.emAtraso ? <Etiqueta tom="alerta">Atrasada</Etiqueta> : <time dateTime={passo.data}>{formatarData(passo.data, 'diaMes')}</time>}
                  </div>
                  <div className={estilos.oQue}>
                    <span>{passo.descricao}</span>
                    {passo.certeza === 'previsto' && passo.tipo === 'fatura' && <small>inclui cobranças previstas</small>}
                  </div>
                  <Valor centavos={passo.valor} sinal="sempre" colorir oculto={oculto} />
                  {passo.tipo === 'fatura' ? (
                    pagarFatura(passo.cartaoId, passo.fatura)
                  ) : (
                    passo.certeza === 'previsto' && (
                      <div className={estilos.acao}>
                        <AcaoComErro acao={alternarEfetivado} campos={{ id: passo.id, efetivado: 'sim' }}>
                          <Botao type="submit" variante="secundario" pequeno>
                            {passo.valor > 0 ? 'Marcar como recebido' : 'Marcar como pago'}
                            <span className="so-leitor">: {passo.descricao}</span>
                          </Botao>
                        </AcaoComErro>
                      </div>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}
          {foraDaLista > 0 && (
            <p className={estilos.semDados}>
              Mais {foraDaLista} nos próximos {DIAS_DOS_PROXIMOS} dias. Veja todos no calendário.
            </p>
          )}
        </Secao>

        <Secao titulo={`${nomeDoMes[0]!.toUpperCase()}${nomeDoMes.slice(1)} em números`} className={estilos.numeros}>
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
                <dd className={comparacao > 0 ? estilos.subiu : estilos.desceu}>
                  {comparacao > 0 ? '+' : '−'}
                  {formatarPercentual(Math.abs(comparacao))}
                </dd>
                <dd className={estilos.detalhe}>
                  {oculto ? 'em gastos' : `${textoDoValor(p.gastoNoMesmoPontoDoMesAnterior ?? 0)} gastos até o mesmo dia`}
                </dd>
              </div>
            )}
          </dl>
        </Secao>

        <Secao
          titulo="Gastos por categoria"
          descricao={p.momento === 'atual' ? 'Do dia 1º até hoje' : undefined}
          link={{ href: '/relatorios', rotulo: 'Relatórios' }}
          className={estilos.categorias}
        >
          {p.categorias.length === 0 ? (
            <p className={estilos.semDados}>Nenhum gasto registrado neste mês.</p>
          ) : (
            <ul className={estilos.listaDeCategorias}>
              {categoriasVisiveis.map((c) => (
                <li key={c.categoriaId}>
                  <span className={estilos.nomeDaCategoria}>
                    <PontoDeCor cor={c.cor} />
                    {c.nome}
                  </span>
                  <Valor centavos={c.total} oculto={oculto} />
                  <span className={estilos.barra} style={{ '--largura': `${(c.total / maiorCategoria) * 100}%`, '--cor': `var(--cat-${c.cor})` } as CSSProperties} aria-hidden />
                </li>
              ))}
              {outras.length > 0 && (
                <li>
                  {/* Ponto vazado e barra neutra: nenhuma cor de categoria real. */}
                  <span className={estilos.nomeDaCategoria}>
                    <span className={estilos.pontoDasOutras} aria-hidden />
                    Outras {outras.length} categorias
                  </span>
                  <Valor centavos={totalDasOutras} oculto={oculto} />
                  <span
                    className={estilos.barra}
                    style={{ '--largura': `${Math.min(totalDasOutras / maiorCategoria, 1) * 100}%`, '--cor': 'var(--texto-terciario)' } as CSSProperties}
                    aria-hidden
                  />
                </li>
              )}
            </ul>
          )}
        </Secao>

        <Secao
          titulo="Contas e cartões"
          descricao={p.momento === 'atual' ? undefined : 'Saldos e faturas de hoje'}
          link={{ href: '/contas', rotulo: 'Ver todas' }}
          className={estilos.contas}
        >
          <ul className={estilos.listaDeContas}>
            {contasDoDiaADia.map((c) => (
              <li key={c.id}>
                <PontoDeCor cor={c.cor} />
                <Link href={`/contas/${c.id}` as never}>{c.nome}</Link>
                <Valor centavos={c.saldo} oculto={oculto} />
              </li>
            ))}
            <li className={estilos.total}>
              <span />
              <span>Total nas contas</span>
              <Valor centavos={p.saldoEmContas} oculto={oculto} />
            </li>
          </ul>
          {p.faturas.length > 0 && (
            <ul className={estilos.listaDeFaturas}>
              {p.faturas.map((f, i) => (
                <li key={`${f.cartaoId}-${f.fatura}`}>
                  <div>
                    <Link href={`/cartoes/${f.cartaoId}?fatura=${f.fatura}` as never}>{f.cartaoNome}</Link>
                    <small>
                      <EtiquetaDaFatura situacao={f.situacao} /> {quandoDaFatura(f, contexto.hoje)}
                    </small>
                  </div>
                  <Valor centavos={f.saldo} oculto={oculto} />
                  {p.faturas.findIndex((g) => g.cartaoId === f.cartaoId) === i && <LimiteUsado cartao={p.contas.find((c) => c.id === f.cartaoId)} />}
                </li>
              ))}
            </ul>
          )}
        </Secao>
      </div>
    </>
  );
}

/** Uma vez por cartão, na primeira fatura dele: a barra mede o limite do cartão inteiro, não a fatura. */
function LimiteUsado({ cartao }: { cartao: Painel['contas'][number] | undefined }) {
  if (!cartao?.cartao) return null;
  const usado = cartao.limiteUtilizado / Math.max(cartao.cartao.limite, 1);
  return (
    <div className={estilos.limite}>
      <BarraDeProgresso proporcao={usado} rotulo={`Limite usado do ${cartao.nome}`} />
      <small>{formatarPercentual(usado)} do limite do cartão usado</small>
    </div>
  );
}
