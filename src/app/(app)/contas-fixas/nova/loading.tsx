import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { Carregamento } from '@/componentes/transicao/carregamento';

export default function CarregandoNovaContaFixa() {
  return (
    <Carregamento mensagem="Carregando o formulário…">
      <LinkDeVolta href="/contas-fixas">Contas fixas</LinkDeVolta>
      <CabecalhoDaPagina titulo="Nova conta fixa" descricao="O que se repete, como aluguel, energia, uma assinatura ou o salário." />
    </Carregamento>
  );
}
