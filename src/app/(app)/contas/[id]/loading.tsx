import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { AcoesReservadas, Carregamento, LinhaReservada, TituloReservado } from '@/componentes/transicao/carregamento';

export default function Carregando() {
  return (
    <Carregamento mensagem="Carregando a conta…">
      <LinkDeVolta href="/contas">Contas e cartões</LinkDeVolta>
      <CabecalhoDaPagina titulo={<TituloReservado />} descricao={<LinhaReservada />} acoes={<AcoesReservadas rotulos={['Editar']} pequeno />} />
    </Carregamento>
  );
}
