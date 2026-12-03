import { Check, ChevronDown, CircleAlert, CreditCard, Eye, EyeOff, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Aviso, CabecalhoDaPagina, Etiqueta, Secao, Vazio } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { textoDoValor, Valor } from '@/componentes/valor';
import { faturaAtual } from '@/dominio/cartao';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { projetarSaldo, resumirPorMes } from '@/dominio/projecao';
import type { RecorrenciaSimulada } from '@/dominio/simulacao';
import { listarFaturas } from '@/servidor/casos-de-uso/cartoes';
import { dadosDaProjecao } from '@/servidor/casos-de-uso/projecao';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { alternarValoresOcultos } from '../acoes-da-sessao';
import { GraficoDaProjecao, RotuloDoMes } from './grafico-da-projecao';
import type { FaturaDoCartao } from './hipoteses';
import { fimDoHorizonte, HORIZONTES, lerHorizonte } from './horizonte';
import estilos from './projecao.module.css';
import { Simulador } from './simulador';

export const metadata: Metadata = { title: 'Projeção' };

const capitalizar = (texto: string) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;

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

  const cabecalho = (
    <CabecalhoDaPagina
      titulo="Projeção"
      descricao={`Quanto você vai ter nas contas, dia a dia, de hoje até ${formatarData(ate, 'extensa')}.`}
      acoes={
        <form action={alternarValoresOcultos}>
          <Botao type="submit" variante="secundario" aria-pressed={oculto}>
            {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
            {oculto ? 'Mostrar valores' : 'Ocultar valores'}
          </Botao>
        </form>
      }
    />
  );

  if (contas.length === 0) {
    return (
      <>
        {cabecalho}
        <Secao>
          <Vazio icone={Wallet} titulo="Nenhuma conta cadastrada" acao={<LinkDeBotao href={'/contas/nova' as never}>Adicionar conta</LinkDeBotao>}>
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
    const { id, descricao, valor, tipo, inicio, frequencia, fim } = s;
    return [{ id, descricao, valor, tipo, inicio, frequencia, fim, cartao: cartoes.find((c) => c.id === conta.id) }];
  });

  const projecao = projetarSaldo(entrada, ate);
  const meses = resumirPorMes(projecao);
  const porMes = Map.groupBy(projecao.passos, (p) => mesDaData(p.data));
  const dataOriginal = new Map(entrada.movimentos.map((m) => [m.id, m.data]));
  const menor = projecao.menorSaldo;
  const quando = (data: string) => (data === hoje ? 'hoje' : formatarData(data, 'diaMes'));
  const ultimoDia = formatarData(ate, 'diaMes');

  return (
    <>
      {cabecalho}
      <nav aria-label="Período da projeção" className={estilos.horizontes}>
        <ul>
          {HORIZONTES.map((h) => (
            <li key={h.meses}>
              <Link href={h.href} aria-current={h === horizonte ? 'page' : undefined}>
                {h === horizonte && <Check aria-hidden />}
                {h.rotulo}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className={estilos.grade}>
        <Secao className={estilos.principal}>
          <h2 className={estilos.rotuloDoNumero}>Saldo previsto em {formatarData(ate, 'extensa')}</h2>
          <p className={`${estilos.numero} ${projecao.saldoFinal < 0 ? estilos.negativo : ''}`}>
            <Valor centavos={projecao.saldoFinal} oculto={oculto} />
          </p>
          <p className={estilos.explicacao}>
            {oculto ? 'Parte do saldo de hoje' : `Parte de ${textoDoValor(entrada.saldoAtual)}, o saldo de hoje`} nas contas do dia a dia, sem investimentos, e
            soma o que entra e sai até {ultimoDia}.
          </p>
          <p className={estilos.nota}>
            <CreditCard aria-hidden />
            Compras no cartão entram pela fatura, no dia do vencimento.
          </p>
          <dl className={estilos.indicadores}>
            <div>
              <dt>Entra</dt>
              <dd>
                <Valor centavos={projecao.entradas} sinal="sempre" oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>Sai</dt>
              <dd>
                <Valor centavos={-projecao.saidas} oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>Menor saldo</dt>
              <dd className={menor.saldo < 0 ? estilos.negativo : undefined}>
                <Valor centavos={menor.saldo} oculto={oculto} />
              </dd>
              <dd className={estilos.detalhe}>{menor.data === hoje ? 'hoje' : `em ${quando(menor.data)}`}</dd>
            </div>
          </dl>
          {projecao.primeiroDiaNegativo && (
            <Aviso tom="alerta" titulo={`O saldo fica negativo a partir de ${quando(projecao.primeiroDiaNegativo)}`}>
              <p>
                {!oculto && `No dia mais apertado, ${quando(menor.data)}, faltam ${textoDoValor(-menor.saldo)}. `}
                Use o simulador abaixo para testar o que muda.
              </p>
            </Aviso>
          )}
          <div className={estilos.grafico}>
            <GraficoDaProjecao
              hoje={hoje}
              ate={ate}
              series={[{ nome: 'Previsto', pontos: projecao.fimDoDia, estilo: 'previsto' }]}
              fimDosMeses={meses.map((m) => ({ data: fimDoMes(primeiroDiaDoMes(m.mes)), saldo: m.saldoFinal }))}
              destaque={oculto ? null : { ...menor, rotulo: `Menor saldo: ${textoDoValor(menor.saldo)}` }}
              oculto={oculto}
              descricao={`Saldo previsto no fim de cada dia, de hoje até ${ultimoDia}, com um ponto no fim de cada mês. Os valores estão na tabela "Saldo no fim de cada mês".`}
            />
          </div>
        </Secao>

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

        <div className={estilos.simulador}>
          <Simulador entrada={entrada} ate={ate} cartoes={cartoes} faturas={faturas} recorrencias={recorrencias} oculto={oculto} voltar={horizonte.href} />
        </div>

        <Secao titulo="O que entra e o que sai" rotuloId="titulo-da-lista" descricao="O que está atrasado conta como hoje." className={estilos.lista}>
          {projecao.passos.length === 0 ? (
            <p className={estilos.semDados}>Nada previsto até {ultimoDia}.</p>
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
                          <span className={estilos.quando}>{quando(p.data)}</span>
                          <div className={estilos.oQue}>
                            <span className={estilos.descricao}>{p.descricao}</span>
                            {p.emAtraso && (
                              <span className={estilos.marcas}>
                                <Etiqueta tom="alerta" icone={CircleAlert}>
                                  Em atraso
                                </Etiqueta>
                                <small>previsto para {formatarData(dataOriginal.get(p.id) ?? p.data)}</small>
                              </span>
                            )}
                            {p.tipo === 'fatura' && p.certeza === 'previsto' && (
                              <span className={estilos.marcas}>
                                <Etiqueta tom="previsto">Estimativa</Etiqueta>
                                <small>inclui cobranças previstas</small>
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
    </>
  );
}
