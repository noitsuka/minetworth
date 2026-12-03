/** Fusos do Brasil na base de dados IANA, com o nome que as pessoas reconhecem. */
export const FUSOS_DO_BRASIL = [
  ['America/Sao_Paulo', 'Horário de Brasília (Sudeste, Sul, GO e DF)'],
  ['America/Bahia', 'Bahia'],
  ['America/Fortaleza', 'Ceará, Rio Grande do Norte, Paraíba, Piauí e Maranhão'],
  ['America/Recife', 'Pernambuco'],
  ['America/Maceio', 'Alagoas e Sergipe'],
  ['America/Belem', 'Pará (leste) e Amapá'],
  ['America/Santarem', 'Pará (oeste)'],
  ['America/Araguaina', 'Tocantins'],
  ['America/Cuiaba', 'Mato Grosso'],
  ['America/Campo_Grande', 'Mato Grosso do Sul'],
  ['America/Manaus', 'Amazonas'],
  ['America/Eirunepe', 'Amazonas (extremo oeste)'],
  ['America/Porto_Velho', 'Rondônia'],
  ['America/Boa_Vista', 'Roraima'],
  ['America/Rio_Branco', 'Acre'],
  ['America/Noronha', 'Fernando de Noronha'],
] as const;

export type Fuso = (typeof FUSOS_DO_BRASIL)[number][0];

export const IDS_DOS_FUSOS = FUSOS_DO_BRASIL.map(([id]) => id) as [Fuso, ...Fuso[]];
