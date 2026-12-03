import estilos from './contas-fixas.module.css';

export default function CarregandoContasFixas() {
  return (
    <div aria-busy="true">
      <p className="so-leitor" role="status">
        Carregando…
      </p>
      <span className={`${estilos.esqueleto} ${estilos.esqueletoDoTitulo}`} />
      <span className={`${estilos.esqueleto} ${estilos.esqueletoDoResumo}`} />
      <span className={`${estilos.esqueleto} ${estilos.esqueletoDaLista}`} />
    </div>
  );
}
