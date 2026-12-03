import { CabecalhoDaPagina, Secao } from '@/componentes/basicos';

export default function CarregandoRelatorios() {
  return (
    <>
      <CabecalhoDaPagina titulo="Relatórios" />
      <Secao>
        <p role="status">Carregando os relatórios…</p>
      </Secao>
    </>
  );
}
