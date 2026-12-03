'use client';

import { CalendarX2, Pencil, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useActionState, useEffect, useId, useRef, useState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import { MenuDeAcoes } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import estilos from '../../contas/contas.module.css';
import { lerRetorno } from '../../contas/formulario-de-conta';
import type { EstadoDoFormulario } from '../../resultado';
import { cancelarParcelas, estornarCompra } from '../acoes';

/**
 * Diálogo aberto por um item do menu. O Dialogo compartilhado traz o próprio botão; este
 * existe só enquanto está aberto: fechar (Esc, fundo, X ou Voltar) o tira da página.
 */
function Folha({ titulo, descricao, aoFechar, children }: { titulo: string; descricao: string; aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={estilosDoDialogo.dialogo}
      aria-labelledby={id}
      onClose={aoFechar}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className={estilosDoDialogo.conteudo}>
        <header className={estilosDoDialogo.topo}>
          <h2 id={id}>{titulo}</h2>
          <button type="button" className={estilosDoDialogo.fechar} onClick={aoFechar} aria-label="Fechar">
            <X aria-hidden />
          </button>
        </header>
        <p className={estilosDoDialogo.descricao}>{descricao}</p>
        {children}
      </div>
    </dialog>
  );
}

/** Menu de uma compra da fatura: editar, estornar (total ou parcial) e cancelar as parcelas futuras. */
export function AcoesDaCompra({
  compra: { id, descricao, valor, parcelamentoId },
  cartaoId,
  fatura,
  hoje,
  editar,
}: {
  compra: { id: string; descricao: string; valor: number; parcelamentoId: string | null };
  cartaoId: string;
  fatura: string;
  hoje: string;
  /** Página de edição do lançamento, com a volta para esta fatura. */
  editar: string;
}) {
  const [aberta, setAberta] = useState<'estorno' | 'cancelamento' | null>(null);
  const botaoDoMenu = useRef<HTMLButtonElement>(null);
  const [estadoDoEstorno, estornar, estornando] = useActionState<EstadoDoFormulario, FormData>(estornarCompra, null);
  const [estadoDoCancelamento, cancelar, cancelando] = useActionState<EstadoDoFormulario, FormData>(cancelarParcelas, null);
  const estorno = lerRetorno(estadoDoEstorno);
  const cancelamento = lerRetorno(estadoDoCancelamento);
  // O item que abriu o diálogo ficou no menu já fechado: o foco volta para o botão do menu.
  const fechar = () => {
    setAberta(null);
    botaoDoMenu.current?.focus();
  };
  const volta = (
    <>
      <input type="hidden" name="cartaoId" value={cartaoId} />
      <input type="hidden" name="fatura" value={fatura} />
    </>
  );

  return (
    <>
      <MenuDeAcoes rotulo={`Ações da compra ${descricao}`} ref={botaoDoMenu}>
        <Link href={editar as never}>
          <Pencil aria-hidden />
          Editar compra
        </Link>
        <button type="button" onClick={() => setAberta('estorno')}>
          <Undo2 aria-hidden />
          Estornar
        </button>
        {parcelamentoId && (
          <button type="button" className={estilosDoDialogo.perigoso} onClick={() => setAberta('cancelamento')}>
            <CalendarX2 aria-hidden />
            Cancelar parcelas futuras
          </button>
        )}
      </MenuDeAcoes>

      {aberta === 'estorno' && (
        <Folha
          titulo="Estornar compra"
          descricao="O crédito entra na fatura aberta na data do estorno e reduz o gasto da categoria. A compra continua no histórico."
          aoFechar={fechar}
        >
          <form action={estornar} className={estilos.formulario}>
            {estorno.erroGeral}
            <input type="hidden" name="id" value={id} />
            {volta}
            <CampoValor rotulo="Valor estornado" name="valor" valorInicial={-valor} erro={estorno.erro('valor')} ajuda="Pode ser parcial, até o valor da compra." />
            <CampoTexto rotulo="Data do estorno" name="data" type="date" defaultValue={estorno.anterior('data') ?? hoje} erro={estorno.erro('data')} />
            <div className={estilosDoDialogo.acoes}>
              <Botao variante="secundario" onClick={fechar}>
                Voltar
              </Botao>
              <Botao type="submit" disabled={estornando}>
                {estornando ? 'Registrando…' : 'Registrar estorno'}
              </Botao>
            </div>
          </form>
        </Folha>
      )}

      {aberta === 'cancelamento' && parcelamentoId && (
        <Folha
          titulo="Cancelar parcelas futuras?"
          descricao="As parcelas desta compra na fatura aberta e nas seguintes saem das faturas, e o limite volta a ficar livre. As de faturas já fechadas continuam; para elas, use Estornar."
          aoFechar={fechar}
        >
          {cancelamento.erroGeral}
          <form action={cancelar} className={estilosDoDialogo.acoes}>
            <input type="hidden" name="parcelamentoId" value={parcelamentoId} />
            {volta}
            <Botao variante="secundario" onClick={fechar}>
              Voltar
            </Botao>
            <Botao type="submit" variante="perigo" disabled={cancelando}>
              {cancelando ? 'Cancelando…' : 'Cancelar parcelas'}
            </Botao>
          </form>
        </Folha>
      )}
    </>
  );
}
