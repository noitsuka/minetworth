import { CabecalhoDaPagina } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';

/** Lançamento, conta ou cartão que não existe, foi excluído ou é de outra pessoa. */
export default function NaoEncontradoNaAreaLogada() {
  return (
    <>
      <title>Não encontrado · MiNetworth</title>
      <CabecalhoDaPagina
        titulo="Não encontramos isto"
        descricao="O item pode ter sido excluído, ou o endereço está incompleto."
        acoes={<LinkDeBotao href="/painel">Ir para o painel</LinkDeBotao>}
      />
    </>
  );
}
