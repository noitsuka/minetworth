'use client';

import { CabecalhoDaPagina } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';

/** Erro inesperado numa tela da área logada. Fica dentro do layout, então o menu continua de pé. */
export default function ErroNaAreaLogada({ error, retry }: { error: unknown; retry: () => void }) {
  const codigo = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null;
  return (
    <CabecalhoDaPagina
      titulo="Algo deu errado nesta tela"
      descricao={
        <>
          Tente de novo. Se você estava salvando algo, confira se a alteração já aparece antes de repetir, para não registrar duas vezes. Se o erro continuar, volte mais tarde.
          {codigo && (
            <>
              {' '}
              Código do erro: <code>{codigo}</code>.
            </>
          )}
        </>
      }
      acoes={
        <>
          <Botao onClick={() => retry()}>Tentar de novo</Botao>
          <LinkDeBotao href="/painel" variante="secundario">
            Ir para o painel
          </LinkDeBotao>
        </>
      }
    />
  );
}
