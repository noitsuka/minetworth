'use client';

import { CircleCheck } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import estilos from './aviso-da-acao.module.css';

/**
 * Confirmações depois de um redirecionamento ("Despesa registrada."). A ação manda um
 * código conhecido na URL, nunca texto livre: nada que alguém escreva num link aparece
 * na tela. O parâmetro sai da URL assim que o aviso é lido, para não voltar no recarregar.
 */
export const AVISOS = {
  'despesa-registrada': 'Despesa registrada.',
  'receita-registrada': 'Receita registrada.',
  'transferencia-registrada': 'Transferência registrada.',
  'lancamento-salvo': 'Alterações salvas.',
  'lancamento-excluido': 'Lançamento excluído.',
  'conta-criada': 'Conta criada.',
  'conta-salva': 'Conta atualizada.',
  'cartao-criado': 'Cartão criado.',
  'fatura-paga': 'Pagamento da fatura registrado.',
  'serie-criada': 'Conta fixa criada.',
  'serie-salva': 'Conta fixa atualizada.',
  'importacao-concluida': 'Importação concluída.',
  'importacao-desfeita': 'Importação desfeita.',
  'preferencias-salvas': 'Preferências salvas.',
  'cartao-salvo': 'Cartão atualizado.',
  'conta-arquivada': 'Conta arquivada.',
  'conta-excluida': 'Conta excluída.',
  'saldo-ajustado': 'Saldo ajustado.',
  'estorno-registrado': 'Estorno registrado.',
  'parcelas-canceladas': 'Parcelas futuras canceladas.',
  'saldo-levado': 'Saldo levado para a próxima fatura.',
  'serie-pausada': 'Conta fixa pausada.',
  'serie-retomada': 'Conta fixa retomada.',
  'serie-encerrada': 'Conta fixa encerrada.',
  'serie-excluida': 'Conta fixa excluída.',
  'divida-criada': 'Dívida cadastrada.',
  'divida-salva': 'Dívida atualizada.',
  'divida-quitada': 'Dívida quitada.',
  'divida-excluida': 'Dívida excluída.',
  'meta-criada': 'Meta criada.',
  'meta-salva': 'Meta atualizada.',
  'meta-excluida': 'Meta excluída.',
  'aporte-registrado': 'Movimento da meta registrado.',
  'orcamento-salvo': 'Orçamento salvo.',
  'orcamento-removido': 'Orçamento removido.',
  'categoria-criada': 'Categoria criada.',
  'categoria-salva': 'Categoria atualizada.',
  'categoria-excluida': 'Categoria excluída.',
  'perfil-salvo': 'Perfil atualizado.',
  'senha-alterada': 'Senha alterada.',
  'sessao-encerrada': 'Sessão encerrada.',
  'sessoes-encerradas': 'Outras sessões encerradas.',
  'dois-fatores-ativado': 'Verificação em duas etapas ativada.',
  'dois-fatores-desativado': 'Verificação em duas etapas desativada.',
} as const;

export type CodigoDeAviso = keyof typeof AVISOS;

function Conteudo() {
  const parametros = useSearchParams();
  const caminho = usePathname();
  const roteador = useRouter();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const codigo = parametros.get('aviso');

  useEffect(() => {
    if (!codigo || !(codigo in AVISOS)) return;
    setMensagem(AVISOS[codigo as CodigoDeAviso]);
    const restantes = new URLSearchParams(parametros);
    restantes.delete('aviso');
    roteador.replace(`${caminho}${restantes.size ? `?${restantes}` : ''}` as never, { scroll: false });
    const tempo = setTimeout(() => setMensagem(null), 4000);
    return () => clearTimeout(tempo);
  }, [codigo, caminho, parametros, roteador]);

  return (
    <div role="status" aria-live="polite" className={estilos.regiao}>
      {mensagem && (
        <p className={estilos.aviso}>
          <CircleCheck aria-hidden />
          {mensagem}
        </p>
      )}
    </div>
  );
}

export function AvisoDaAcao() {
  return (
    <Suspense>
      <Conteudo />
    </Suspense>
  );
}
