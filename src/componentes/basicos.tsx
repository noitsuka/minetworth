import { Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import type { Cor } from '@/dominio/categorias';
import { adicionarMesesAoMes, formatarMes } from '@/dominio/datas';
import estilos from './basicos.module.css';
import { classesDeBotao } from './botao';
import { ListaQueMostraOFoco } from './lista-que-mostra-o-foco';
import { type EntradaDaBarra, medirBarra } from './medidas-da-barra';
import { IconeDoLink, LinkDaEscolha } from './pendente';

export function CabecalhoDaPagina({ titulo, descricao, acoes }: { titulo: ReactNode; descricao?: ReactNode; acoes?: ReactNode }) {
  return (
    <header className={estilos.cabecalho}>
      <div>
        {typeof titulo === 'string' ? <h1>{titulo}</h1> : titulo}
        {descricao && <p>{descricao}</p>}
      </div>
      {acoes && <div className={estilos.acoes}>{acoes}</div>}
    </header>
  );
}

export function Secao({
  titulo,
  descricao,
  link,
  acao,
  children,
  className,
  rotuloId,
}: {
  titulo?: string;
  descricao?: ReactNode;
  link?: { href: string; rotulo: string };
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
  rotuloId?: string;
}) {
  return (
    <section className={[estilos.secao, className].filter(Boolean).join(' ')} aria-labelledby={titulo ? rotuloId : undefined}>
      {(titulo || link || acao) && (
        <div className={estilos.topoDaSecao}>
          <div>
            {titulo && <h2 id={rotuloId}>{titulo}</h2>}
            {descricao && <p>{descricao}</p>}
          </div>
          {link && (
            <Link href={link.href as never} className={estilos.linkDaSecao}>
              {link.rotulo}
              <ChevronRight aria-hidden />
            </Link>
          )}
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

const ICONES_DO_AVISO: Record<'info' | 'atencao' | 'alerta' | 'sucesso', LucideIcon> = {
  info: Info,
  atencao: TriangleAlert,
  alerta: CircleAlert,
  sucesso: CircleCheck,
};

export function Aviso({
  tom = 'info',
  titulo,
  children,
  papel,
}: {
  tom?: keyof typeof ICONES_DO_AVISO;
  titulo?: string;
  children?: ReactNode;
  /** "alert" para erros que precisam ser anunciados assim que aparecem. */
  papel?: 'alert' | 'status';
}) {
  const Icone = ICONES_DO_AVISO[tom];
  return (
    <div className={`${estilos.aviso} ${estilos[tom]}`} role={papel}>
      <Icone aria-hidden />
      <div>
        {titulo && <strong>{titulo}</strong>}
        {children}
      </div>
    </div>
  );
}

/**
 * Estado vazio dentro de uma seção: ícone, título, uma frase e uma ação só. A ação por `link` sai
 * como botão secundário; `acao` fica para o que não é link (um botão que abre um diálogo).
 */
export function Vazio({
  icone: Icone,
  titulo,
  children,
  link,
  acao,
  nivel = 3,
}: {
  icone: LucideIcon;
  titulo: string;
  children?: ReactNode;
  link?: { href: string; rotulo: string };
  acao?: ReactNode;
  /** 2 quando a seção não tem título, para os títulos não pularem de h1 para h3. */
  nivel?: 2 | 3;
}) {
  const Titulo = nivel === 2 ? 'h2' : 'h3';
  return (
    <div className={estilos.vazio}>
      <Icone aria-hidden />
      <div>
        <Titulo>{titulo}</Titulo>
        {children && <p>{children}</p>}
        {(link || acao) && (
          <div className={estilos.acaoDoVazio}>
            {link ? (
              <Link href={link.href as never} className={classesDeBotao({ variante: 'secundario', pequeno: true })}>
                {link.rotulo}
              </Link>
            ) : (
              acao
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function Etiqueta({
  tom = 'neutro',
  icone: Icone,
  children,
}: {
  tom?: 'neutro' | 'marca' | 'atencao' | 'alerta' | 'previsto';
  icone?: LucideIcon;
  children: ReactNode;
}) {
  // Alerta e atenção nunca dependem só da cor: sem ícone escolhido, vem o padrão.
  const IconeFinal = Icone ?? (tom === 'alerta' ? CircleAlert : tom === 'atencao' ? TriangleAlert : undefined);
  return (
    <span className={`${estilos.etiqueta} ${tom === 'neutro' ? '' : estilos[tom]}`}>
      {IconeFinal && <IconeFinal aria-hidden />}
      {children}
    </span>
  );
}

/** Volta para a tela de cima (lista ou seção), no mesmo lugar em todas as telas de detalhe. */
export function LinkDeVolta({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href as never} className={estilos.linkDeVolta}>
      <ChevronLeft aria-hidden />
      {children}
    </Link>
  );
}

export function PontoDeCor({ cor }: { cor: Cor | string }) {
  return <span className={estilos.ponto} style={{ '--cor-do-ponto': `var(--cat-${cor})` } as CSSProperties} aria-hidden />;
}

/**
 * Barra de orçamentos, metas, limite do cartão, renda comprometida e categorias. Neutra por padrão;
 * `tom="marca"` para dinheiro guardado; `tom="consumo"` fica âmbar a partir do limiar e mostra o
 * que passou de 100% além de um tique, com ícone além da cor. O valor e o total ficam escritos ao
 * lado, na tela: o trilho é claro demais para carregar o fim da escala sozinho.
 */
export function BarraDeProgresso({
  rotulo,
  texto,
  cor,
  ...entrada
}: EntradaDaBarra & {
  /** Nome para o leitor de tela. Sem ele a barra é só desenho, como nas categorias. */
  rotulo?: string;
  /** aria-valuetext, como "R$ 1.064,00 de R$ 2.500,00". Sem ele, o percentual. */
  texto?: string;
  /** Cor fixa do preenchimento. */
  cor?: string | undefined;
}) {
  const m = medirBarra(entrada);
  const Icone = m.nivel === 'alerta' ? CircleAlert : m.nivel === 'atencao' ? TriangleAlert : undefined;
  const papel = rotulo
    ? {
        role: 'progressbar',
        'aria-label': rotulo,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': m.valorAtual,
        'aria-valuetext': texto ?? m.textoPadrao,
      }
    : { 'aria-hidden': true };
  return (
    <div className={estilos.progresso} data-nivel={m.nivel} style={cor ? ({ '--cor-do-progresso': cor } as CSSProperties) : undefined} {...papel}>
      <span className={estilos.medida}>
        <span className={estilos.trilho}>
          <span className={estilos.usado} style={{ inlineSize: `${m.usado}%` }} />
          {m.excesso > 0 && <span className={estilos.excesso} style={{ inlineSize: `${m.excesso}%` }} />}
          {m.pendente > 0 && <span className={estilos.aSair} style={{ inlineSize: `${m.pendente}%` }} />}
        </span>
        {m.tique !== null && <span className={estilos.tique} style={{ insetInlineStart: `${m.tique}%` }} />}
      </span>
      {Icone && <Icone aria-hidden />}
    </div>
  );
}

/**
 * Troca de mês por link (funciona sem JavaScript e fica no histórico do navegador). Os links levam
 * o tipo de transição "mes-anterior" ou "mes-seguinte", para a página animar no sentido da seta.
 */
export function NavegadorDeMes({
  mes,
  mesAtual,
  caminho,
  titulo = false,
  secao,
}: {
  mes: string;
  mesAtual: string;
  caminho: string;
  /** Usa o mês como título da página (h1). */
  titulo?: boolean;
  /** Com o mês como título, o nome da seção para o leitor de tela: "Lançamentos, dezembro de 2026". */
  secao?: string;
}) {
  const href = (m: string) => (m === mesAtual ? caminho : `${caminho}?mes=${m}`) as never;
  const anterior = adicionarMesesAoMes(mes, -1);
  const proximo = adicionarMesesAoMes(mes, 1);
  const Rotulo = titulo ? 'h1' : 'p';
  return (
    <nav className={estilos.navegadorDeMes} aria-label="Escolher mês">
      <Link
        href={href(anterior)}
        transitionTypes={['mes-anterior']}
        className={classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true })}
        aria-label={`Mês anterior: ${formatarMes(anterior)}`}
      >
        <IconeDoLink>
          <ChevronLeft aria-hidden />
        </IconeDoLink>
      </Link>
      <Rotulo aria-live="polite">
        {secao && <span className="so-leitor">{secao}, </span>}
        {formatarMes(mes)}
      </Rotulo>
      <Link
        href={href(proximo)}
        transitionTypes={['mes-seguinte']}
        className={classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true })}
        aria-label={`Próximo mês: ${formatarMes(proximo)}`}
      >
        <IconeDoLink>
          <ChevronRight aria-hidden />
        </IconeDoLink>
      </Link>
      {mes !== mesAtual && (
        <Link href={href(mesAtual)} transitionTypes={[mesAtual > mes ? 'mes-seguinte' : 'mes-anterior']} className={estilos.hoje}>
          <IconeDoLink>Voltar para hoje</IconeDoLink>
        </Link>
      )}
    </nav>
  );
}

/**
 * Escolha entre poucas opções que mudam a página (período, situação), por link: funciona sem
 * JavaScript, fica no histórico e é a mesma em todas as telas. Enquanto a página nova não chega, a
 * opção tocada já aparece como escolhida. O visto vai em todas e só aparece na escolhida. Tocar a
 * escolhida não faz nada.
 */
export function EscolhaPorLink({
  rotulo,
  opcoes,
  transitionTypes = ['troca-de-filtro'],
}: {
  rotulo: string;
  opcoes: { href: string; rotulo: ReactNode; atual: boolean }[];
  transitionTypes?: string[];
}) {
  return (
    <nav aria-label={rotulo} className={estilos.escolhaPorLink}>
      <ListaQueMostraOFoco className="rolagem-lateral">
        {opcoes.map((o) => (
          <li key={o.href}>
            <LinkDaEscolha href={o.href as never} transitionTypes={transitionTypes} atual={o.atual}>
              <Check aria-hidden />
              {o.rotulo}
            </LinkDaEscolha>
          </li>
        ))}
      </ListaQueMostraOFoco>
    </nav>
  );
}

/** Carregamento de uma tela: o título já aparece, e blocos vazios ocupam o lugar do conteúdo. */
export function CarregandoPagina({ titulo, mensagem }: { titulo?: string; mensagem: string }) {
  return (
    <div aria-busy="true">
      {titulo && <CabecalhoDaPagina titulo={titulo} />}
      <p className="so-leitor" role="status">
        {mensagem}
      </p>
      <div className={estilos.esqueleto} aria-hidden>
        <div className={estilos.blocoPrincipal} />
        <div className={estilos.blocoSecundario} />
      </div>
    </div>
  );
}
