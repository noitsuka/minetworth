import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { Carregamento } from '@/componentes/transicao/carregamento';

export default function CarregandoVariasContasFixas() {
  return (
    <Carregamento mensagem="Carregando o formulário…">
      <LinkDeVolta href="/contas-fixas">Contas fixas</LinkDeVolta>
      <CabecalhoDaPagina
        titulo="Adicionar várias contas fixas"
        descricao="Valor e dia de cada uma. As outras, como escola ou academia, entram por Nova conta fixa."
      />
    </Carregamento>
  );
}
