import { type CSSProperties, Fragment, type ReactNode } from 'react';
import { marcasDoEixo } from '@/componentes/graficos/escala';
import { LeituraDoGrafico, type PontoDaLeitura } from '@/componentes/graficos/leitura-do-grafico';
import { Chave, EixoDeValores, Grade, type ItemDaLegenda, Legenda, semValores } from '@/componentes/graficos/plano';
import plano from '@/componentes/graficos/plano.module.css';
import { TabelaDeValores } from '@/componentes/lista';
import { Valor, textoDoValor } from '@/componentes/valor';
import { formatarMes } from '@/dominio/datas';
import { BARRA, estiloDoSegmento, resultadoCurto, segmentosDaColuna } from './geometria';
import estilos from './graficos.module.css';

export interface SerieMensal {
  nome: string;
  /** Valor CSS, como var(--entrada). */
  cor: string;
  /** Um valor por mês, na ordem dos meses; negativo desce do zero. */
  valores: number[];
  /** Nome na legenda, quando a cor não basta para separar a série das outras. Séries com a mesma legenda aparecem uma vez. */
  legenda?: string;
  /**
   * 'sempre' escreve o "+" quando o valor sobe do zero, na leitura e no resumo: a despesa de um mês em que
   * os estornos passaram dos gastos fica positiva e não pode ser lida como um gasto.
   */
  sinal?: 'sempre';
}

/** O mês que não terminou e o que dizer dele: "até hoje" no fluxo, "hoje" no patrimônio, "fatura aberta". */
export interface MesParcial {
  mes: string;
  nota: string;
  /**
   * Só estas séries ficam parciais no mês, com a nota junto do nome: a fatura aberta de um cartão, ao lado
   * da fechada de outro. Sem elas, o mês inteiro, com a nota no eixo e no título.
   */
  series?: number[];
}

const formatoDoEixo = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' });
const mesNoEixo = (mes: string) => formatoDoEixo.format(new Date(`${mes}-01T00:00:00Z`)).replace('.', '');
const somar = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const tituloDoMes = (mes: string, parcial?: MesParcial) => `${formatarMes(mes)}${mes === parcial?.mes && !parcial.series ? `, ${parcial.nota}` : ''}`;
const POUCOS_MESES = 'O gráfico aparece a partir de dois meses com registros.';

/**
 * O mês, com o ano abreviado em cada janeiro e no primeiro mês ("jan 27"); embaixo, só a nota do
 * mês que não terminou. Um dezembro inicial fica sem ano: o "jan" ao lado já diz, e com 12 meses não cabem os dois.
 */
function NomeDoMes({ meses, i, parcial }: { meses: string[]; i: number; parcial?: MesParcial }) {
  const mes = meses[i]!;
  const comAno = mes.endsWith('-01') || (i === 0 && !meses[1]?.endsWith('-01'));
  return (
    <>
      {comAno ? `${mesNoEixo(mes)} ${mes.slice(2, 4)}` : mesNoEixo(mes)}
      {mes === parcial?.mes && !parcial.series && <small>{parcial.nota}</small>}
    </>
  );
}

/**
 * Colunas por mês: as séries positivas sobem do zero e as negativas descem, uma coluna por mês. Debaixo
 * do eixo dos meses, a linha de resultado com a soma de cada mês em reais inteiros, como num extrato
 * ("Sobrou", "Total", "Líquido"). Com `linha`, a soma é também desenhada como linha sobre as colunas:
 * valores de estoque, como o patrimônio, que não têm total no período e cujo mês atual é a posição de
 * hoje (ponto vazado). Sem ela, o mês que não terminou fica claro e com contorno. A faixa de cada mês
 * tem teto (--grafico-faixa) e a barra também (--grafico-barra); com poucos meses, a legenda vai para o
 * lado. Abaixo de 480 px de gráfico, com mais de seis meses, vira uma linha por mês. A leitura por mês
 * fica por cima e a tabela equivalente vem em `children`.
 */
export function GraficoDeColunas({
  rotulo,
  meses,
  series,
  resultado,
  linha,
  parcial,
  oculto,
  extras,
  children,
}: {
  rotulo: string;
  meses: string[];
  series: SerieMensal[];
  /** Nome da soma do mês na linha de resultado e na leitura; 'sempre' escreve o "+" no positivo. */
  resultado: { nome: string; sinal?: 'sempre' };
  /** A soma de cada mês desenhada como linha, com este nome na legenda. */
  linha?: { nome: string };
  parcial?: MesParcial;
  oculto: boolean;
  /** Itens do resumo depois dos totais das séries, em pares dt/dd. */
  extras?: ReactNode;
  children: ReactNode;
}) {
  const doMes = (i: number) => series.map((s) => s.valores[i] ?? 0);
  const somas = meses.map((_, i) => somar(doMes(i)));
  const positivos = (v: number[]) => somar(v.filter((n) => n > 0));
  const negativos = (v: number[]) => somar(v.filter((n) => n < 0));
  const extremos = meses.flatMap((_, i) => [negativos(doMes(i)), positivos(doMes(i))]);
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...extremos), Math.max(...extremos));
  const altura = (valor: number) => ((valor - inicio) / (fim - inicio)) * 100;
  const topo = (valor: number) => 100 - altura(valor);
  const x = (i: number) => ((i + 0.5) / meses.length) * 100;
  const maiorLado = Math.max(1, ...meses.flatMap((_, i) => [positivos(doMes(i)), -negativos(doMes(i))]));
  const temNegativos = extremos.some((v) => v < 0);
  const mesParcial = linha || !parcial || !meses.includes(parcial.mes) ? null : parcial.mes;
  const parcialNa = (serie: number, i: number) => meses[i] === mesParcial && (parcial!.series?.includes(serie) ?? true);
  // Na leitura, a ordem do desenho no mês: de cima para baixo, os positivos do último ao primeiro, depois
  // os outros na ordem da pilha, que desce do zero.
  const ordem = (i: number) => {
    const v = doMes(i);
    return [...[...series.keys()].filter((k) => v[k]! > 0).reverse(), ...[...series.keys()].filter((k) => v[k]! <= 0)];
  };
  // A linha de resultado precisa de uns 48 px por mês; com a calha e o vão (60 px), este é o gráfico
  // mínimo em que ela cabe. Três meses cabem no gráfico da tela de 320 px (236 px).
  const larguraDoResultado = meses.length <= 3 ? 'sempre' : meses.length === 4 ? '260' : meses.length <= 6 ? '360' : '640';
  const linhaDasSomas = somas.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${topo(v)}`).join('');

  const leitura: PontoDaLeitura[] = meses.map((mes, i) => ({
    x: x(i),
    titulo: tituloDoMes(mes, parcial),
    series: ordem(i).map((k) => ({
      nome: parcial?.series && parcialNa(k, i) ? `${series[k]!.nome}, ${parcial.nota}` : series[k]!.nome,
      valor: doMes(i)[k]!,
      amostra: 'bloco' as const,
      cor: series[k]!.cor,
      posicao: k,
      sinal: series[k]!.sinal,
    })),
    detalhes: [{ nome: resultado.nome, valor: somas[i]!, sinal: resultado.sinal }],
  }));

  const itensSemValor: ItemDaLegenda[] = [
    ...(linha ? [...new Set(series.map((s) => s.legenda ?? s.nome))].map((nome) => ({ nome, amostra: 'bloco' as const, cor: series.find((s) => (s.legenda ?? s.nome) === nome)!.cor })) : []),
    ...(linha ? [{ nome: linha.nome, amostra: 'linha' as const, cor: 'var(--marca)' }] : []),
    ...(!mesParcial
      ? []
      : parcial!.series
        ? parcial!.series.map((k) => ({ nome: `${series[k]!.nome}, ${parcial!.nota}`, amostra: 'parcial' as const, cor: series[k]!.cor }))
        : [{ nome: `${mesNoEixo(mesParcial).replace(/^./, (c) => c.toUpperCase())}, ${parcial!.nota}`, amostra: 'parcial' as const, cor: 'var(--texto-secundario)' }]),
  ];
  const resumo = oculto || meses.length === 0 ? '' : ` Em ${tituloDoMes(meses.at(-1)!, parcial)}, ${resultado.nome.toLowerCase()}: ${textoDoValor(somas.at(-1)!, 'BRL', resultado.sinal)}.`;

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{`${rotulo}.${resumo}`}</figcaption>
      <div className={estilos.corpo} style={{ '--meses': meses.length } as CSSProperties} data-lateral={meses.length <= 4 ? '4' : meses.length <= 6 ? '6' : undefined}>
        <div className={estilos.legenda}>
          {!linha && (
            <dl className={estilos.resumo}>
              {series.map((s, i) => (
                // Dois cartões podem ter o mesmo nome.
                <div key={`${i}-${s.nome}`}>
                  <dt>
                    <Chave amostra="bloco" cor={s.cor} serie={i} />
                    {s.nome}
                  </dt>
                  <dd>
                    <Valor centavos={somar(s.valores)} sinal={s.sinal} oculto={oculto} />
                  </dd>
                </div>
              ))}
              {extras}
            </dl>
          )}
          <Legenda itens={itensSemValor} />
        </div>
        {meses.length < 2 ? (
          <p className={estilos.poucos}>{POUCOS_MESES}</p>
        ) : (
          <>
            <div className={meses.length > 6 ? estilos.largo : undefined}>
              <div className={`${plano.area} ${estilos.areaDasColunas}`} data-resultado={larguraDoResultado}>
                {!oculto && <EixoDeValores marcas={marcas} y={topo} />}
                <div className={plano.plano} aria-hidden>
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
                    {/* Abaixo do zero é despesa ou dívida: a faixa de alerta só quando a linha do líquido fica negativa. */}
                    <Grade marcas={marcas} y={topo} alerta={!!linha && somas.some((v) => v < 0)} />
                  </svg>
                  <div className={estilos.colunas}>
                    {meses.map((mes, i) => (
                      <div key={mes} className={estilos.grupo} style={{ '--mes': i } as CSSProperties}>
                        {segmentosDaColuna(doMes(i), altura).map((s) => (
                          <span
                            key={s.serie}
                            className={estilos.barra}
                            data-parcial={parcialNa(s.serie, i) || undefined}
                            data-ponta={s.ponta ?? undefined}
                            data-negativo={doMes(i)[s.serie]! < 0 || undefined}
                            data-serie={s.serie % 3}
                            style={{ ...estiloDoSegmento(s), '--cor': series[s.serie]!.cor } as CSSProperties}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  {linha && (
                    <>
                      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
                        {/* O contorno da superfície separa a linha das colunas cinza que ela cruza. */}
                        <path d={linhaDasSomas} className={estilos.halo} vectorEffect="non-scaling-stroke" />
                        <path d={linhaDasSomas} className={estilos.linha} vectorEffect="non-scaling-stroke" />
                      </svg>
                      {meses.map((mes, i) => (
                        <span
                          key={mes}
                          className={estilos.ponto}
                          data-parcial={mes === parcial?.mes || undefined}
                          style={{ '--x': `${x(i)}%`, '--y': `${topo(somas[i]!)}%` } as CSSProperties}
                        />
                      ))}
                    </>
                  )}
                </div>
                <LeituraDoGrafico pontos={oculto ? semValores(leitura) : leitura} rotulo={rotulo} forma="colunas" unidade="mês" salto={3} larguraDaMarca={BARRA} oculto={oculto} />
                <div className={`${plano.eixoDoTempo} ${estilos.eixoDosMeses}`} aria-hidden>
                  {meses.map((mes, i) => (
                    // Mais de seis meses: um sim e outro não no gráfico estreito, sempre com o atual.
                    <span key={mes} data-alterna={(meses.length > 6 && (meses.length - 1 - i) % 2 === 1 && mes !== parcial?.mes) || undefined}>
                      <NomeDoMes meses={meses} i={i} parcial={parcial} />
                    </span>
                  ))}
                </div>
                <span className={estilos.nomeDoResultado} aria-hidden>
                  {resultado.nome}
                </span>
                <div className={estilos.resultado} aria-hidden>
                  {somas.map((v, i) => (
                    <span key={meses[i]}>{resultadoCurto(v, resultado.sinal ?? 'negativo', oculto)}</span>
                  ))}
                </div>
              </div>
            </div>
            {meses.length > 6 && (
              // Contêiner estreito: uma linha por mês, com as barras deitadas e a soma escrita à direita.
              <ol className={estilos.porMes} aria-hidden>
                {meses.map((mes, i) => {
                  const v = doMes(i);
                  const pilha = (sentido: 1 | -1) => (
                    <span className={estilos.pilhaDeitada} style={{ width: `${(Math.abs(sentido > 0 ? positivos(v) : negativos(v)) / maiorLado) * 100}%` }}>
                      {v.map((n, k) => Math.sign(n) === sentido && <span key={k} data-serie={k % 3} style={{ flexGrow: Math.abs(n), '--cor': series[k]!.cor } as CSSProperties} />)}
                    </span>
                  );
                  return (
                    <li key={mes}>
                      <span className={estilos.nomeDoMes}>
                        <NomeDoMes meses={meses} i={i} parcial={parcial} />
                      </span>
                      <span className={estilos.barrasDeitadas}>
                        {pilha(1)}
                        {temNegativos && pilha(-1)}
                      </span>
                      <span className={estilos.valoresDoMes}>
                        <Valor centavos={somas[i]!} sinal={resultado.sinal} oculto={oculto} />
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
      </div>
      <details className={plano.detalhes}>
        <summary>Ver os valores em tabela</summary>
        {children}
      </details>
    </figure>
  );
}

/** Tabela de valores por mês: a equivalente acessível dos gráficos. */
export function TabelaPorMes({
  titulo,
  colunas,
  linhas,
  oculto,
  mesAtual,
  notaDoMesAtual = 'até hoje',
}: {
  titulo: string;
  colunas: { nome: string; sinal?: 'sempre' }[];
  /** `notas`: entre parênteses depois do valor da coluna, como "aberta" na fatura de um cartão. */
  linhas: { mes: string; valores: number[]; notas?: (string | undefined)[] }[];
  oculto: boolean;
  mesAtual: string;
  /** null: o mês atual já vem completo, como a fatura com as cobranças previstas. */
  notaDoMesAtual?: string | null;
}) {
  return (
    <TabelaDeValores
      legenda={titulo}
      colunas={['Mês', ...colunas.map((c) => c.nome)]}
      linhas={linhas.map(({ mes, valores, notas }) => ({
        chave: mes,
        // Rótulo curto: no celular, a coluna fixa do mês não pode tomar a largura dos valores.
        titulo: `${mesNoEixo(mes)} ${mes.slice(0, 4)}${mes === mesAtual && notaDoMesAtual ? `, ${notaDoMesAtual}` : ''}`,
        valores: colunas.map((c, i) => (
          <Fragment key={`${i}-${c.nome}`}>
            <Valor centavos={valores[i] ?? 0} sinal={c.sinal} oculto={oculto} />
            {notas?.[i] && ` (${notas[i]})`}
          </Fragment>
        )),
      }))}
    />
  );
}
