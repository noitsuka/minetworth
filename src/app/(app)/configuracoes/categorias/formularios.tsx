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
import type { CodigoDeAviso } from '../../aviso-da-acao';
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

/**
 * Sem redirecionar, a tela não remonta e a folha pode fechar sozinha; o aviso vai para a URL,
 * onde AvisoDaAcao o mostra como depois de um redirecionamento.
 */
function avisar(codigo: CodigoDeAviso) {
  const url = new URL(window.location.href);
  url.searchParams.set('aviso', codigo);
  window.history.replaceState(null, '', url);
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
  const [estadoDoArquivamento, arquivar] = useActionState(async (anterior: EstadoDoFormulario, dados: FormData) => {
    const resultado = await alternarArquivamento(anterior, dados);
    if (resultado?.ok) avisar('categoria-salva');
    return resultado;
  }, null);
  const recusaDoArquivamento = lerRetorno(estadoDoArquivamento).erroGeral;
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
        <form action={arquivar}>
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
        {recusaDoArquivamento && <div className={estilos.recusaNoMenu}>{recusaDoArquivamento}</div>}
      </MenuDeAcoes>

      {/* Cada formulário vive dentro da folha: ao reabrir, começa sem o erro e os valores do envio anterior. */}
      {aberta === 'edicao' && (
        <Folha titulo={`Editar ${nome}`} aoFechar={aoFechar}>
          {(fechar) => <EdicaoDaCategoria id={id} nome={nome} cor={cor} fechar={fechar} />}
        </Folha>
      )}

      {aberta === 'exclusao' && (
        <Folha titulo={`Excluir ${nome}?`} descricao="Nenhum lançamento ou conta fixa usa esta categoria. Se ela tiver orçamento, ele também sai." aoFechar={aoFechar}>
          {(fechar) => <ExclusaoDaCategoria id={id} fechar={fechar} />}
        </Folha>
      )}
    </>
  );
}

function EdicaoDaCategoria({ id, nome, cor, fechar }: { id: string; nome: string; cor: Cor; fechar: () => void }) {
  const [estado, acao, salvando] = useActionState(async (anterior: EstadoDoFormulario, dados: FormData) => {
    const resultado = await salvar(anterior, dados);
    if (resultado?.ok) {
      avisar('categoria-salva');
      fechar();
    }
    return resultado;
  }, null);
  const { erroGeral, erro, anterior } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado(estado));
  const corEscolhida = (anterior('cor') as Cor | undefined) ?? cor;
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="id" value={id} />
      <CampoTexto rotulo="Nome" name="nome" defaultValue={anterior('nome') ?? nome} maxLength={40} erro={erro('nome')} />
      <GrupoDeOpcoes<Cor> key={`cor:${corEscolhida}`} legenda="Cor" name="cor" valor={corEscolhida} opcoes={OPCOES_DE_COR} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={fechar}>
          Cancelar
        </Botao>
        <Botao type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </Botao>
      </div>
    </form>
  );
}

function ExclusaoDaCategoria({ id, fechar }: { id: string; fechar: () => void }) {
  const [estado, acao, excluindo] = useActionState(excluir, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {lerRetorno(estado).erroGeral}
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
  );
}
