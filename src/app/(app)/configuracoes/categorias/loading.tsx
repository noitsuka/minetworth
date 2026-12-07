import { CabecalhoDaPagina, LinkDeVolta } from '@/componentes/basicos';
import { Carregamento } from '@/componentes/transicao/carregamento';

export default function CarregandoCategorias() {
  return (
    <Carregamento mensagem="Carregando as categorias…">
      <LinkDeVolta href="/configuracoes">Configurações</LinkDeVolta>
      <CabecalhoDaPagina titulo="Categorias" descricao="Arquivar tira a categoria dos formulários e mantém o histórico e os relatórios." />
    </Carregamento>
  );
}
