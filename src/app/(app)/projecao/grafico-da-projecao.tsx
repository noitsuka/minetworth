import type { CSSProperties } from 'react';
import { marcasDoEixo, rotulosDoEixo } from '@/componentes/graficos/escala';
import { caminhoDaDiferenca, caminhoEmDegraus, escalaDoTempo, faixasDosMeses, marcasDoTempo, type SaldoNoDia } from '@/componentes/graficos/escala-do-tempo';
import { LeituraDoGrafico, type PontoDaLeitura } from '@/componentes/graficos/leitura-do-grafico';
import {
  type Caixa,
  caixaDoPonto,
  caixaDoRotuloDeValor,
  contagemDasSaidas,
  contextoDaQueda,
  lugaresDasNotas,
  maiorQueda,
  medirNota,
  type Nota as GeometriaDaNota,
  type SaidaDoDia,
} from '@/componentes/graficos/notas';
import { Grade, Legenda, Nota, semValores, ValoresNoPlano } from '@/componentes/graficos/plano';
import plano from '@/componentes/graficos/plano.module.css';
import { textoDoValor } from '@/componentes/valor';
import { adicionarDias, diferencaEmDias, formatarData, formatarDataCurta, formatarMes } from '@/dominio/datas';
import estilos from './grafico-da-projecao.module.css';

/** Mês abreviado ("Dez 2026") nas tabelas que acompanham o gráfico; o leitor de tela ouve o nome inteiro. */
export function RotuloDoMes({ mes }: { mes: string }) {
  const nome = formatarMes(mes, 'nomeDoMes');
  return (
    <>
      <span aria-hidden>{`${nome.charAt(0).toUpperCase()}${nome.slice(1, 3)} ${mes.slice(0, 4)}`}</span>
      <span className="so-leitor">{formatarMes(mes)}</span>
    </>
  );
}

export interface SerieDoGrafico {
  nome: string;
  /** Projecao.fimDoDia: saldo no fim de cada dia com movimento, começando hoje. */
  pontos: SaldoNoDia[];
  /** previsto: a projeção, tracejada quando divide o plano com outra série. cenario: sólida na cor do texto, o que o simulador compara com ela. */
  estilo: 'previsto' | 'cenario';
}

/** Pontos de fim de mês e a nota da maior queda só até três meses: em seis e doze, quedas mensais se repetem e a tabela cobre. */
const DIAS_COM_FIM_DO_MES = 100;
const MOVIMENTOS_NA_LEITURA = 3;

interface NotaNoPlano {
  geometria: GeometriaDaNota;
  valor?: string;
  contexto?: string;
}

/**
 * Saldo dia a dia de hoje até `ate`, em degraus, com uma ou mais séries no mesmo eixo. Segue o gráfico
 * do painel (SVG que escala sem distorcer o traço, texto em HTML), mas o tempo anda em meses, com faixas
 * alternadas, e cabe a comparação do simulador: a projeção tracejada, o cenário em tinta e a diferença
 * entre os dois pintada. O desenho fica oculto para leitores de tela: `descricao` diz onde está a
 * alternativa em texto, e a leitura dia a dia fica por cima, com os movimentos de cada dia quando vierem.
 */
export function GraficoDaProjecao({
  hoje,
  ate,
  series,
  fimDosMeses = [],
  destaque,
  movimentos = [],
  oculto,
  descricao,
}: {
  hoje: string;
  ate: string;
  series: SerieDoGrafico[];
  /** Saldo no último dia de cada mês, marcado com um ponto. */
  fimDosMeses?: SaldoNoDia[];
  /** O dia mais apertado. O texto da nota sai da data e do saldo; `rotulo` não é mais escrito no plano. */
  destaque?: (SaldoNoDia & { rotulo?: string }) | null;
  /** Projecao.passos: o que entra e sai em cada dia, mostrado na leitura e contado na nota da maior queda. */
  movimentos?: (SaidaDoDia & { data: string; valor: number })[];
  oculto: boolean;
  descricao: string;
}) {
  const valores = series.flatMap((s) => s.pontos.map((p) => p.saldo));
  if (valores.length === 0) return null;
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores), 3);
  const x = escalaDoTempo(hoje, ate);
  const y = (saldo: number) => ((fim - saldo) / (fim - inicio)) * 100;
  const posicao = (px: number, py?: number) => ({ '--x': `${px}%`, ...(py !== undefined && { '--y': `${py}%` }) }) as CSSProperties;
  const comparacao = series.length > 1;
  const amostra = (s: SerieDoGrafico) => (s.estilo === 'previsto' && comparacao ? 'tracejado' : 'linha');
  // O cenário em tinta: o verde do app quer dizer dinheiro que entrou, e o cenário pode ficar abaixo de zero.
  const cor = (s: SerieDoGrafico) => (s.estilo === 'cenario' ? 'var(--texto)' : 'var(--previsto)');
  const totalDeDias = diferencaEmDias(hoje, ate) + 1;
  const meioDoDia = 50 / totalDeDias;
  const faixas = faixasDosMeses(hoje, ate);
  const cenario = series.find((s) => s.estilo === 'cenario');
  const projecao = series.find((s) => s.estilo === 'previsto') ?? series[0]!;

  // Saldo de cada série em cada dia: o último ponto até aquele dia.
  const cursores = series.map(() => 0);
  let anterior = series[0]!.pontos[0]!.saldo;
  // Sem Map.groupBy: este gráfico também roda no navegador (simulador), e o alvo do Next inclui Safari 16.4.
  const movimentosDoDia = new Map<string, typeof movimentos>();
  for (const m of movimentos) movimentosDoDia.set(m.data, [...(movimentosDoDia.get(m.data) ?? []), m]);
  const leitura: PontoDaLeitura[] = Array.from({ length: totalDeDias }, (_, i) => {
    const dia = adicionarDias(hoje, i);
    const saldos = series.map((s, k) => {
      while (s.pontos[cursores[k]! + 1] && s.pontos[cursores[k]! + 1]!.data <= dia) cursores[k]!++;
      return s.pontos[cursores[k]!]!.saldo;
    });
    const doDia = movimentosDoDia.get(dia) ?? [];
    const variacao = saldos[0]! - anterior;
    anterior = saldos[0]!;
    const nota =
      doDia.length > 0
        ? [
            ...doDia
              .slice(0, MOVIMENTOS_NA_LEITURA)
              .map((m) => `${oculto ? `${m.valor < 0 ? '−' : '+'}R$ ••••` : textoDoValor(m.valor, 'BRL', 'sempre')} ${m.descricao}`),
            ...(doDia.length > MOVIMENTOS_NA_LEITURA ? [`e mais ${doDia.length - MOVIMENTOS_NA_LEITURA}`] : []),
          ]
        : variacao !== 0 && !oculto
          ? [`${textoDoValor(variacao, 'BRL', 'sempre')} no dia`]
          : undefined;
    return {
      x: x(dia) + meioDoDia,
      titulo: `${dia === hoje ? 'hoje, ' : ''}${formatarData(dia, 'semana')}${dia.slice(0, 4) === hoje.slice(0, 4) ? '' : ` de ${dia.slice(0, 4)}`}`,
      series: series.map((s, k) => ({ nome: s.nome, valor: saldos[k]!, y: y(saldos[k]!), amostra: amostra(s), cor: cor(s) })),
      detalhes: comparacao ? [{ nome: 'Diferença', valor: saldos[1]! - saldos[0]!, sinal: 'sempre' as const }] : undefined,
      nota,
    };
  });

  // Notas, até duas, na ordem de prioridade. No simulador, o primeiro dia negativo do cenário e o dia mais
  // apertado; sozinha, o dia mais apertado e, até três meses, a maior queda.
  const quando = (data: string) => formatarDataCurta(data, hoje);
  const negativo = cenario?.pontos.find((p) => p.saldo < 0) ?? null;
  const pontoNoPlano = (data: string) => x(data) + meioDoDia;
  const notas: NotaNoPlano[] = [];
  const nota = (data: string, saldo: number, valor: string | undefined, contexto: string | undefined, limite: number, verticais: GeometriaDaNota['verticais']) => {
    const px = pontoNoPlano(data);
    notas.push({ geometria: { x: px, y: y(saldo), lado: px > limite ? 'esquerda' : 'direita', verticais, ...medirNota(valor, contexto) }, valor, contexto });
  };
  // O número em negrito e o que ele é embaixo, como nas outras notas; com os valores ocultos, só o que ele é.
  const numero = (saldo: number) => (oculto ? undefined : textoDoValor(saldo));
  // Em duas linhas: o primeiro dia negativo costuma vir logo depois de hoje, rente à borda esquerda, e a
  // nota estreita cabe antes da próxima subida da linha. Ela fica presa ao zero, no dia em que a linha o
  // cruza, e de preferência acima dele: abaixo, a linha do cenário costuma seguir descendo, e o zero
  // tracejado não pode riscar o texto.
  if (negativo) nota(negativo.data, 0, numero(negativo.saldo), `fica negativo\nem ${quando(negativo.data)}`, 60, ['acima', 'abaixo']);
  if (destaque && destaque.data !== negativo?.data) nota(destaque.data, destaque.saldo, numero(destaque.saldo), `dia mais apertado · ${quando(destaque.data)}`, 60, ['abaixo', 'acima']);
  const queda = comparacao || totalDeDias > DIAS_COM_FIM_DO_MES ? null : maiorQueda(projecao.pontos);
  const saidasDaQueda = queda ? movimentos.filter((m) => m.data === queda.data && m.valor < 0) : [];
  if (queda && queda.data !== destaque?.data) {
    const valor = oculto ? undefined : textoDoValor(queda.queda);
    const contexto = contextoDaQueda(quando(queda.data), saidasDaQueda);
    const px = x(queda.data);
    notas.push({ geometria: { x: px, y: y(queda.saldo), lado: px > 60 ? 'esquerda' : 'direita', verticais: ['abaixo', 'acima'], ...medirNota(valor, contexto) }, valor, contexto });
  }
  const comFimDoMes = totalDeDias <= DIAS_COM_FIM_DO_MES;
  const obstaculos: Caixa[] = [
    ...(oculto ? [] : rotulosDoEixo(marcas).map((texto, i) => caixaDoRotuloDeValor(y(marcas[i]!), texto))),
    ...(destaque ? [caixaDoPonto(pontoNoPlano(destaque.data), y(destaque.saldo))] : []),
    ...(negativo ? [caixaDoPonto(pontoNoPlano(negativo.data), y(negativo.saldo))] : []),
    ...(comFimDoMes ? fimDosMeses.map((p) => caixaDoPonto(x(adicionarDias(p.data, 1)), y(p.saldo), 8)) : []),
  ];
  const lugares = lugaresDasNotas(
    notas.slice(0, 2).map((n) => n.geometria),
    obstaculos,
    [
      ...series.map((s) => ({ pontos: s.pontos.map((p) => ({ x: x(p.data), y: y(p.saldo) })) })),
      // Com saldo negativo, o zero tracejado também: texto riscado por ele parece cortado. Sem lugar, a nota
      // some, e o Aviso acima do gráfico diz o mesmo dia.
      ...(inicio < 0 ? [{ pontos: [{ x: 0, y: y(0) }] }] : []),
    ],
  );

  const finalDe = (s: SerieDoGrafico) => s.pontos.at(-1)!.saldo;
  // As notas são aria-hidden: o que elas dizem também vem aqui. Com os valores ocultos, só as datas e as contas.
  const resumo = `${series
    .map((s) => {
      const menor = s.pontos.reduce((a, b) => (b.saldo < a.saldo ? b : a));
      const dia = formatarData(menor.data, 'diaMes');
      return oculto ? ` ${s.nome}: dia mais apertado em ${dia}.` : ` ${s.nome}: termina em ${textoDoValor(finalDe(s))}; dia mais apertado, ${textoDoValor(menor.saldo)} em ${dia}.`;
    })
    .join('')}${negativo ? ` ${cenario!.nome}: fica negativo em ${formatarData(negativo.data, 'diaMes')}.` : ''}${
    queda && queda.data !== destaque?.data
      ? ` Maior queda prevista${oculto ? '' : `, ${textoDoValor(queda.queda)}`} em ${formatarData(queda.data, 'diaMes')}${saidasDaQueda.length > 1 ? `, ${contagemDasSaidas(saidasDaQueda)}` : saidasDaQueda.length === 1 ? `, ${saidasDaQueda[0]!.descricao}` : ''}.`
      : ''
  }`;

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{`${descricao}${resumo}`}</figcaption>
      {comparacao && (
        // O saldo final de cada linha fica na legenda, ao lado do nome, e não no fim das linhas.
        <Legenda itens={series.map((s) => ({ nome: s.nome, amostra: amostra(s), cor: cor(s), valor: oculto ? undefined : `${textoDoValor(finalDe(s))} em ${quando(ate)}` }))} />
      )}
      <div className={plano.area} data-sem-calha>
        <div className={plano.plano} aria-hidden>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
            {faixas.map((f, k) => k % 2 === 1 && <rect key={f.mes} x={f.inicio} y="0" width={f.fim - f.inicio} height="100" className={estilos.zebra} />)}
            <Grade marcas={marcas} y={y} />
            {cenario && <path d={caminhoDaDiferenca(projecao.pontos, cenario.pontos, x, y)} className={estilos.diferenca} />}
            {series.map((s) => (
              <path
                key={s.nome}
                d={caminhoEmDegraus(s.pontos, x, y)}
                className={`${estilos.linha} ${estilos[s.estilo]}`}
                data-tracejado={amostra(s) === 'tracejado' || undefined}
                data-principal={amostra(s) === 'linha' || undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {!oculto && <ValoresNoPlano marcas={marcas} y={y} />}
          {comFimDoMes &&
            fimDosMeses.map((p) => (
              <span key={p.data} className={`${estilos.fimDoMes} ${p.saldo < 0 ? estilos.negativo : ''}`} style={posicao(x(adicionarDias(p.data, 1)), y(p.saldo))} />
            ))}
          {negativo && <span className={`${estilos.destaque} ${estilos.negativo}`} style={posicao(pontoNoPlano(negativo.data), y(negativo.saldo))} />}
          {destaque && destaque.data !== negativo?.data && (
            <span className={`${estilos.destaque} ${destaque.saldo < 0 ? estilos.negativo : ''}`} style={posicao(pontoNoPlano(destaque.data), y(destaque.saldo))} />
          )}
          {notas.slice(0, 2).map((n, i) => (
            <Nota key={i} nota={n.geometria} valor={n.valor} contexto={n.contexto} lugares={lugares[i]!} />
          ))}
        </div>
        <LeituraDoGrafico
          pontos={oculto ? semValores(leitura) : leitura}
          rotulo={comparacao ? 'Saldo dia a dia na projeção e com as hipóteses' : 'Saldo previsto dia a dia'}
          forma="linha"
          inicial={0}
          salto={totalDeDias > 62 ? 30 : 7}
          oculto={oculto}
        />
        <div className={plano.eixoDoTempo} aria-hidden>
          {marcasDoTempo(hoje, ate, hoje).map((m) => (
            <span
              key={m.rotulo}
              className={plano.marcaDoTempo}
              data-inicio={m.lado === 'inicio' || undefined}
              data-fim={m.lado === 'fim' || undefined}
              data-hoje={m.hoje}
              data-some-no-estreito={m.someNoEstreito}
              style={posicao(m.x)}
            >
              {m.rotulo}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
