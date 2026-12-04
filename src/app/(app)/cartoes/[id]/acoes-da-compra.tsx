'use client';

import { CalendarX2, Pencil, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useActionState, useRef, useState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import { Folha, MenuDeAcoes } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { textoDoValor } from '@/componentes/valor';
import estilos from '../../contas/contas.module.css';
import { lerRetorno } from '../../contas/formulario-de-conta';
import type { EstadoDoFormulario } from '../../resultado';
import { cancelarParcelas, estornarCompra } from '../acoes';

/** Menu de uma compra da fatura: editar, estornar (total ou parcial) e cancelar as parcelas futuras. */
export function AcoesDaCompra({
  compra: { id, descricao, aEstornar, parcelamentoId },
  cartaoId,
  fatura,
  hoje,
  editar,
}: {
  /** `aEstornar`: o valor da compra menos os estornos já registrados. */
  compra: { id: string; descricao: string; aEstornar: number; parcelamentoId: string | null };
  cartaoId: string;
  fatura: string;
  hoje: string;
  /** Página de edição do lançamento, com a volta para esta fatura. */
  editar: string;
}) {
  const [aberta, setAberta] = useState<'estorno' | 'cancelamento' | null>(null);
  const botaoDoMenu = useRef<HTMLButtonElement>(null);
  // Chamado quando a folha já fechou: o item que a abriu ficou no menu fechado, então o foco
  // volta para o botão do menu.
  const aoFechar = () => {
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
        {aEstornar > 0 && (
          <button type="button" onClick={() => setAberta('estorno')}>
            <Undo2 aria-hidden />
            Estornar
          </button>
        )}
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
          aoFechar={aoFechar}
        >
          {(fechar) => <EstornoDaCompra id={id} aEstornar={aEstornar} hoje={hoje} volta={volta} aoCancelar={fechar} />}
        </Folha>
      )}

      {aberta === 'cancelamento' && parcelamentoId && (
        <Folha
          titulo="Cancelar parcelas futuras?"
          descricao="As parcelas desta compra na fatura aberta e nas seguintes saem das faturas, e o limite volta a ficar livre. As de faturas já fechadas continuam; para elas, use Estornar. Os estornos das parcelas canceladas saem junto. Se algum deles está numa fatura já fechada, ela perde o crédito e pode voltar a ter saldo a pagar. O total do cartão não aumenta: a parcela estornada também sai."
          aoFechar={aoFechar}
        >
          {(fechar) => <CancelamentoDasParcelas parcelamentoId={parcelamentoId} volta={volta} aoCancelar={fechar} />}
        </Folha>
      )}
    </>
  );
}

// Os formulários ficam dentro da folha, e não em AcoesDaCompra, para o erro do último envio sair junto com a folha ao fechar.

function EstornoDaCompra({
  id,
  aEstornar,
  hoje,
  volta,
  aoCancelar,
}: {
  id: string;
  aEstornar: number;
  hoje: string;
  volta: ReactNode;
  aoCancelar: () => void;
}) {
  const [estado, estornar, estornando] = useActionState<EstadoDoFormulario, FormData>(estornarCompra, null);
  const { erroGeral, erro, anterior, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={estornar} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="id" value={id} />
      {volta}
      <CampoValor
        rotulo="Valor estornado"
        name="valor"
        valorInicial={aEstornar}
        erro={erro('valor')}
        ajuda={`Pode ser parcial, até ${textoDoValor(aEstornar)}.`}
      />
      <CampoTexto rotulo="Data do estorno" name="data" type="date" defaultValue={anterior('data') ?? hoje} erro={erro('data')} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        <Botao type="submit" disabled={estornando}>
          {estornando ? 'Registrando…' : 'Registrar estorno'}
        </Botao>
      </div>
    </form>
  );
}

function CancelamentoDasParcelas({ parcelamentoId, volta, aoCancelar }: { parcelamentoId: string; volta: ReactNode; aoCancelar: () => void }) {
  const [estado, cancelar, cancelando] = useActionState<EstadoDoFormulario, FormData>(cancelarParcelas, null);
  const { erroGeral, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={cancelar} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="parcelamentoId" value={parcelamentoId} />
      {volta}
      <div className={estilosDoDialogo.acoes}>
        {/* "Voltar", e não "Cancelar", para não competir com "Cancelar parcelas". */}
        <Botao variante="secundario" onClick={aoCancelar}>
          Voltar
        </Botao>
        <Botao type="submit" variante="perigo" disabled={cancelando}>
          {cancelando ? 'Cancelando…' : 'Cancelar parcelas'}
        </Botao>
      </div>
    </form>
  );
}
