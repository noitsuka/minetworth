/**
 * Cores disponíveis para categorias, contas e metas. São nomes, não códigos: cada tema
 * (claro e escuro) define o tom exato em estilos/tokens.css, com contraste verificado.
 */
export const CORES = [
  'jade',
  'azul',
  'ambar',
  'coral',
  'violeta',
  'oliva',
  'ciano',
  'rosa',
  'terracota',
  'ardosia',
] as const;

export type Cor = (typeof CORES)[number];

export const ROTULOS_DAS_CORES: Record<Cor, string> = {
  jade: 'Jade',
  azul: 'Azul',
  ambar: 'Âmbar',
  coral: 'Coral',
  violeta: 'Violeta',
  oliva: 'Oliva',
  ciano: 'Ciano',
  rosa: 'Rosa',
  terracota: 'Terracota',
  ardosia: 'Ardósia',
};

export interface CategoriaInicial {
  nome: string;
  tipo: 'receita' | 'despesa';
  cor: Cor;
}

/** Criadas no cadastro. O usuário pode renomear, arquivar e criar outras. */
export const CATEGORIAS_INICIAIS: readonly CategoriaInicial[] = [
  { nome: 'Moradia', tipo: 'despesa', cor: 'terracota' },
  { nome: 'Contas da casa', tipo: 'despesa', cor: 'ambar' },
  { nome: 'Mercado', tipo: 'despesa', cor: 'jade' },
  { nome: 'Restaurantes e delivery', tipo: 'despesa', cor: 'coral' },
  { nome: 'Transporte', tipo: 'despesa', cor: 'azul' },
  { nome: 'Saúde', tipo: 'despesa', cor: 'ciano' },
  { nome: 'Educação', tipo: 'despesa', cor: 'violeta' },
  { nome: 'Lazer', tipo: 'despesa', cor: 'rosa' },
  { nome: 'Assinaturas', tipo: 'despesa', cor: 'violeta' },
  { nome: 'Compras', tipo: 'despesa', cor: 'oliva' },
  { nome: 'Cuidados pessoais', tipo: 'despesa', cor: 'rosa' },
  { nome: 'Impostos e taxas', tipo: 'despesa', cor: 'ardosia' },
  { nome: 'Juros e tarifas', tipo: 'despesa', cor: 'coral' },
  { nome: 'Dívidas e empréstimos', tipo: 'despesa', cor: 'terracota' },
  { nome: 'Presentes e doações', tipo: 'despesa', cor: 'ambar' },
  { nome: 'Outras despesas', tipo: 'despesa', cor: 'ardosia' },
  { nome: 'Salário', tipo: 'receita', cor: 'jade' },
  { nome: 'Décimo terceiro', tipo: 'receita', cor: 'jade' },
  { nome: 'Férias', tipo: 'receita', cor: 'ciano' },
  { nome: 'Trabalhos extras', tipo: 'receita', cor: 'azul' },
  { nome: 'Reembolsos', tipo: 'receita', cor: 'oliva' },
  { nome: 'Rendimentos', tipo: 'receita', cor: 'violeta' },
  { nome: 'Outras receitas', tipo: 'receita', cor: 'ardosia' },
];

/** Usada nos parcelamentos de dívidas quando o usuário não escolhe outra. */
export const CATEGORIA_DE_DIVIDAS = 'Dívidas e empréstimos';
