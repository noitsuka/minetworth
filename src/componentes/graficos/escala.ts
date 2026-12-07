/**
 * Marcas "redondas" para um eixo de valores em centavos: 0, 500, 1.000… em reais.
 * Devolve o domínio ampliado até as marcas, para nenhuma linha encostar na borda.
 * O zero sempre entra, por baixo ou por cima: barras crescem dele, e nas linhas de saldo
 * ele é a pergunta ("vai faltar?").
 */
export function marcasDoEixo(minimo: number, maximo: number, quantidade = 4): { inicio: number; fim: number; marcas: number[] } {
  const baixo = Math.min(minimo, 0);
  // Tudo zero (conta sem movimento) não tem ordem de grandeza: eixo até R$ 100, e não de centavos até R$ 1.
  const alto = Math.max(maximo, 0, baixo + (minimo || maximo ? 100 : 10000));
  const bruto = (alto - baixo) / quantidade;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? 10 * potencia;
  const inicio = Math.floor(baixo / passo) * passo;
  const fim = Math.ceil(alto / passo) * passo;
  const marcas: number[] = [];
  for (let v = inicio; v <= fim + passo / 2; v += passo) marcas.push(Math.round(v));
  return { inicio, fim, marcas };
}

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 2 });
const centavos = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Rótulos do eixo de valores, sem "R$" em cada marca: "0", "2,5 mil", "1,25 mi". A unidade vai
 * uma vez, na marca do topo. Com passo abaixo de R$ 1, duas casas, sem arredondar 0,25 para 0,3.
 */
export function rotulosDoEixo(marcas: number[]): string[] {
  const passo = marcas.length > 1 ? marcas[1]! - marcas[0]! : 100;
  const formato = passo < 100 ? centavos : compacto;
  return marcas.map((m, i) => `${i === marcas.length - 1 ? 'R$ ' : ''}${formato.format(m / 100).replace('-', '−')}`);
}
