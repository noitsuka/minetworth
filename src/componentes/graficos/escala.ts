/**
 * Marcas "redondas" para um eixo de valores em centavos: 0, 500, 1.000… em reais.
 * Devolve o domínio ampliado até as marcas, para nenhuma linha encostar na borda.
 */
export function marcasDoEixo(minimo: number, maximo: number, quantidade = 4): { inicio: number; fim: number; marcas: number[] } {
  const baixo = Math.min(minimo, 0);
  const alto = Math.max(maximo, baixo + 100);
  const bruto = (alto - baixo) / quantidade;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? 10 * potencia;
  const inicio = Math.floor(baixo / passo) * passo;
  const fim = Math.ceil(alto / passo) * passo;
  const marcas: number[] = [];
  for (let v = inicio; v <= fim + passo / 2; v += passo) marcas.push(Math.round(v));
  return { inicio, fim, marcas };
}

/** Valor compacto para eixo: R$ 1,2 mil; R$ 35 mil; −R$ 5 mil, com o sinal de menos das outras cifras. */
export function rotuloCompacto(centavos: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    notation: 'compact',
    maximumFractionDigits: 1,
  })
    .format(centavos / 100)
    .replace('-', '−');
}
