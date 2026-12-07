'use client';

// Peças comuns aos formulários em diálogo. Ficam fora de contas/formulario-de-conta.tsx para quem
// só precisa delas (o "Pagar fatura" do painel) não carregar o formulário de conta inteiro.

import type { ReactNode } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import type { EstadoDoFormulario } from './resultado';

/** O que voltou do último envio: erro geral (já como aviso), erro de cada campo e o que a pessoa digitou. */
export function lerRetorno(estado: EstadoDoFormulario) {
  const falhou = estado && !estado.ok ? estado : null;
  return {
    erroGeral: falhou?.erro ? (
      <Aviso tom="alerta" papel="alert">
        {falhou.erro}
      </Aviso>
    ) : null,
    erro: (campo: string) => falhou?.campos?.[campo],
    anterior: (campo: string) => falhou?.valores?.[campo],
    recusado: falhou !== null,
  };
}

/** O botão de enviar; num diálogo (com `aoCancelar`), vem depois de Cancelar, alinhados à direita como nas confirmações. */
export function BotoesDoFormulario({ aoCancelar, children }: { aoCancelar?: () => void; children: ReactNode }) {
  if (!aoCancelar) return children;
  return (
    <div className={estilosDoDialogo.acoes}>
      <Botao variante="secundario" onClick={aoCancelar}>
        Cancelar
      </Botao>
      {children}
    </div>
  );
}
