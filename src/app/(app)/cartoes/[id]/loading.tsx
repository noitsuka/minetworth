import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { AcoesReservadas, Carregamento, LinhaReservada, TituloReservado } from '@/componentes/transicao/carregamento';

export default function Carregando() {
  return (
    <Carregamento mensagem="Carregando o cartão…">
      <LinkDeVolta href="/contas">Contas e cartões</LinkDeVolta>
      <CabecalhoDaPagina
        titulo={<TituloReservado />}
        descricao={<LinhaReservada texto="Melhor dia de compra: dia 20. Vencimento: dia 28." />}
        acoes={<AcoesReservadas rotulos={['Editar']} pequeno />}
      />
    </Carregamento>
  );
}
