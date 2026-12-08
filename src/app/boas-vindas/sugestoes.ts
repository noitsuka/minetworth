/** Contas fixas sugeridas nas boas-vindas, com a categoria inicial em que entram. */
export const CONTAS_SUGERIDAS = [
  { chave: 'aluguel', descricao: 'Aluguel', categoria: 'Moradia', tipo: 'despesa' },
  { chave: 'energia', descricao: 'Energia', categoria: 'Contas da casa', tipo: 'despesa' },
  { chave: 'agua', descricao: 'Água', categoria: 'Contas da casa', tipo: 'despesa' },
  { chave: 'internet', descricao: 'Internet', categoria: 'Contas da casa', tipo: 'despesa' },
  { chave: 'celular', descricao: 'Celular', categoria: 'Contas da casa', tipo: 'despesa' },
  { chave: 'streaming', descricao: 'Streaming', categoria: 'Assinaturas', tipo: 'despesa' },
] as const;

/** Dentro do app a mesma grade começa pelo salário; nas boas-vindas ele tem passo próprio. */
export const GRADE_DO_APP = [{ chave: 'salario', descricao: 'Salário', categoria: 'Salário', tipo: 'receita' }, ...CONTAS_SUGERIDAS] as const;

export type ContaSugerida = (typeof GRADE_DO_APP)[number];
