/**
 * Erro previsto pela regra de negócio. A mensagem é escrita para o usuário e pode ser
 * exibida como está. Qualquer outro erro vira uma mensagem genérica na interface e só
 * aparece completo no log do servidor.
 */
export class ErroDeNegocio extends Error {
  override name = 'ErroDeNegocio';
}

export function naoEncontrado(oQue = 'esse registro'): never {
  throw new ErroDeNegocio(`Não encontramos ${oQue}. Atualize a página e tente de novo.`);
}
