import type { CSSProperties } from 'react';
import { marcasDoEixo, rotuloCompacto } from '@/componentes/graficos/escala';
import { adicionarDias, formatarMes } from '@/dominio/datas';
import { caminhoEmDegraus, escalaDoTempo, marcasDoTempo, type SaldoNoDia, viradasDeMes } from './escala-do-tempo';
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
  /** previsto: tracejado, como no painel. cenario: pontilhado na cor da marca, o que o simulador compara com o previsto. */
  estilo: 'previsto' | 'cenario';
}

/**
 * Saldo dia a dia de hoje até `ate`, em degraus, com uma ou mais séries no mesmo eixo.
 * Segue o gráfico do painel (SVG que escala sem distorcer o traço, rótulos em HTML), mas
 * o tempo anda em meses e cabe a comparação entre a projeção e um cenário. O desenho fica
 * oculto para leitores de tela: `descricao` diz onde está a alternativa em texto.
 */
export function GraficoDaProjecao({
  hoje,
  ate,
  series,
  fimDosMeses = [],
  destaque,
  oculto,
  descricao,
}: {
  hoje: string;
  ate: string;
  series: SerieDoGrafico[];
  /** Saldo no último dia de cada mês, marcado com um ponto. */
  fimDosMeses?: SaldoNoDia[];
  destaque?: (SaldoNoDia & { rotulo: string }) | null;
  oculto: boolean;
  descricao: string;
}) {
  const valores = series.flatMap((s) => s.pontos.map((p) => p.saldo));
  if (valores.length === 0) return null;
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const x = escalaDoTempo(hoje, ate);
  const y = (saldo: number) => ((fim - saldo) / (fim - inicio)) * 100;
  const temNegativo = inicio < 0;
  const posicao = (px: number, py?: number) => ({ '--x': `${px}%`, ...(py !== undefined && { '--y': `${py}%` }) }) as CSSProperties;
  // O sinal de menos tipográfico, como nos valores da tela (Intl usa o hífen).
  const rotulos = marcas.map((m) => rotuloCompacto(m).replace('-', '−'));

  return (
    <figure className={estilos.grafico}>
      <figcaption className="so-leitor">{descricao}</figcaption>
      <div className={estilos.area} aria-hidden>
        {!oculto && (
          <div className={estilos.eixoY}>
            {/* Invisível e no fluxo: dá à coluna a largura do rótulo mais longo, que é posicionado por cima. */}
            <span className={estilos.medida}>{rotulos.reduce((a, b) => (b.length > a.length ? b : a))}</span>
            {marcas.map((m, i) => (
              <span key={m} style={{ '--y': `${y(m)}%` } as CSSProperties}>
                {rotulos[i]}
              </span>
            ))}
          </div>
        )}
        <div className={estilos.plano}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={estilos.svg}>
            {marcas.map((m) => (
              <line key={m} x1="0" x2="100" y1={y(m)} y2={y(m)} className={m === 0 && temNegativo ? estilos.zero : estilos.grade} vectorEffect="non-scaling-stroke" />
            ))}
            {temNegativo && <rect x="0" y={y(0)} width="100" height={100 - y(0)} className={estilos.faixaNegativa} />}
            {viradasDeMes(hoje, ate).map((d) => (
              <line key={d} x1={x(d)} x2={x(d)} y1="0" y2="100" className={estilos.virada} vectorEffect="non-scaling-stroke" />
            ))}
            {series.map((s) => (
              <path key={s.nome} d={caminhoEmDegraus(s.pontos, x, y)} className={estilos[s.estilo]} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {fimDosMeses.map((p) => (
            <span key={p.data} className={`${estilos.fimDoMes} ${p.saldo < 0 ? estilos.negativo : ''}`} style={posicao(x(adicionarDias(p.data, 1)), y(p.saldo))} />
          ))}
          {destaque && (
            <span className={`${estilos.destaque} ${destaque.saldo < 0 ? estilos.negativo : ''}`} style={posicao(x(destaque.data), y(destaque.saldo))}>
              {/* Embaixo do ponto, onde a linha nunca passa (é o menor saldo); em cima só se não couber. */}
              <span
                className={estilos.rotuloDoDestaque}
                data-lado={x(destaque.data) > 60 ? 'esquerda' : 'direita'}
                data-acima={y(destaque.saldo) > 80 || undefined}
              >
                {destaque.rotulo}
              </span>
            </span>
          )}
        </div>
        <div className={estilos.eixoX}>
          {marcasDoTempo(hoje, ate).map((m) => (
            <span key={m.data} data-inicio={m.data === hoje || undefined} style={posicao(x(m.data))}>
              {m.rotulo}
            </span>
          ))}
        </div>
      </div>
      <ul className={estilos.legenda} aria-label="Legenda do gráfico">
        {series.map((s) => (
          <li key={s.nome} data-estilo={s.estilo}>
            {s.nome}
          </li>
        ))}
      </ul>
    </figure>
  );
}
