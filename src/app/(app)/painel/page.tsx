import { CalendarClock, Check, Eye, EyeOff, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BarraDeProgresso, CabecalhoDaPagina, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { GraficoDeSaldo } from '@/componentes/graficos/grafico-de-saldo';
import { Valor, textoDoValor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarDias, ehMesValido, fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { obterPainel, type Painel } from '@/servidor/casos-de-uso/painel';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { alternarValoresOcultos } from '../acoes-da-sessao';
import { marcarComoEfetivado } from '../lancamentos/acoes-rapidas';
import estilos from './painel.module.css';

export const metadata: Metadata = { title: 'Painel' };

function explicacaoDoLivre(p: Painel, oculto: boolean): string {
  const projecao = p.projecao!;
  const v = (c: number) => (oculto ? 'valores ocultos' : textoDoValor(c));
  const fim = formatarData(fimDoMes(primeiroDiaDoMes(p.mes)), 'diaMes');
  const reserva = p.reservado > 0 ? ` e mantém ${v(p.reservado)} reservados em metas` : '';
  if (oculto) return `Considera o saldo de hoje, o que entra e o que vence até ${fim}${p.reservado > 0 ? ' e as reservas em metas' : ''}.`;
  if ((p.livreParaGastar ?? 0) >= 0) {
    return `Considera ${v(p.saldoEmContas)} nas contas hoje, ${v(projecao.entradas)} a receber e ${v(projecao.saidas)} a pagar até ${fim}${reserva}. O dia mais apertado é ${formatarData(projecao.menorSaldo.data, 'diaMes')}, com ${v(projecao.menorSaldo.saldo)}.`;
  }
  if (projecao.primeiroDiaNegativo) {
    return `As contas até ${fim} passam do que entra antes delas. O saldo fica negativo em ${formatarData(projecao.primeiroDiaNegativo, 'diaMes')}.`;
  }
  return `O saldo não fica negativo, mas para pagar tudo até ${fim} será preciso usar parte dos ${v(p.reservado)} reservados em metas.`;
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
    <CabecalhoDaPagina
      titulo={<NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/painel" titulo />}
      acoes={
        <form action={alternarValoresOcultos}>
          <Botao type="submit" variante="secundario" pequeno aria-pressed={oculto}>
            {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
            {oculto ? 'Mostrar valores' : 'Ocultar valores'}
          </Botao>
        </form>
      }
    />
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

  const limiteProximos = adicionarDias(contexto.hoje, 10);
  const proximos =
    p.projecao?.passos.filter((passo) => passo.data <= limiteProximos && (passo.emAtraso || passo.data >= contexto.hoje)).slice(0, 7) ?? [];
  const contasDoDiaADia = p.contas.filter((c) => ehContaDoDiaADia(c.tipo));
  const maiorCategoria = Math.max(...p.categorias.map((c) => c.total), 1);
  const gastoTotal = p.despesas.pagas;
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
              <p className={estilos.rotuloDoNumero}>Livre para gastar até {formatarData(fimDoPeriodo, 'diaMes')}</p>
              <p className={`${estilos.numero} ${p.livreParaGastar < 0 ? estilos.negativo : ''}`}>
                <Valor centavos={p.livreParaGastar} oculto={oculto} />
              </p>
              <p className={estilos.explicacao}>{explicacaoDoLivre(p, oculto)}</p>
            </>
          ) : (
            <>
              <p className={estilos.rotuloDoNumero}>
                {p.momento === 'passado' ? `Saldo nas contas em ${formatarData(fimDoPeriodo, 'diaMes')}` : `Saldo previsto para ${formatarData(fimDoPeriodo, 'diaMes')}`}
              </p>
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
          <ul className={estilos.legenda} aria-label="Legenda do gráfico">
            {p.momento !== 'futuro' && <li className={estilos.legendaRealizado}>Realizado</li>}
            {p.momento !== 'passado' && <li className={estilos.legendaPrevisto}>Previsto</li>}
          </ul>
        </Secao>

        <Secao titulo="Próximos dias" link={{ href: '/calendario', rotulo: 'Calendário' }} className={estilos.lateral}>
          {proximos.length === 0 ? (
            <Vazio icone={CalendarClock} titulo="Nada previsto para os próximos 10 dias" />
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
                  {passo.tipo === 'fatura' && passo.cartaoId ? (
                    <Link className={estilos.acao} href={`/cartoes/${passo.cartaoId}?fatura=${passo.fatura}` as never}>
                      Pagar
                    </Link>
                  ) : !passo.id.startsWith('fatura:') && passo.certeza === 'previsto' ? (
                    <form action={marcarComoEfetivado}>
                      <input type="hidden" name="id" value={passo.id} />
                      <button type="submit" className={estilos.acao} aria-label={`${passo.valor > 0 ? 'Recebi' : 'Paguei'}: ${passo.descricao}`}>
                        <Check aria-hidden />
                        {passo.valor > 0 ? 'Recebi' : 'Paguei'}
                      </button>
                    </form>
                  ) : (
                    <span />
                  )}
                </li>
              ))}
            </ul>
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
              <dd className={estilos.detalhe}>pela data da compra, inclusive no cartão</dd>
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
                <dt>Comparado ao mesmo ponto do mês passado</dt>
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
              {p.categorias.slice(0, 6).map((c) => (
                <li key={c.categoriaId}>
                  <span className={estilos.nomeDaCategoria}>
                    <PontoDeCor cor={c.cor} />
                    {c.nome}
                  </span>
                  <Valor centavos={c.total} oculto={oculto} />
                  <span className={estilos.barra} style={{ '--largura': `${(c.total / maiorCategoria) * 100}%`, '--cor': `var(--cat-${c.cor})` } as CSSProperties} aria-hidden />
                </li>
              ))}
            </ul>
          )}
        </Secao>

        <Secao titulo="Contas e cartões" link={{ href: '/contas', rotulo: 'Ver todas' }} className={estilos.contas}>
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
              {p.faturas.map((f) => (
                <li key={`${f.cartaoId}-${f.fatura}`}>
                  <div>
                    <Link href={`/cartoes/${f.cartaoId}?fatura=${f.fatura}` as never}>{f.cartaoNome}</Link>
                    <small>
                      {f.situacao === 'aberta' ? 'aberta' : f.situacao === 'vencida' ? 'vencida' : 'fechada'}, vence {formatarData(f.vencimento, 'diaMes')}
                    </small>
                  </div>
                  <Valor centavos={f.saldo} oculto={oculto} />
                  {f.cartaoId && (
                    <BarraDeProgresso
                      proporcao={(p.contas.find((c) => c.id === f.cartaoId)?.limiteUtilizado ?? 0) / Math.max(p.contas.find((c) => c.id === f.cartaoId)?.cartao?.limite ?? 1, 1)}
                      rotulo={`Limite usado do ${f.cartaoNome}`}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Secao>
      </div>
    </>
  );
}
