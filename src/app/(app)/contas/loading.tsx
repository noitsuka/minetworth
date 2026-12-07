import { CabecalhoDaPagina } from '@/componentes/basicos';
import { AcoesReservadas, Carregamento } from '@/componentes/transicao/carregamento';

export default function Carregando() {
  return (
    <Carregamento mensagem="Carregando contas e cartões…">
      <CabecalhoDaPagina titulo="Contas e cartões" acoes={<AcoesReservadas rotulos={['Nova conta', 'Novo cartão']} />} />
    </Carregamento>
  );
}
