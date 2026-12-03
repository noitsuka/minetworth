import estilos from './planejamento.module.css';

export default function CarregandoPlanejamento() {
  return (
    <div className={estilos.carregando} role="status">
      <span className="so-leitor">Carregando…</span>
      <div className={estilos.esqueleto} />
      <div className={estilos.esqueleto} />
      <div className={estilos.esqueleto} />
    </div>
  );
}
