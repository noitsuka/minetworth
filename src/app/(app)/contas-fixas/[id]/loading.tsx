import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { Carregamento, LinhaReservada, TituloReservado } from '@/componentes/transicao/carregamento';

// Sem isto, valeria o carregamento da lista, com o título "Contas fixas".
export default function CarregandoContaFixa() {
  return (
    <Carregamento mensagem="Carregando a conta fixa…">
      <LinkDeVolta href="/contas-fixas">Contas fixas</LinkDeVolta>
      <CabecalhoDaPagina titulo={<TituloReservado />} descricao={<LinhaReservada />} />
    </Carregamento>
  );
}
