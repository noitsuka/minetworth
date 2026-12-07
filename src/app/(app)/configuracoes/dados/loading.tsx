import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { Carregamento } from '@/componentes/transicao/carregamento';

export default function CarregandoDados() {
  return (
    <Carregamento mensagem="Carregando seus dados…">
      <LinkDeVolta href="/configuracoes">Configurações</LinkDeVolta>
      <CabecalhoDaPagina titulo="Seus dados" descricao="Baixe uma cópia do que você registrou ou traga o extrato do seu banco." />
    </Carregamento>
  );
}
