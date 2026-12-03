import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { Botao } from '@/componentes/botao';
import { arquivar, excluir } from './acoes';
import { ConfirmacaoComErro } from './confirmacao-com-erro';
import estilos from './contas.module.css';

/** Rodapé das páginas de conta e de cartão. */
export function ArquivarOuExcluir({ id, arquivada, cartao }: { id: string; arquivada: boolean; cartao: boolean }) {
  const nome = cartao ? 'cartão' : 'conta';
  return (
    <div className={estilos.rodape}>
      <form action={arquivar}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="arquivada" value={String(!arquivada)} />
        <Botao type="submit" variante="secundario" pequeno>
          {arquivada ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
          {arquivada ? `Reativar ${nome}` : `Arquivar ${nome}`}
        </Botao>
      </form>
      <ConfirmacaoComErro
        acao={excluir}
        campos={{ id }}
        rotulo={
          <>
            <Trash2 aria-hidden />
            Excluir {nome}
          </>
        }
        titulo={cartao ? 'Excluir este cartão?' : 'Excluir esta conta?'}
        descricao={
          cartao
            ? 'O cartão, as faturas e todas as compras dele serão apagados. Não dá para desfazer. Para só tirar o cartão da lista, arquive.'
            : 'A conta e todos os lançamentos dela serão apagados. Não dá para desfazer. Para só tirar a conta da lista, arquive.'
        }
        confirmar="Excluir"
      />
    </div>
  );
}
