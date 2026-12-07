import Link from 'next/link';
import { type ReactNode, useId } from 'react';
import estilos from './lista.module.css';

/** Lista de itens com linha inteira clicável (lançamentos, contas, contas fixas, movimentos). */
export function Lista({ rotulo, children }: { rotulo?: string; children: ReactNode }) {
  return (
    <ul className={estilos.lista} aria-label={rotulo}>
      {children}
    </ul>
  );
}

/**
 * Uma linha: o link do título cobre a linha toda, e a linha toda mostra hover e foco (por :has,
 * sem JavaScript). As ações ficam por cima do link e continuam clicáveis.
 *
 *   <Linha href="/lancamentos/1" inicio={<PontoDeCor cor="jade" />} titulo="Mercado"
 *     detalhes="Conta corrente · Alimentação" valor={<Valor centavos={-11990} />} acoes={<MenuDeAcoes … />} />
 */
export function Linha({
  href,
  titulo,
  detalhes,
  inicio,
  valor,
  acoes,
}: {
  href?: string;
  titulo: ReactNode;
  /** Linha auxiliar, em legenda. */
  detalhes?: ReactNode;
  /** Antes do título: ponto de cor, data, ícone. */
  inicio?: ReactNode;
  /** À direita, alinhado com as outras linhas. */
  valor?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <li className={estilos.linha}>
      {inicio && <div className={estilos.inicio}>{inicio}</div>}
      <div className={estilos.principal}>
        {href ? (
          <Link href={href as never} className={estilos.alvo}>
            {titulo}
          </Link>
        ) : (
          <p className={estilos.titulo}>{titulo}</p>
        )}
        {detalhes && <p className={estilos.detalhes}>{detalhes}</p>}
      </div>
      {valor && <div className={estilos.valor}>{valor}</div>}
      {acoes && <div className={estilos.acoes}>{acoes}</div>}
    </li>
  );
}

/**
 * Tabela de valores no lugar de rótulos repetidos em cada linha ("Total … Pago … Saldo …"): os
 * rótulos viram cabeçalho uma vez. A primeira coluna nomeia a linha e fica fixa quando a tabela
 * rola de lado no celular; a borda direita esmaece enquanto há colunas depois dela.
 *
 *   <TabelaDeValores legenda="Faturas do Cartão principal" colunas={['Fatura', 'Total', 'Pago', 'Saldo']}
 *     linhas={[{ chave: '2026-12', titulo: 'Dezembro', valores: [<Valor …/>, <Valor …/>, <Valor …/>] }]} />
 */
export function TabelaDeValores({
  legenda,
  colunas,
  linhas,
  total,
}: {
  /** Caption, lida pelo leitor de tela; a seção em volta já dá o título visível. */
  legenda: string;
  /** Cabeçalhos: o primeiro é o da coluna que nomeia as linhas; os outros, das colunas de valor. */
  colunas: ReactNode[];
  linhas: { chave: string; titulo: ReactNode; valores: ReactNode[] }[];
  /** Linha de total, no rodapé. */
  total?: { titulo: ReactNode; valores: ReactNode[] };
}) {
  const id = useId();
  const [primeira, ...demais] = colunas;
  return (
    // Focável: quem usa teclado consegue rolar a tabela quando ela não cabe.
    <div className={`${estilos.rolagem} rolagem-lateral`} role="region" aria-labelledby={id} tabIndex={0}>
      <table className={estilos.tabela}>
        <caption id={id} className="so-leitor">
          {legenda}
        </caption>
        <thead>
          <tr>
            <th scope="col">{primeira}</th>
            {demais.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave}>
              <th scope="row">{l.titulo}</th>
              {l.valores.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr>
              <th scope="row">{total.titulo}</th>
              {total.valores.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
