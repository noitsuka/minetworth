'use client';

import { CircleAlert } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { formatarValorParaCampo } from '@/dominio/dinheiro';
import estilos from './campos.module.css';

interface PropsDoCampo {
  rotulo: string;
  erro?: string | undefined;
  ajuda?: ReactNode;
  opcional?: boolean;
}

/**
 * Rótulo, controle, ajuda e erro ligados por id: o leitor de tela anuncia a ajuda e o erro
 * junto com o campo, e o erro aparece em texto, não só em cor.
 */
function Moldura({
  id,
  rotulo,
  erro,
  ajuda,
  opcional,
  children,
}: PropsDoCampo & { id: string; children: ReactNode }) {
  return (
    <div className={estilos.campo}>
      <label htmlFor={id} className={estilos.rotulo}>
        {rotulo}
        {opcional && <span className={estilos.opcional}> (opcional)</span>}
      </label>
      {children}
      {ajuda && !erro && (
        <p id={`${id}-ajuda`} className={estilos.ajuda}>
          {ajuda}
        </p>
      )}
      {erro && (
        <p id={`${id}-erro`} className={estilos.erro}>
          <CircleAlert aria-hidden />
          {erro}
        </p>
      )}
    </div>
  );
}

function descricoes(id: string, erro?: string, ajuda?: ReactNode): string | undefined {
  return erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined;
}

export function CampoTexto({ rotulo, erro, ajuda, opcional, className, ...props }: PropsDoCampo & ComponentProps<'input'>) {
  const id = useId();
  return (
    <Moldura id={id} rotulo={rotulo} erro={erro} ajuda={ajuda} opcional={opcional}>
      <input
        id={id}
        className={[estilos.controle, className].filter(Boolean).join(' ')}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricoes(id, erro, ajuda)}
        required={!opcional}
        {...props}
      />
    </Moldura>
  );
}

export function CampoAreaDeTexto({ rotulo, erro, ajuda, opcional, ...props }: PropsDoCampo & ComponentProps<'textarea'>) {
  const id = useId();
  return (
    <Moldura id={id} rotulo={rotulo} erro={erro} ajuda={ajuda} opcional={opcional}>
      <textarea
        id={id}
        className={estilos.controle}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricoes(id, erro, ajuda)}
        required={!opcional}
        {...props}
      />
    </Moldura>
  );
}

export function CampoSelecao({
  rotulo,
  erro,
  ajuda,
  opcional,
  children,
  ...props
}: PropsDoCampo & ComponentProps<'select'>) {
  const id = useId();
  return (
    <Moldura id={id} rotulo={rotulo} erro={erro} ajuda={ajuda} opcional={opcional}>
      <select
        id={id}
        className={estilos.controle}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricoes(id, erro, ajuda)}
        required={!opcional}
        {...props}
      >
        {children}
      </select>
    </Moldura>
  );
}

/**
 * Valor em reais digitado como nos apps de banco: cada dígito entra pela direita
 * (1, 12, 1,23, 12,34), sem o usuário se preocupar com vírgula. O campo envia o texto
 * formatado ("1.234,56"), que o servidor lê com lerValor; sem JavaScript, a pessoa digita
 * o valor livremente e o servidor lê do mesmo jeito.
 */
export function CampoValor({
  rotulo,
  erro,
  ajuda,
  opcional,
  name,
  valorInicial,
  permitirNegativo = false,
  autoFocus,
  aoMudar,
}: PropsDoCampo & {
  name: string;
  valorInicial?: number | null;
  permitirNegativo?: boolean;
  autoFocus?: boolean;
  /** Para quem precisa do valor enquanto a pessoa digita, como o simulador. */
  aoMudar?: (centavos: number | null) => void;
}) {
  const id = useId();
  const [centavos, setCentavos] = useState<number | null>(valorInicial ?? null);

  function aoDigitar(texto: string) {
    const negativo = permitirNegativo && texto.includes('-');
    const digitos = texto.replace(/\D/g, '').slice(0, 11);
    const valor = digitos ? (negativo ? -Number(digitos) : Number(digitos)) : negativo ? -0 : null;
    setCentavos(valor);
    aoMudar?.(valor);
  }

  const texto =
    centavos === null ? '' : `${Object.is(centavos, -0) || centavos < 0 ? '-' : ''}${formatarValorParaCampo(Math.abs(centavos))}`;

  return (
    <Moldura id={id} rotulo={rotulo} erro={erro} ajuda={ajuda} opcional={opcional}>
      <div className={estilos.comPrefixo}>
        <span className={estilos.prefixo} aria-hidden>
          R$
        </span>
        <input
          id={id}
          name={name}
          className={`${estilos.controle} ${estilos.valor}`}
          inputMode={permitirNegativo ? 'text' : 'numeric'}
          autoComplete="off"
          placeholder="0,00"
          value={texto}
          onChange={(e) => aoDigitar(e.target.value)}
          aria-invalid={erro ? true : undefined}
          aria-describedby={descricoes(id, erro, ajuda)}
          required={!opcional}
          autoFocus={autoFocus}
        />
      </div>
    </Moldura>
  );
}

export function CaixaDeMarcacao({ rotulo, erro, ...props }: { rotulo: ReactNode; erro?: string | undefined } & ComponentProps<'input'>) {
  const id = useId();
  return (
    <div className={estilos.campo}>
      <label className={estilos.marcacao}>
        <input type="checkbox" aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : undefined} {...props} />
        <span>{rotulo}</span>
      </label>
      {erro && (
        <p id={`${id}-erro`} className={estilos.erro}>
          <CircleAlert aria-hidden />
          {erro}
        </p>
      )}
    </div>
  );
}

/** Grupo de opções em pílulas (rádio nativo por baixo, navegável por teclado). */
export function GrupoDeOpcoes<T extends string>({
  legenda,
  name,
  opcoes,
  valor,
  aoMudar,
}: {
  legenda: string;
  name: string;
  opcoes: readonly { valor: T; rotulo: ReactNode }[];
  valor?: T;
  aoMudar?: (valor: T) => void;
}) {
  return (
    <fieldset className={estilos.opcoes}>
      <legend className="so-leitor">{legenda}</legend>
      {opcoes.map((o) => (
        <label key={o.valor} className={estilos.opcao}>
          <input
            type="radio"
            name={name}
            value={o.valor}
            {...(aoMudar ? { checked: valor === o.valor, onChange: () => aoMudar(o.valor) } : { defaultChecked: valor === o.valor })}
          />
          <span>{o.rotulo}</span>
        </label>
      ))}
    </fieldset>
  );
}

