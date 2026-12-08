import { CalendarClock, ChevronDown, CreditCard, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { Aviso, CabecalhoDaPagina, EscolhaPorLink, Etiqueta, Secao, Vazio } from '@/componentes/basicos';
import plano from '@/componentes/graficos/plano.module.css';
import { textoDoValor, Valor } from '@/componentes/valor';
import { faturaAtual } from '@/dominio/cartao';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { fimDoMes, formatarData, formatarDataCurta, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { projetarSaldo, resumirPorMes } from '@/dominio/projecao';
import type { RecorrenciaSimulada } from '@/dominio/simulacao';
import { listarFaturas } from '@/servidor/casos-de-uso/cartoes';
import { dadosDaProjecao } from '@/servidor/casos-de-uso/projecao';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { capitalizar } from '../texto';
import { GraficoDaProjecao, RotuloDoMes } from './grafico-da-projecao';
import { emQuando, type FaturaDoCartao } from './hipoteses';
import { fimDoHorizonte, HORIZONTES, lerHorizonte } from './horizonte';
import estilos from './projecao.module.css';
import { Simulador } from './simulador';

export const metadata: Metadata = { title: 'Projeção' };

export default async function PaginaDaProjecao({ searchParams }: { searchParams: Promise<{ horizonte?: string | string[] }> }) {
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const horizonte = lerHorizonte((await searchParams).horizonte);
  const ate = fimDoHorizonte(hoje, horizonte.meses);

  const { entrada, contas, cartoes, series, faturas } = await noEscopoDoUsuario(async (escopo) => {
    const dados = await dadosDaProjecao(escopo, ate);
    const faturas: FaturaDoCartao[] = [];
    for (const c of dados.cartoes) {
      for (const f of await listarFaturas(escopo, c.id, { desde: faturaAtual(c.ciclo, escopo.hoje) })) {
        faturas.push({ cartaoId: c.id, fatura: f.fatura, total: f.total });
      }
    }
    return { ...dados, series: await listarRecorrencias(escopo), faturas };
  });

  // Ocultar valores fica na barra lateral e na folha do celular, como nas outras telas.
  const cabecalho = <CabecalhoDaPagina titulo="Projeção" descricao={`Quanto você vai ter nas contas, dia a dia, de hoje até ${formatarData(ate, 'extensa')}.`} />;

  if (contas.length === 0) {
    return (
      <>
        {cabecalho}
        <Secao>
          <Vazio icone={Wallet} titulo="Nenhuma conta cadastrada" nivel={2} link={{ href: '/contas/nova', rotulo: 'Adicionar conta' }}>
            Cadastre a conta onde seu dinheiro fica, com o saldo de hoje. A projeção parte dela.
          </Vazio>
        </Secao>
      </>
    );
  }

  // Séries ativas de contas que entram na projeção: uma série num investimento não mexe no caixa.
  const recorrencias = series.flatMap((s): RecorrenciaSimulada[] => {
    const conta = contas.find((c) => c.id === s.conta.id);
    if (s.situacao !== 'ativa' || !conta || (!conta.cartao && !ehContaDoDiaADia(conta.tipo))) return [];
    const { id, descricao, valor, tipo, inicio, frequencia, fim, diaPreferido } = s;
    return [{ id, descricao, valor, tipo, inicio, frequencia, fim, diaPreferido, cartao: cartoes.find((c) => c.id === conta.id) }];
  });

  const projecao = projetarSaldo(entrada, ate);
  const meses = resumirPorMes(projecao);
  const porMes = Map.groupBy(projecao.passos, (p) => mesDaData(p.data));
  const dataOriginal = new Map(entrada.movimentos.map((m) => [m.id, m.data]));
  const menor = projecao.menorSaldo;
  const quando = (data: string) => (data === hoje ? 'hoje' : formatarDataCurta(data, hoje));
  const ultimoDia = formatarDataCurta(ate, hoje);
  // No fim do mês a tabela teria uma linha só, repetindo o número em destaque.
  const comTabela = meses.length > 1;

  return (
    // Na troca de período, os gráficos esmaecem enquanto a projeção nova não chega.
    <div className={plano.trocaDePeriodo}>
      {cabecalho}
      <EscolhaPorLink rotulo="Período da projeção" opcoes={HORIZONTES.map((h) => ({ href: h.href, rotulo: h.rotulo, atual: h === horizonte }))} />

      <div className={estilos.grade}>
        <Secao className={`${estilos.principal} ${comTabela ? '' : estilos.sozinho}`}>
          <h2 className={estilos.rotuloDoNumero}>Saldo previsto em {formatarData(ate, 'extensa')}</h2>
          <p className={`${estilos.numero} ${projecao.saldoFinal < 0 ? estilos.negativo : ''}`}>
            <Valor centavos={projecao.saldoFinal} oculto={oculto} destaque />
          </p>
          <p className={estilos.explicacao}>
            {oculto ? 'Começa com o saldo de hoje' : `Começa com ${textoDoValor(entrada.saldoAtual)}, o saldo de hoje,`} nas contas do dia a dia (sem
            investimentos) e soma o que entra e sai até {ultimoDia}.
          </p>
          <p className={estilos.nota}>
            <CreditCard aria-hidden />
            Compras no cartão entram pela fatura, no dia do vencimento.
          </p>
          {/* "Daqui até…" separa estes totais do "No mês inteiro" do Calendário, que conta também o que já passou. */}
          <p className={estilos.periodo}>Daqui até {ultimoDia}</p>
          <dl className={estilos.indicadores}>
            <div>
              <dt>A receber</dt>
              <dd>
                <Valor centavos={projecao.entradas} sinal="sempre" colorir oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>A pagar</dt>
              <dd>
                <Valor centavos={-projecao.saidas} oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>Dia mais apertado</dt>
              <dd className={menor.saldo < 0 ? estilos.negativo : undefined}>
                <Valor centavos={menor.saldo} oculto={oculto} />
              </dd>
              <dd className={estilos.detalhe}>{emQuando(menor.data, hoje)}</dd>
            </div>
          </dl>
          {projecao.primeiroDiaNegativo && (
            <Aviso tom="alerta" titulo={`O saldo fica negativo pela primeira vez ${emQuando(projecao.primeiroDiaNegativo, hoje)}`}>
              <p>
                {!oculto && `No dia mais apertado, ${quando(menor.data)}, faltam ${textoDoValor(-menor.saldo)}. `}
                Use o simulador abaixo para testar o que muda.
              </p>
            </Aviso>
          )}
          {/* Sem nada previsto, o gráfico seria uma linha reta no saldo de hoje; a lista abaixo diz o porquê. */}
          {projecao.passos.length > 0 && (
            <div className={estilos.grafico}>
              <GraficoDaProjecao
                hoje={hoje}
                ate={ate}
                series={[{ nome: 'Previsto', pontos: projecao.fimDoDia, estilo: 'previsto' }]}
                fimDosMeses={meses.map((m) => ({ data: fimDoMes(primeiroDiaDoMes(m.mes)), saldo: m.saldoFinal }))}
                // Quando o dia mais apertado é hoje, o indicador logo acima já diz o valor e o gráfico marca "Hoje".
                destaque={oculto || menor.data === hoje ? null : { ...menor, rotulo: `Dia mais apertado: ${textoDoValor(menor.saldo)}` }}
                movimentos={projecao.passos}
                oculto={oculto}
                // O gráfico só marca o fim dos meses até 100 dias (DIAS_COM_FIM_DO_MES), ou seja, até 3 meses.
                descricao={`Saldo previsto no fim de cada dia, de hoje até ${ultimoDia}${horizonte.meses <= 3 ? ', com um ponto no fim de cada mês' : ''}. ${
                  comTabela ? 'Os valores estão na tabela "Saldo no fim de cada mês".' : 'O saldo depois de cada movimento está na lista "O que entra e o que sai".'
                }`}
              />
            </div>
          )}
        </Secao>

        {comTabela && (
          <Secao titulo="Saldo no fim de cada mês" rotuloId="titulo-dos-meses" className={estilos.meses}>
            <table className={estilos.tabela} aria-labelledby="titulo-dos-meses">
              <thead>
                <tr>
                  <th scope="col">Mês</th>
                  <th scope="col">Resultado</th>
                  <th scope="col">Saldo no fim</th>
                </tr>
              </thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m.mes}>
                    <th scope="row">
                      <RotuloDoMes mes={m.mes} />
                    </th>
                    <td>
                      <Valor centavos={m.entradas - m.saidas} sinal="sempre" oculto={oculto} />
                    </td>
                    <td className={m.saldoFinal < 0 ? estilos.negativo : undefined}>
                      <Valor centavos={m.saldoFinal} oculto={oculto} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={estilos.legendaDaTabela}>
              Resultado é o que entra menos o que sai no mês. {capitalizar(formatarMes(mesDaData(hoje), 'nomeDoMes'))} conta a partir de hoje.
            </p>
          </Secao>
        )}

        <div className={estilos.simulador}>
          <Simulador entrada={entrada} ate={ate} cartoes={cartoes} faturas={faturas} recorrencias={recorrencias} oculto={oculto} voltar={horizonte.href} />
        </div>

        <Secao titulo="O que entra e o que sai" rotuloId="titulo-da-lista" descricao="O que está em atraso conta como hoje." className={estilos.lista}>
          {projecao.passos.length === 0 ? (
            <Vazio
              icone={CalendarClock}
              titulo={`Nada previsto até ${ultimoDia}`}
              link={{ href: `/lancamentos/novo?voltar=${encodeURIComponent(horizonte.href)}`, rotulo: 'Novo lançamento' }}
            >
              Lançamentos com data futura e contas fixas entram aqui.
            </Vazio>
          ) : (
            meses.map((m, i) => {
              const passos = porMes.get(m.mes) ?? [];
              return (
                <details key={m.mes} open={i === 0} className={estilos.mes}>
                  <summary>
                    <span className={estilos.nomeDoMes}>{capitalizar(formatarMes(m.mes))}</span>
                    <span className={estilos.contagem}>{passos.length === 0 ? 'nada previsto' : passos.length === 1 ? '1 item' : `${passos.length} itens`}</span>
                    <ChevronDown aria-hidden />
                  </summary>
                  {passos.length > 0 && (
                    <ul className={estilos.itens}>
                      {passos.map((p) => (
                        <li key={p.id}>
                          {/* Sem o ano: o mês do grupo já diz qual é. */}
                          <span className={estilos.quando}>{p.data === hoje ? 'hoje' : formatarData(p.data, 'diaMes')}</span>
                          <div className={estilos.oQue}>
                            <span className={estilos.descricao}>{p.descricao}</span>
                            {p.emAtraso && (
                              <span className={estilos.marcas}>
                                <Etiqueta tom="alerta">Em atraso</Etiqueta>
                                <small>previsto para {formatarDataCurta(dataOriginal.get(p.id) ?? p.data, hoje)}</small>
                              </span>
                            )}
                            {p.tipo === 'fatura' && p.certeza === 'previsto' && (
                              <span className={estilos.marcas}>
                                <Etiqueta tom="previsto">Estimativa</Etiqueta>
                                <small>inclui cobranças agendadas</small>
                              </span>
                            )}
                          </div>
                          <div className={estilos.valores}>
                            <Valor centavos={p.valor} sinal="sempre" colorir oculto={oculto} />
                            <small>
                              saldo <Valor centavos={p.saldo} oculto={oculto} />
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              );
            })
          )}
        </Secao>
      </div>
    </div>
  );
}
