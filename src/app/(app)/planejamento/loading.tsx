import estilos from '@/componentes/basicos.module.css';

/** O título e as abas ficam no layout; aqui, os mesmos blocos de CarregandoPagina, sem repetir o título. */
export default function CarregandoPlanejamento() {
  return (
    <div aria-busy="true">
      <p className="so-leitor" role="status">
        Carregando o planejamento…
      </p>
      <div className={estilos.esqueleto} aria-hidden>
        <div className={estilos.blocoPrincipal} />
        <div className={estilos.blocoSecundario} />
      </div>
    </div>
  );
}
