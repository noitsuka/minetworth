import estilos from './contas.module.css';

export default function Carregando() {
  return (
    <div className={estilos.carregando} aria-busy="true">
      <p className="so-leitor" role="status">
        Carregando…
      </p>
      <span />
      <span />
      <span />
    </div>
  );
}
