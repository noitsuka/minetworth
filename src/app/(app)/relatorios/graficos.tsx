import type { CSSProperties, ReactNode } from 'react';
import { marcasDoEixo } from '@/componentes/graficos/escala';
import { type DetalheNaLeitura, LeituraDoGrafico, type PontoDaLeitura } from '@/componentes/graficos/leitura-do-grafico';
import { Chave, EixoDeValores, Grade, semValores } from '@/componentes/graficos/plano';
import plano from '@/componentes/graficos/plano.module.css';
import { TabelaDeValores } from '@/componentes/lista';
import { Valor, textoDoValor } from '@/componentes/valor';
import { formatarMes } from '@/dominio/datas';
import { contornoAcimaDoZero, estiloDoSegmento, ladoDoRotuloFinal, larguraDaColuna, segmentosDaColuna } from './geometria';
import estilos from './graficos.module.css';

export interface SerieMensal {
  nome: string;
  /** Valor CSS, como var(--entrada). */
  cor: string;
  /** Um valor por mês, na ordem dos meses. */
  valores: number[];
}

/** O mês que ainda não terminou e o que dizer dele: "até hoje" no fluxo, "hoje" no patrimônio. */
export interface MesParcial {
  mes: string;
  nota: string;
}

const formatoDoEixo = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' });
const mesNoEixo = (mes: string) => formatoDoEixo.format(new Date(`${mes}-01T00:00:00Z`)).replace('.', '');
const somar = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const tituloDoMes = (mes: string, parcial?: MesParcial) => `${formatarMes(mes)}${mes === parcial?.mes ? `, ${parcial.nota}` : ''}`;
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
      {mes === parcial?.mes && <small>{parcial.nota}</small>}
    </>
  );
}

function EixoDosMeses({ meses, parcial }: { meses: string[]; parcial?: MesParcial }) {
  return (
    <div className={`${plano.eixoDoTempo} ${estilos.eixoDosMeses}`} aria-hidden>
      {meses.map((mes, i) => (
        <span key={mes}>
          <NomeDoMes meses={meses} i={i} parcial={parcial} />
        </span>
      ))}
    </div>
  );
}

/**
 * Colunas por mês, agrupadas ou empilhadas. As barras são HTML com a altura em % do plano e a
 * largura, o vão e o raio em px: no celular elas afinam sem distorcer, e abaixo de 480 px de
 * gráfico, com mais de seis meses, viram uma linha por mês. Os totais do período servem de
 * legenda; a leitura por mês fica por cima e a tabela equivalente vem em `children`.
 */
export function GraficoDeColunas({
  rotulo,
  meses,
  series,
  empilhado = false,
  diferenca = false,
  parcial,
  oculto,
  extras,
  children,
}: {
  rotulo: string;
  meses: string[];
  series: SerieMensal[];
  empilhado?: boolean;
  /** Mostra na leitura a primeira série menos a segunda, como receitas menos despesas. */
  diferenca?: boolean;
  parcial?: MesParcial;
  oculto: boolean;
  /** Itens do resumo depois dos totais das séries, em pares dt/dd. */
  extras?: ReactNode;
  children: ReactNode;
}) {
  const doMes = (i: number) => series.map((s) => s.valores[i] ?? 0);
  const positivos = (v: number[]) => somar(v.filter((n) => n > 0));
  const extremos = meses.flatMap((_, i) => {
    const v = doMes(i);
    return empilhado ? [somar(v.filter((n) => n < 0)), positivos(v)] : v;
  });
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...extremos), Math.max(...extremos));
  const altura = (valor: number) => ((valor - inicio) / (fim - inicio)) * 100;
  const topo = (valor: number) => 100 - altura(valor);
  const maiorPositivo = Math.max(1, ...extremos);
  const largura = larguraDaColuna(series.length, empilhado);
  // Na pilha, a leitura segue a ordem do desenho, de cima para baixo.
  const ordem = series.map((_, k) => k);
  if (empilhado) ordem.reverse();

  const leitura: PontoDaLeitura[] = meses.map((mes, i) => {
    const v = doMes(i);
    const detalhes: DetalheNaLeitura[] = [
      ...(empilhado ? [{ nome: 'Total', valor: somar(v) }] : []),
      ...(diferenca ? [{ nome: 'Diferença', valor: v[0]! - v[1]!, sinal: 'sempre' as const }] : []),
    ];
    return {
      x: ((i + 0.5) / meses.length) * 100,
      titulo: tituloDoMes(mes, parcial),
      series: ordem.map((k) => ({ nome: series[k]!.nome, valor: v[k]!, amostra: 'bloco' as const, cor: series[k]!.cor, posicao: k })),
      detalhes,
    };
  });

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{rotulo}</figcaption>
      <dl className={estilos.resumo}>
        {series.map((s, i) => (
          // Dois cartões podem ter o mesmo nome.
          <div key={`${i}-${s.nome}`}>
            <dt>
              <Chave amostra="bloco" cor={s.cor} serie={i} />
              {s.nome}
            </dt>
            <dd>
              <Valor centavos={somar(s.valores)} oculto={oculto} />
            </dd>
          </div>
        ))}
        {extras}
      </dl>
      {meses.length < 2 ? (
        <p className={estilos.poucos}>{POUCOS_MESES}</p>
      ) : (
        <>
          <div className={meses.length > 6 ? estilos.largo : undefined}>
            <div className={plano.area} style={{ '--meses': meses.length } as CSSProperties}>
              {!oculto && <EixoDeValores marcas={marcas} y={topo} />}
              <div className={plano.plano} aria-hidden>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
                  <Grade marcas={marcas} y={topo} alerta={false} />
                </svg>
                <div className={estilos.colunas}>
                  {meses.map((mes, i) => (
                    <div key={mes} className={estilos.grupo} style={{ '--largura': `${largura}px`, '--n': empilhado ? 1 : series.length, '--mes': i } as CSSProperties}>
                      {segmentosDaColuna(doMes(i), empilhado, altura).map((s) => (
                        <span
                          key={s.serie}
                          className={estilos.barra}
                          data-ponta={s.ponta ?? undefined}
                          data-negativo={doMes(i)[s.serie]! < 0 || undefined}
                          data-serie={s.serie % 3}
                          style={{ ...estiloDoSegmento(s), '--i': empilhado ? 0 : s.serie, '--cor': series[s.serie]!.cor } as CSSProperties}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <LeituraDoGrafico pontos={oculto ? semValores(leitura) : leitura} rotulo={rotulo} forma="colunas" unidade="mês" salto={3} larguraDaMarca={largura} oculto={oculto} />
              <EixoDosMeses meses={meses} parcial={parcial} />
            </div>
          </div>
          {meses.length > 6 && (
            // Contêiner estreito: uma linha por mês, com as barras deitadas e os valores escritos.
            <ol className={estilos.porMes} aria-hidden>
              {meses.map((mes, i) => {
                const v = doMes(i);
                return (
                  <li key={mes}>
                    <span className={estilos.nomeDoMes}>
                      <NomeDoMes meses={meses} i={i} parcial={parcial} />
                    </span>
                    {empilhado ? (
                      <span className={estilos.pilhaDeitada} style={{ width: `${(positivos(v) / maiorPositivo) * 100}%` }}>
                        {v.map((n, k) => n > 0 && <span key={k} data-serie={k % 3} style={{ flexGrow: n, '--cor': series[k]!.cor } as CSSProperties} />)}
                      </span>
                    ) : (
                      <span className={estilos.barrasDeitadas}>
                        {v.map((n, k) => (
                          <span key={k} data-serie={k % 3} style={{ width: `${(Math.max(n, 0) / maiorPositivo) * 100}%`, '--cor': series[k]!.cor } as CSSProperties} />
                        ))}
                      </span>
                    )}
                    <span className={estilos.valoresDoMes}>
                      {(empilhado ? [somar(v)] : v).map((n, k) => (
                        <Valor key={k} centavos={n} oculto={oculto} />
                      ))}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
      <details className={plano.detalhes}>
        <summary>Ver os valores em tabela</summary>
        {children}
      </details>
    </figure>
  );
}

/**
 * Uma série mensal em linha, com um ponto em cada fim de mês e o último valor escrito. O
 * zero entra no eixo; abaixo dele a faixa fica marcada, como no saldo do painel. O mês
 * parcial tem o ponto vazado: é a posição de hoje, não o fim do mês.
 */
export function GraficoDeLinha({
  rotulo,
  meses,
  valores,
  composicao = [],
  parcial,
  oculto,
  children,
}: {
  rotulo: string;
  meses: string[];
  valores: number[];
  /** As partes de cada mês, mostradas na leitura abaixo do valor. */
  composicao?: { nome: string; valores: number[] }[];
  parcial?: MesParcial;
  oculto: boolean;
  children: ReactNode;
}) {
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const x = (i: number) => ((i + 0.5) / meses.length) * 100;
  const y = (valor: number) => ((fim - valor) / (fim - inicio)) * 100;
  const ultimo = valores.length - 1;
  const caminho = valores.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join('');
  const posicao = (i: number) => ({ '--x': `${x(i)}%`, '--y': `${y(valores[i]!)}%` }) as CSSProperties;
  const nomeDaSerie = 'Patrimônio líquido';

  const leitura: PontoDaLeitura[] = meses.map((mes, i) => ({
    x: x(i),
    titulo: tituloDoMes(mes, parcial),
    series: [{ nome: nomeDaSerie, valor: valores[i]!, y: y(valores[i]!), amostra: 'linha', cor: 'var(--marca)' }],
    detalhes: composicao.map((c) => ({ nome: c.nome, valor: c.valores[i] ?? 0 })),
  }));
  const resumo = oculto || meses.length === 0 ? '' : ` Em ${tituloDoMes(meses[ultimo]!, parcial)}, ${textoDoValor(valores[ultimo]!)}.`;

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{`${rotulo}.${resumo}`}</figcaption>
      {meses.length < 2 ? (
        <p className={estilos.poucos}>{POUCOS_MESES}</p>
      ) : (
        <div className={plano.area} style={{ '--meses': meses.length } as CSSProperties}>
          {!oculto && <EixoDeValores marcas={marcas} y={y} />}
          <div className={plano.plano} aria-hidden>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
              <Grade marcas={marcas} y={y} />
              <path
                d={`${contornoAcimaDoZero(valores)
                  .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.i)},${y(p.valor)}`)
                  .join('')}V${y(0)}H${x(0)}Z`}
                className={estilos.area}
              />
              <path d={caminho} className={estilos.linha} vectorEffect="non-scaling-stroke" />
            </svg>
            {meses.map((mes, i) => (
              <span key={mes} className={estilos.ponto} data-parcial={mes === parcial?.mes || undefined} style={posicao(i)} />
            ))}
            {!oculto && (
              <span className={estilos.rotuloFinal} style={posicao(ultimo)} data-lado={ladoDoRotuloFinal(valores, y)}>
                {parcial && meses[ultimo] === parcial.mes && <span className={estilos.notaDoRotulo}>{parcial.nota} · </span>}
                {textoDoValor(valores[ultimo]!)}
              </span>
            )}
          </div>
          <LeituraDoGrafico pontos={oculto ? semValores(leitura) : leitura} rotulo={rotulo} forma="linha" unidade="mês" salto={3} oculto={oculto} />
          <EixoDosMeses meses={meses} parcial={parcial} />
        </div>
      )}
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
  linhas: { mes: string; valores: number[] }[];
  oculto: boolean;
  mesAtual: string;
  /** null: o mês atual já vem completo, como a fatura com as cobranças previstas. */
  notaDoMesAtual?: string | null;
}) {
  return (
    <TabelaDeValores
      legenda={titulo}
      colunas={['Mês', ...colunas.map((c) => c.nome)]}
      linhas={linhas.map(({ mes, valores }) => ({
        chave: mes,
        // Rótulo curto: no celular, a coluna fixa do mês não pode tomar a largura dos valores.
        titulo: `${mesNoEixo(mes)} ${mes.slice(0, 4)}${mes === mesAtual && notaDoMesAtual ? `, ${notaDoMesAtual}` : ''}`,
        valores: colunas.map((c, i) => <Valor key={`${i}-${c.nome}`} centavos={valores[i] ?? 0} sinal={c.sinal} oculto={oculto} />),
      }))}
    />
  );
}
