'use client';

import { Archive, ArchiveRestore, Pencil, Trash2 } from 'lucide-react';
import { useActionState, useRef, useState } from 'react';
import { PontoDeCor } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto, GrupoDeOpcoes } from '@/componentes/campos';
import { Folha, MenuDeAcoes } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { CORES, type Cor, ROTULOS_DAS_CORES } from '@/dominio/categorias';
import { lerRetorno } from '../../contas/formulario-de-conta';
import type { EstadoDoFormulario } from '../../resultado';
import estilos from '../configuracoes.module.css';
import { alternarArquivamento, criar, excluir, salvar } from './acoes';

const OPCOES_DE_COR = CORES.map((cor) => ({
  valor: cor,
  rotulo: (
    <>
      <PontoDeCor cor={cor} />
      {ROTULOS_DAS_CORES[cor]}
    </>
  ),
}));

const recusado = (estado: EstadoDoFormulario) => Boolean(estado && !estado.ok);

export function NovaCategoria() {
  const [estado, acao, pendente] = useActionState(criar, null);
  const { erroGeral, erro, anterior } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado(estado));
  // O React limpa o formulário depois do envio; a chave com o valor enviado remonta tipo e cor com ele.
  const tipo = anterior('tipo') ?? 'despesa';
  const cor = (anterior('cor') as Cor | undefined) ?? 'jade';
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <div className={estilos.duplo}>
        <CampoTexto rotulo="Nome" name="nome" maxLength={40} defaultValue={anterior('nome')} erro={erro('nome')} placeholder="Ex.: Pets" />
        <CampoSelecao key={`tipo:${tipo}`} rotulo="Tipo" name="tipo" defaultValue={tipo} erro={erro('tipo')}>
          <option value="despesa">Despesa</option>
          <option value="receita">Receita</option>
        </CampoSelecao>
      </div>
      <GrupoDeOpcoes<Cor> key={`cor:${cor}`} legenda="Cor" name="cor" valor={cor} opcoes={OPCOES_DE_COR} />
      <div className={estilos.acoes}>
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Criando…' : 'Criar categoria'}
        </Botao>
      </div>
    </form>
  );
}


/** Menu de uma categoria: editar, arquivar ou reativar e, se nada a usa, excluir. */
export function AcoesDaCategoria({
  categoria: { id, nome, cor, arquivada },
  emUso,
}: {
  categoria: { id: string; nome: string; cor: Cor; arquivada: boolean };
  emUso: boolean;
}) {
  const [aberta, setAberta] = useState<'edicao' | 'exclusao' | null>(null);
  const botaoDoMenu = useRef<HTMLButtonElement>(null);
  const [estadoDaEdicao, salvarEdicao, salvando] = useActionState(salvar, null);
  const [estadoDaExclusao, confirmarExclusao, excluindo] = useActionState(excluir, null);
  const edicao = lerRetorno(estadoDaEdicao);
  const exclusao = lerRetorno(estadoDaExclusao);
  const formularioDaEdicao = useFocoNoErro(estadoDaEdicao, recusado(estadoDaEdicao));
  const formularioDaExclusao = useFocoNoErro(estadoDaExclusao, recusado(estadoDaExclusao));
  const corDaEdicao = (edicao.anterior('cor') as Cor | undefined) ?? cor;
  // O item que abriu o diálogo ficou no menu já fechado: o foco volta para o botão do menu.
  const aoFechar = () => {
    setAberta(null);
    botaoDoMenu.current?.focus();
  };

  return (
    <>
      <MenuDeAcoes rotulo={`Ações de ${nome}`} ref={botaoDoMenu}>
        <button type="button" onClick={() => setAberta('edicao')}>
          <Pencil aria-hidden />
          Editar
        </button>
        <form action={alternarArquivamento}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="arquivada" value={arquivada ? 'nao' : 'sim'} />
          <button type="submit">
            {arquivada ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {arquivada ? 'Reativar' : 'Arquivar'}
          </button>
        </form>
        {!emUso && (
          <button type="button" className={estilosDoDialogo.perigoso} onClick={() => setAberta('exclusao')}>
            <Trash2 aria-hidden />
            Excluir
          </button>
        )}
      </MenuDeAcoes>

      {aberta === 'edicao' && (
        <Folha titulo={`Editar ${nome}`} aoFechar={aoFechar}>
          {(fechar) => (
            <form ref={formularioDaEdicao} action={salvarEdicao} className={estilos.formulario}>
              {edicao.erroGeral}
              <input type="hidden" name="id" value={id} />
              <CampoTexto rotulo="Nome" name="nome" defaultValue={edicao.anterior('nome') ?? nome} maxLength={40} erro={edicao.erro('nome')} />
              <GrupoDeOpcoes<Cor> key={`cor:${corDaEdicao}`} legenda="Cor" name="cor" valor={corDaEdicao} opcoes={OPCOES_DE_COR} />
              <div className={estilosDoDialogo.acoes}>
                <Botao variante="secundario" onClick={fechar}>
                  Cancelar
                </Botao>
                <Botao type="submit" disabled={salvando}>
                  {salvando ? 'Salvando…' : 'Salvar'}
                </Botao>
              </div>
            </form>
          )}
        </Folha>
      )}

      {aberta === 'exclusao' && (
        <Folha titulo={`Excluir ${nome}?`} descricao="Nenhum lançamento ou conta fixa usa esta categoria. Se ela tiver orçamento, ele também sai." aoFechar={aoFechar}>
          {(fechar) => (
            <form ref={formularioDaExclusao} action={confirmarExclusao} className={estilos.formulario}>
              {exclusao.erroGeral}
              <input type="hidden" name="id" value={id} />
              <div className={estilosDoDialogo.acoes}>
                <Botao variante="secundario" onClick={fechar}>
                  Cancelar
                </Botao>
                <Botao type="submit" variante="perigo" disabled={excluindo}>
                  {excluindo ? 'Excluindo…' : 'Excluir'}
                </Botao>
              </div>
            </form>
          )}
        </Folha>
      )}
    </>
  );
}
