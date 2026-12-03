import { CabecalhoDaPagina, Secao } from '@/componentes/basicos';

export default function CarregandoCalendario() {
  return (
    <>
      <CabecalhoDaPagina titulo="Calendário" />
      <Secao>
        <p role="status">Carregando o calendário…</p>
      </Secao>
    </>
  );
}
