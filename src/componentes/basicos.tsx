import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import type { Cor } from '@/dominio/categorias';
import { adicionarMesesAoMes, formatarMes } from '@/dominio/datas';
import estilos from './basicos.module.css';
import { classesDeBotao } from './botao';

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

export function Vazio({ icone: Icone, titulo, children, acao }: { icone: LucideIcon; titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className={estilos.vazio}>
      <Icone aria-hidden />
      <h3>{titulo}</h3>
      {children && <p>{children}</p>}
      {acao}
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
  return (
    <span className={`${estilos.etiqueta} ${tom === 'neutro' ? '' : estilos[tom]}`}>
      {Icone && <Icone aria-hidden />}
      {children}
    </span>
  );
}

export function PontoDeCor({ cor }: { cor: Cor | string }) {
  return <span className={estilos.ponto} style={{ '--cor-do-ponto': `var(--cat-${cor})` } as CSSProperties} aria-hidden />;
}

export function BarraDeProgresso({ proporcao, rotulo, cor }: { proporcao: number; rotulo: string; cor?: string }) {
  const limitada = Math.min(Math.max(proporcao, 0), 1);
  return (
    <div
      className={estilos.progresso}
      role="progressbar"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(proporcao * 100)}
      style={{ '--progresso': `${limitada * 100}%`, ...(cor && { '--cor-do-progresso': cor }) } as CSSProperties}
    >
      <span />
    </div>
  );
}

/** Troca de mês por link (funciona sem JavaScript e fica no histórico do navegador). */
export function NavegadorDeMes({
  mes,
  mesAtual,
  caminho,
  titulo = false,
}: {
  mes: string;
  mesAtual: string;
  caminho: string;
  /** Usa o mês como título da página (h1). */
  titulo?: boolean;
}) {
  const href = (m: string) => (m === mesAtual ? caminho : `${caminho}?mes=${m}`) as never;
  const anterior = adicionarMesesAoMes(mes, -1);
  const proximo = adicionarMesesAoMes(mes, 1);
  const Rotulo = titulo ? 'h1' : 'p';
  return (
    <nav className={estilos.navegadorDeMes} aria-label="Escolher mês">
      <Link href={href(anterior)} className={classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true })} aria-label={`Mês anterior: ${formatarMes(anterior)}`}>
        <ChevronLeft aria-hidden />
      </Link>
      <Rotulo aria-live="polite">{formatarMes(mes)}</Rotulo>
      <Link href={href(proximo)} className={classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true })} aria-label={`Próximo mês: ${formatarMes(proximo)}`}>
        <ChevronRight aria-hidden />
      </Link>
      {mes !== mesAtual && (
        <Link href={href(mesAtual)} className={estilos.hoje}>
          Voltar para hoje
        </Link>
      )}
    </nav>
  );
}
