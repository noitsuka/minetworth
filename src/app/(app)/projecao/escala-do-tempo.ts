import { adicionarMesesAoMes, diferencaEmDias, formatarMes, mesDaData, primeiroDiaDoMes, separarData } from '@/dominio/datas';

export interface SaldoNoDia {
  data: string;
  saldo: number;
}

/** Posição (de 0 a 100) do começo de cada dia. Todos os dias de `hoje` a `ate` têm a mesma largura. */
export function escalaDoTempo(hoje: string, ate: string): (data: string) => number {
  const dias = diferencaEmDias(hoje, ate) + 1;
  return (data) => (diferencaEmDias(hoje, data) / dias) * 100;
}

/**
 * Saldo no fim de cada dia, em degraus: a linha só muda no dia de um movimento e não
 * inventa valores entre um dia e outro. `pontos` vem de Projecao.fimDoDia (ordenado).
 */
export function caminhoEmDegraus(pontos: SaldoNoDia[], x: (data: string) => number, y: (saldo: number) => number): string {
  const [primeiro, ...resto] = pontos;
  if (!primeiro) return '';
  const r = (n: number) => Math.round(n * 100) / 100;
  return `M${r(x(primeiro.data))},${r(y(primeiro.saldo))}${resto.map((p) => `H${r(x(p.data))}V${r(y(p.saldo))}`).join('')}H100`;
}

/** Primeiro dia de cada mês depois do mês de hoje, até o mês de `ate`. */
export function viradasDeMes(hoje: string, ate: string): string[] {
  const datas: string[] = [];
  for (let mes = adicionarMesesAoMes(mesDaData(hoje), 1); mes <= mesDaData(ate); mes = adicionarMesesAoMes(mes, 1)) {
    datas.push(primeiroDiaDoMes(mes));
  }
  return datas;
}

/**
 * Rótulos do eixo do tempo. Dentro de um mês, alguns dias, como no gráfico do painel; em
 * períodos maiores, o começo de cada mês, um sim e outro não acima de seis meses para
 * caberem no celular. "hoje" sempre abre o eixo; o rótulo que encostaria nele sai, e o que fica
 * a menos de 20% dele leva `vizinhoDoHoje`, para sair também quando o gráfico é estreito: o
 * servidor não mede texto, e 12% de 260 px não cabem "hoje" e "jan".
 */
export function marcasDoTempo(hoje: string, ate: string): { data: string; rotulo: string; vizinhoDoHoje?: true }[] {
  const viradas = viradasDeMes(hoje, ate);
  const mes = mesDaData(hoje);
  const x = escalaDoTempo(hoje, ate);
  const encostaNoHoje = (data: string) => x(data) < 12;
  const marcas =
    viradas.length === 0
      ? [8, 15, 22, separarData(ate).dia]
          .map((dia) => `${mes}-${String(dia).padStart(2, '0')}`)
          .filter((data) => data > hoje && data <= ate)
          .map((data) => ({ data, rotulo: String(separarData(data).dia) }))
      : viradas
          // Se o primeiro mês encosta no "hoje", a alternância começa no segundo e os intervalos ficam iguais.
          .filter((_, i) => viradas.length <= 6 || i % 2 === (encostaNoHoje(viradas[0]!) ? 1 : 0))
          .map((data) => ({ data, rotulo: formatarMes(mesDaData(data), 'nomeDoMes').slice(0, 3) }));
  return [
    { data: hoje, rotulo: 'hoje' },
    ...marcas.filter((m, i) => i > 0 || !encostaNoHoje(m.data)).map((m) => (x(m.data) < 20 ? { ...m, vizinhoDoHoje: true as const } : m)),
  ];
}
