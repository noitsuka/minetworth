import type { CSSProperties } from 'react';
import { formatarData, separarData } from '@/dominio/datas';
import { textoDoValor } from '../valor';
import { marcasDoEixo, rotuloCompacto } from './escala';
import estilos from './grafico-de-saldo.module.css';

export interface PontoDoGrafico {
  data: string;
  saldo: number;
  realizado: boolean;
}

/**
 * Saldo dia a dia em degraus: o saldo muda no fim do dia, então a linha não inventa
 * valores entre um dia e outro. O realizado é contínuo; o previsto, tracejado. O SVG
 * escala sem distorcer o traço (vector-effect) e os rótulos são HTML, para continuarem
 * legíveis em qualquer largura. A tabela equivalente fica disponível para leitores de tela.
 */
export function GraficoDeSaldo({
  pontos,
  hoje,
  destaque,
  oculto = false,
  rotulo,
}: {
  pontos: PontoDoGrafico[];
  hoje?: string;
  /** Ponto marcado no gráfico, como o dia mais apertado. */
  destaque?: { data: string; saldo: number; rotulo: string } | null;
  oculto?: boolean;
  rotulo: string;
}) {
  if (pontos.length === 0) return null;
  const dias = [...new Set(pontos.map((p) => p.data))];
  const indice = new Map(dias.map((d, i) => [d, i]));
  const valores = pontos.map((p) => p.saldo);
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const x = (data: string) => (dias.length === 1 ? 50 : ((indice.get(data) ?? 0) / (dias.length - 1)) * 100);
  const y = (valor: number) => ((fim - valor) / (fim - inicio)) * 100;

  const caminho = (lista: PontoDoGrafico[]) =>
    lista.map((p, i) => (i === 0 ? `M${x(p.data)},${y(p.saldo)}` : `H${x(p.data)}V${y(p.saldo)}`)).join('');

  const realizados = pontos.filter((p) => p.realizado);
  const previstos = pontos.filter((p) => !p.realizado);
  const ligacao = realizados.at(-1);
  const linhaPrevista = ligacao && previstos.length ? [ligacao, ...previstos] : previstos;

  const ultimo = dias.at(-1)!;
  const rotulosDoEixoX = [dias[0]!, ...dias.filter((d) => [8, 15, 22].includes(separarData(d).dia)), ultimo];
  const temNegativo = inicio < 0;

  return (
    <figure className={estilos.grafico}>
      <figcaption className="so-leitor">{rotulo}</figcaption>
      <div className={estilos.area} aria-hidden>
        {!oculto && (
          <div className={estilos.eixoY}>
            {/* Invisível e no fluxo: dá à coluna a largura do rótulo mais longo. */}
            <span className={estilos.medida}>{marcas.map(rotuloCompacto).reduce((a, b) => (b.length > a.length ? b : a), '')}</span>
            {marcas.map((m) => (
              <span key={m} style={{ '--y': `${y(m)}%` } as CSSProperties}>
                {rotuloCompacto(m)}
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
            {realizados.length > 0 && <path d={caminho(realizados)} className={estilos.realizado} vectorEffect="non-scaling-stroke" />}
            {linhaPrevista.length > 0 && <path d={caminho(linhaPrevista)} className={estilos.previsto} vectorEffect="non-scaling-stroke" />}
            {hoje && indice.has(hoje) && (
              <line x1={x(hoje)} x2={x(hoje)} y1="0" y2="100" className={estilos.hoje} vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {hoje && indice.has(hoje) && (
            <span className={estilos.marcaHoje} style={{ '--x': `${x(hoje)}%` } as CSSProperties}>
              Hoje
            </span>
          )}
          {destaque && indice.has(destaque.data) && (
            <span
              className={`${estilos.destaque} ${destaque.saldo < 0 ? estilos.destaqueNegativo : ''}`}
              style={{ '--x': `${x(destaque.data)}%`, '--y': `${y(destaque.saldo)}%` } as CSSProperties}
            >
              <span className={estilos.rotuloDoDestaque} data-lado={x(destaque.data) > 65 ? 'esquerda' : 'direita'}>
                {destaque.rotulo}
              </span>
            </span>
          )}
        </div>
        <div className={estilos.eixoX}>
          {[...new Set(rotulosDoEixoX)].map((d) => (
            <span key={d} style={{ '--x': `${x(d)}%` } as CSSProperties}>
              {separarData(d).dia}
            </span>
          ))}
        </div>
      </div>
      <details className={estilos.tabela}>
        <summary>Ver os valores em tabela</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Dia</th>
              <th scope="col">Saldo no fim do dia</th>
              <th scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            {/* Uma linha por mudança, no dia em que o saldo muda, mais o primeiro e o último dia. */}
            {pontos
              .filter((p, i, lista) => i === 0 || i === lista.length - 1 || p.saldo !== lista[i - 1]!.saldo || p.realizado !== lista[i - 1]!.realizado)
              .map((p) => (
                <tr key={`${p.data}-${p.realizado}`}>
                  <td>{formatarData(p.data)}</td>
                  <td>{oculto ? 'oculto' : textoDoValor(p.saldo)}</td>
                  <td>{p.realizado ? 'realizado' : 'previsto'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
