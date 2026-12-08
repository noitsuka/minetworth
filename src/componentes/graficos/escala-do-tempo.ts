import { adicionarMesesAoMes, diferencaEmDias, formatarData, formatarMes, mesDaData, primeiroDiaDoMes, separarData } from '@/dominio/datas';

export interface SaldoNoDia {
  data: string;
  saldo: number;
}

/**
 * Posição (de 0 a 100) do começo de cada dia. Todos os dias de `de` a `ate` têm a mesma largura, e o
 * saldo do fim de um dia vale do começo dele ao começo do seguinte. A mesma convenção no painel e na projeção.
 */
export function escalaDoTempo(de: string, ate: string): (data: string) => number {
  const dias = diferencaEmDias(de, ate) + 1;
  return (data) => (diferencaEmDias(de, data) / dias) * 100;
}

const r = (n: number) => Math.round(n * 100) / 100;

/**
 * Saldo no fim de cada dia, em degraus: a linha só muda no dia de um movimento e não
 * inventa valores entre um dia e outro. `pontos` em ordem de data; a linha segue até `fim`.
 * Um degrau por mudança: os dias sem movimento (o saldo diário do painel) não viram comandos.
 */
export function caminhoEmDegraus(pontos: SaldoNoDia[], x: (data: string) => number, y: (saldo: number) => number, fim = 100): string {
  const [primeiro, ...resto] = pontos;
  if (!primeiro) return '';
  const degraus = resto.filter((p, i) => p.saldo !== (i === 0 ? primeiro : resto[i - 1]!).saldo);
  return `M${r(x(primeiro.data))},${r(y(primeiro.saldo))}${degraus.map((p) => `H${r(x(p.data))}V${r(y(p.saldo))}`).join('')}H${r(fim)}`;
}

/**
 * Área entre duas linhas em degraus que começam no mesmo dia: ida pela primeira, volta pela segunda.
 * Um caminho só, sem frestas entre os dias; onde as linhas se cruzam, as duas partes são preenchidas.
 */
export function caminhoDaDiferenca(a: SaldoNoDia[], b: SaldoNoDia[], x: (data: string) => number, y: (saldo: number) => number): string {
  if (a.length === 0 || b.length === 0) return '';
  let volta = `V${r(y(b.at(-1)!.saldo))}`;
  for (let i = b.length - 1; i > 0; i--) volta += `H${r(x(b[i]!.data))}V${r(y(b[i - 1]!.saldo))}`;
  return `${caminhoEmDegraus(a, x, y)}${volta}H${r(x(b[0]!.data))}Z`;
}

/** Faixa de cada mês de `de` a `ate`, em % do plano: o primeiro começa em `de`, o último termina no fim. */
export function faixasDosMeses(de: string, ate: string): { mes: string; inicio: number; fim: number }[] {
  const x = escalaDoTempo(de, ate);
  const faixas = [];
  for (let mes = mesDaData(de); mes <= mesDaData(ate); mes = adicionarMesesAoMes(mes, 1)) {
    const proximo = primeiroDiaDoMes(adicionarMesesAoMes(mes, 1));
    faixas.push({ mes, inicio: Math.max(0, x(primeiroDiaDoMes(mes))), fim: proximo > ate ? 100 : x(proximo) });
  }
  return faixas;
}

export interface MarcaDoTempo {
  /** Posição em % do plano: o meio do dia ou do mês; o começo, com `lado` início; o fim, com `lado` fim. */
  x: number;
  rotulo: string;
  hoje?: true;
  lado?: 'inicio' | 'fim';
  /** Sai no gráfico estreito: perto demais do "hoje", ou um mês sim e outro não em mais de seis. */
  someNoEstreito?: true;
}

/**
 * Rótulos do eixo do tempo. Dentro de um mês, o primeiro dia ("1 de dez"), 8, 15, 22 e o último; em
 * vários meses, o nome no meio de cada faixa, com o ano em janeiro ("jan 27"), menos a primeira, que o
 * "hoje" abre. "hoje" aparece sempre que cai no período. O servidor não mede texto: o rótulo a menos de
 * 10% do "hoje" (48 px a 480) sai, e o que fica a menos de 20% dele sai no gráfico estreito.
 */
export function marcasDoTempo(de: string, ate: string, hoje?: string): MarcaDoTempo[] {
  const x = escalaDoTempo(de, ate);
  const meio = 50 / (diferencaEmDias(de, ate) + 1);
  const faixas = faixasDosMeses(de, ate);
  const marcas: MarcaDoTempo[] =
    faixas.length === 1
      ? [...new Set([de, ...[8, 15, 22].map((dia) => `${mesDaData(de)}-${String(dia).padStart(2, '0')}`).filter((d) => d > de && d < ate), ate])]
          .filter((d) => d !== hoje)
          .map((d) =>
            d === de
              ? { x: x(d), rotulo: formatarData(d, 'diaMes'), lado: 'inicio' as const }
              : d === ate
                ? { x: 100, rotulo: String(separarData(d).dia), lado: 'fim' as const }
                : { x: x(d) + meio, rotulo: String(separarData(d).dia) },
          )
      : faixas.slice(1).map((f, i) => {
          const nome = formatarMes(f.mes, 'nomeDoMes').slice(0, 3);
          return {
            x: (f.inicio + f.fim) / 2,
            rotulo: f.mes.endsWith('-01') ? `${nome} ${f.mes.slice(2, 4)}` : nome,
            ...(faixas.length > 7 && i % 2 === 1 && { someNoEstreito: true as const }),
          };
        });
  if (hoje === undefined || hoje < de || hoje > ate) return marcas;
  const xh = x(hoje) + meio;
  const marcaDeHoje: MarcaDoTempo =
    // Rente à borda, preso pelo lado de dentro do dia: centrado, sairia do plano.
    xh < 6 ? { x: x(hoje), rotulo: 'hoje', hoje: true, lado: 'inicio' } : xh > 94 ? { x: xh + meio, rotulo: 'hoje', hoje: true, lado: 'fim' } : { x: xh, rotulo: 'hoje', hoje: true };
  // A distância conta do meio do dia de cada rótulo, também dos presos à borda.
  const centro = (m: MarcaDoTempo) => (m.lado === 'inicio' ? m.x + meio : m.lado === 'fim' ? m.x - meio : m.x);
  const distancia = (m: MarcaDoTempo) => Math.abs(centro(m) - xh);
  const comAno = (m: MarcaDoTempo) => /^\p{L}{3} \d\d$/u.test(m.rotulo);
  const todas = [
    marcaDeHoje,
    ...marcas.flatMap((m) => (distancia(m) < 10 ? [] : distancia(m) < 20 ? [{ ...m, someNoEstreito: true as const }] : [m])),
  ].sort((a, b) => a.x - b.x);
  // Janeiro que sai, de vez (perto do "hoje") ou só no estreito, leva o ano para o primeiro mês que fica
  // no estreito ("mar 27"): sem isso, o eixo não diz o ano. Se janeiro só sai no estreito, o largo
  // mostra os dois com o ano.
  const janeiro = marcas.find(comAno);
  if (janeiro && !todas.some((m) => m.x === janeiro.x && !m.someNoEstreito)) {
    const seguinte = todas.find((m) => m.x > janeiro.x && !m.someNoEstreito && !m.hoje);
    if (seguinte) seguinte.rotulo += janeiro.rotulo.slice(3);
  }
  return todas;
}
