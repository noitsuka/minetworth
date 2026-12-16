'use client';

import { Archive, CircleCheck, Pencil, Trash2 } from 'lucide-react';
import { type ReactNode, useActionState, useId, useRef, useState } from 'react';
import { Aviso, PontoDeCor } from '@/componentes/basicos';
import { Botao, type VarianteDeBotao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoSelecao, CampoTexto, CampoValor, GrupoDeOpcoes } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Dialogo, Folha, MenuDeAcoes } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { CORES, type Cor, ROTULOS_DAS_CORES } from '@/dominio/categorias';
import { adicionarMesesAoMes, formatarMes } from '@/dominio/datas';
import type { EstadoDoFormulario } from '../resultado';
import {
  alterarSituacaoDaMeta,
  criarDivida,
  excluirDivida,
  excluirMeta,
  informarSaldo,
  movimentarMeta,
  quitarDivida,
  registrarPagamento,
  removerOrcamento,
  salvarMeta,
  salvarOrcamento,
} from './acoes';
import estilos from './planejamento.module.css';

type Acao = (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;

interface Opcao {
  id: string;
  nome: string;
}

interface Gatilho {
  rotulo: ReactNode;
  variante?: VarianteDeBotao;
  /** Falso na ação principal de criar da tela, que tem o tamanho normal dos botões. */
  pequeno?: boolean;
}

const erroDe = (estado: EstadoDoFormulario, campo: string) => (estado && !estado.ok ? estado.campos?.[campo] : undefined);
const enviado = (estado: EstadoDoFormulario, campo: string) => (estado && !estado.ok ? estado.valores?.[campo] : undefined);
// O React limpa o formulário depois de cada envio, e select e rádio voltam ao valor com que foram
// montados. A chave com o valor enviado os remonta já com ele quando o servidor devolve um erro.
// Antes do primeiro erro a chave fica sem valor: enviar o vazio ("Nas contas do dia a dia") ao
// editar uma meta guardada numa conta também precisa remontar o select.
const chave = (estado: EstadoDoFormulario, campo: string) => (estado && !estado.ok ? `${campo}:${estado.valores?.[campo] ?? ''}` : campo);

/**
 * Botão que abre um diálogo com o formulário de uma Server Action. O erro aparece no
 * diálogo; no sucesso a ação redireciona, o Next remonta a página e o diálogo fecha.
 */
function DialogoDeFormulario({
  acao,
  rotulo,
  variante = 'secundario',
  pequeno,
  titulo,
  descricao,
  confirmar,
  children,
}: Gatilho & {
  acao: Acao;
  titulo: string;
  descricao?: ReactNode;
  confirmar: string;
  children: (estado: EstadoDoFormulario) => ReactNode;
}) {
  return (
    <Dialogo rotuloDoBotao={rotulo} varianteDoBotao={variante} botaoPequeno={pequeno} titulo={titulo} descricao={descricao}>
      {(fechar) => <Formulario acao={acao} confirmar={confirmar} fechar={fechar} campos={children} />}
    </Dialogo>
  );
}

function Formulario({
  acao,
  confirmar,
  fechar,
  campos,
}: {
  acao: Acao;
  confirmar: string;
  fechar: () => void;
  campos: (estado: EstadoDoFormulario) => ReactNode;
}) {
  const [estado, enviar, pendente] = useActionState(acao, null);
  const formulario = useFocoNoErro(estado, Boolean(estado && !estado.ok));
  return (
    <form ref={formulario} action={enviar} className={estilos.formulario}>
      {estado && !estado.ok && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro ?? 'Corrija os campos indicados abaixo.'}
        </Aviso>
      )}
      {campos(estado)}
      <div className={estilos.rodapeDoFormulario}>
        <Botao variante="secundario" onClick={fechar}>
          Cancelar
        </Botao>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          {confirmar}
        </Botao>
      </div>
    </form>
  );
}

interface FolhaDoMenu {
  titulo: string;
  descricao?: ReactNode;
  conteudo: (fechar: () => void) => ReactNode;
}

/**
 * Menu "…" de uma linha do planejamento. Um item de menu não pode abrir um <dialog> que mora dentro
 * do menu, que fecha junto: os itens abrem folhas, e o foco volta ao botão do menu quando elas fecham.
 */
function MenuComFolhas<Nome extends string>({
  rotulo,
  folhas,
  children,
}: {
  rotulo: string;
  folhas: Partial<Record<Nome, FolhaDoMenu>>;
  children: (abrir: (nome: Nome) => void) => ReactNode;
}) {
  const [aberta, setAberta] = useState<Nome | null>(null);
  const botaoDoMenu = useRef<HTMLButtonElement>(null);
  const folha = aberta && folhas[aberta];
  return (
    <>
      <MenuDeAcoes rotulo={rotulo} ref={botaoDoMenu}>
        {children(setAberta)}
      </MenuDeAcoes>
      {folha && (
        <Folha
          titulo={folha.titulo}
          descricao={folha.descricao}
          aoFechar={() => {
            setAberta(null);
            botaoDoMenu.current?.focus();
          }}
        >
          {folha.conteudo}
        </Folha>
      )}
    </>
  );
}

/** Confirmação de exclusão dentro da folha; a recusa do servidor aparece acima dos botões. */
function Exclusao({ acao, campos, confirmar, fechar }: { acao: Acao; campos: Record<string, string>; confirmar: string; fechar: () => void }) {
  const [estado, enviar, pendente] = useActionState(acao, null);
  return (
    <form action={enviar} className={estilos.formulario}>
      {estado && !estado.ok && estado.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      {Object.entries(campos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      <div className={estilos.rodapeDoFormulario}>
        <Botao variante="secundario" onClick={fechar}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="perigo" pendente={pendente} rotuloPendente="Excluindo…">
          {confirmar}
        </Botao>
      </div>
    </form>
  );
}

function CampoDeData({ estado, nome, rotulo, hoje, ateHoje = true }: { estado: EstadoDoFormulario; nome: string; rotulo: string; hoje: string; ateHoje?: boolean }) {
  return (
    <CampoTexto
      rotulo={rotulo}
      name={nome}
      type="date"
      max={ateHoje ? hoje : undefined}
      defaultValue={enviado(estado, nome) ?? hoje}
      erro={erroDe(estado, nome)}
    />
  );
}

function CampoDeConta({ estado, contas, opcional, ajuda }: { estado: EstadoDoFormulario; contas: Opcao[]; opcional?: boolean; ajuda?: string }) {
  return (
    <CampoSelecao
      key={chave(estado, 'contaId')}
      rotulo="Conta"
      name="contaId"
      opcional={opcional}
      ajuda={ajuda}
      defaultValue={enviado(estado, 'contaId')}
      erro={erroDe(estado, 'contaId')}
    >
      {contas.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nome}
        </option>
      ))}
    </CampoSelecao>
  );
}

/** Rótulo visível de um grupo de opções; o leitor de tela já ouve a legenda do grupo. */
function RotuloDoGrupo({ children }: { children: string }) {
  return (
    <span className={estilosDosCampos.rotulo} aria-hidden>
      {children}
    </span>
  );
}

// Orçamentos

export function DialogoDeOrcamento({
  mes,
  categorias,
  ...gatilho
}: Gatilho & {
  mes: string;
  /** Com uma só, a categoria fica fixa; com várias, a pessoa escolhe. */
  categorias: Opcao[];
}) {
  const [fixa] = categorias.length === 1 ? categorias : [];
  return (
    <DialogoDeFormulario
      {...gatilho}
      acao={salvarOrcamento}
      titulo={fixa ? `Orçamento de ${fixa.nome}` : 'Definir orçamento'}
      confirmar="Salvar orçamento"
    >
      {(estado) => <CamposDoOrcamento estado={estado} mes={mes} categorias={categorias} fixa={fixa} />}
    </DialogoDeFormulario>
  );
}

/** Editar e excluir o orçamento de uma categoria, no menu "…" da linha. */
export function AcoesDoOrcamento({ mes, categoria, valor }: { mes: string; categoria: Opcao; valor: number }) {
  return (
    <MenuComFolhas
      rotulo={`Ações do orçamento de ${categoria.nome}`}
      folhas={{
        edicao: {
          titulo: `Orçamento de ${categoria.nome}`,
          conteudo: (fechar) => (
            <Formulario
              acao={salvarOrcamento}
              confirmar="Salvar orçamento"
              fechar={fechar}
              campos={(estado) => <CamposDoOrcamento estado={estado} mes={mes} categorias={[categoria]} fixa={categoria} valor={valor} />}
            />
          ),
        },
        exclusao: {
          titulo: `Excluir o orçamento de ${categoria.nome}?`,
          descricao: `Ele deixa de valer a partir de ${formatarMes(mes)}, inclusive valores já definidos para os meses seguintes. Os meses anteriores ficam como estavam.`,
          conteudo: (fechar) => <Exclusao acao={removerOrcamento} campos={{ categoriaId: categoria.id, mes }} confirmar="Excluir orçamento" fechar={fechar} />,
        },
      }}
    >
      {(abrir) => (
        <>
          <button type="button" onClick={() => abrir('edicao')}>
            <Pencil aria-hidden />
            Editar
          </button>
          <button type="button" className={estilosDoDialogo.perigoso} onClick={() => abrir('exclusao')}>
            <Trash2 aria-hidden />
            Excluir
          </button>
        </>
      )}
    </MenuComFolhas>
  );
}

function CamposDoOrcamento({
  estado,
  mes,
  categorias,
  fixa,
  valor,
}: {
  estado: EstadoDoFormulario;
  mes: string;
  categorias: Opcao[];
  fixa?: Opcao;
  valor?: number;
}) {
  const explicacao = useId();
  return (
    <>
      <input type="hidden" name="mes" value={mes} />
      {fixa ? (
        <input type="hidden" name="categoriaId" value={fixa.id} />
      ) : (
        <CampoSelecao
          key={chave(estado, 'categoriaId')}
          rotulo="Categoria"
          name="categoriaId"
          defaultValue={enviado(estado, 'categoriaId')}
          erro={erroDe(estado, 'categoriaId')}
        >
          <option value="">Escolha uma categoria</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </CampoSelecao>
      )}
      <CampoValor rotulo="Valor planejado para o mês" name="valor" valorInicial={valor} erro={erroDe(estado, 'valor')} />
      <div>
        <CaixaDeMarcacao
          name="somenteEsteMes"
          rotulo={`Só para ${formatarMes(mes)}`}
          defaultChecked={enviado(estado, 'somenteEsteMes') === 'on'}
          aria-describedby={explicacao}
        />
        <p id={explicacao} className={estilos.nota}>
          Marcado, o orçamento volta ao que era antes em {formatarMes(adicionarMesesAoMes(mes, 1), 'nomeDoMes')}. Sem marcar, o valor vale
          de {formatarMes(mes, 'nomeDoMes')} em diante, até você mudar.
        </p>
      </div>
    </>
  );
}

// Metas

/** Concluir, arquivar e reativar: uma recusa aparece junto aos botões, que vêm como filhos. */
export function SituacaoDaMeta({ metaId, children }: { metaId: string; children: ReactNode }) {
  const [estado, enviar] = useActionState(alterarSituacaoDaMeta, null);
  return (
    <form action={enviar}>
      <input type="hidden" name="metaId" value={metaId} />
      {children}
      {estado && !estado.ok && estado.erro && (
        <p role="alert" className={estilos.erro}>
          {estado.erro}
        </p>
      )}
    </form>
  );
}

interface MetaEditavel {
  id: string;
  nome: string;
  valorAlvo: number;
  dataAlvo: string | null;
  cor: string;
  contaId: string | null;
}

export function DialogoDeNovaMeta({
  contas,
  hoje,
  ...gatilho
}: Gatilho & {
  /** Contas onde o dinheiro pode estar guardado, sem cartões. */
  contas: Opcao[];
  hoje: string;
}) {
  return (
    <DialogoDeFormulario
      {...gatilho}
      acao={salvarMeta}
      titulo="Nova meta"
      descricao="Separe dinheiro para um objetivo. Guardado nas contas do dia a dia, ele deixa de contar no livre para gastar."
      confirmar="Criar meta"
    >
      {(estado) => <CamposDaMeta estado={estado} contas={contas} hoje={hoje} />}
    </DialogoDeFormulario>
  );
}

/** Editar, concluir, arquivar e excluir uma meta ativa, no menu "…"; guardar e retirar ficam à vista. */
export function AcoesDaMeta({ meta, contas, hoje }: { meta: MetaEditavel; contas: Opcao[]; hoje: string }) {
  return (
    <MenuComFolhas
      rotulo={`Mais ações de ${meta.nome}`}
      folhas={{
        edicao: {
          titulo: `Editar ${meta.nome}`,
          conteudo: (fechar) => (
            <Formulario acao={salvarMeta} confirmar="Salvar meta" fechar={fechar} campos={(estado) => <CamposDaMeta estado={estado} meta={meta} contas={contas} hoje={hoje} />} />
          ),
        },
        exclusao: {
          titulo: `Excluir a meta ${meta.nome}?`,
          descricao: 'Os valores guardados e retirados saem junto. O dinheiro nas contas não muda.',
          conteudo: (fechar) => <Exclusao acao={excluirMeta} campos={{ metaId: meta.id }} confirmar="Excluir meta" fechar={fechar} />,
        },
      }}
    >
      {(abrir) => (
        <>
          <button type="button" onClick={() => abrir('edicao')}>
            <Pencil aria-hidden />
            Editar
          </button>
          <SituacaoDaMeta metaId={meta.id}>
            <button type="submit" name="situacao" value="concluida">
              <CircleCheck aria-hidden />
              Marcar como concluída
            </button>
            <button type="submit" name="situacao" value="arquivada">
              <Archive aria-hidden />
              Arquivar
            </button>
          </SituacaoDaMeta>
          <button type="button" className={estilosDoDialogo.perigoso} onClick={() => abrir('exclusao')}>
            <Trash2 aria-hidden />
            Excluir
          </button>
        </>
      )}
    </MenuComFolhas>
  );
}

function CamposDaMeta({ estado, meta, contas, hoje }: { estado: EstadoDoFormulario; meta?: MetaEditavel; contas: Opcao[]; hoje: string }) {
  return (
    <>
      {meta && <input type="hidden" name="id" value={meta.id} />}
      <CampoTexto
        rotulo="Nome"
        name="nome"
        maxLength={60}
        placeholder="Ex.: Reserva de emergência"
        defaultValue={enviado(estado, 'nome') ?? meta?.nome}
        erro={erroDe(estado, 'nome')}
      />
      <CampoValor rotulo="Quanto quer juntar" name="valorAlvo" valorInicial={meta?.valorAlvo} erro={erroDe(estado, 'valorAlvo')} />
      {!meta && (
        <CampoValor
          rotulo="Já guardado"
          name="jaGuardado"
          opcional
          erro={erroDe(estado, 'jaGuardado')}
          ajuda="O que você já separou para ela. Nada sai da conta: o valor só deixa de contar no livre para gastar."
        />
      )}
      <CampoTexto
        rotulo="Data-alvo"
        name="dataAlvo"
        type="date"
        opcional
        min={hoje}
        defaultValue={enviado(estado, 'dataAlvo') ?? meta?.dataAlvo ?? ''}
        erro={erroDe(estado, 'dataAlvo')}
        ajuda="Com data, o app calcula quanto guardar por mês."
      />
      <CampoSelecao
        key={chave(estado, 'contaId')}
        rotulo="Onde o dinheiro fica"
        name="contaId"
        opcional
        defaultValue={enviado(estado, 'contaId') ?? meta?.contaId ?? ''}
        erro={erroDe(estado, 'contaId')}
        ajuda="Numa conta de investimento, o dinheiro já saiu do dia a dia e não é descontado de novo do livre para gastar."
      >
        <option value="">Nas contas do dia a dia</option>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <div className={estilosDosCampos.campo}>
        <RotuloDoGrupo>Cor</RotuloDoGrupo>
        <GrupoDeOpcoes
          legenda="Cor"
          name="cor"
          valor={(enviado(estado, 'cor') ?? meta?.cor ?? 'jade') as Cor}
          opcoes={CORES.map((cor) => ({
            valor: cor,
            rotulo: (
              <>
                <PontoDeCor cor={cor} />
                {ROTULOS_DAS_CORES[cor]}
              </>
            ),
          }))}
        />
      </div>
    </>
  );
}

export function DialogoDeMovimento({
  meta,
  tipo,
  hoje,
  investida = false,
  ...gatilho
}: Gatilho & {
  meta: Opcao;
  tipo: 'aporte' | 'retirada';
  hoje: string;
  /** Meta guardada numa conta de investimento: o livre para gastar não muda. */
  investida?: boolean;
}) {
  const aporte = tipo === 'aporte';
  return (
    <DialogoDeFormulario
      {...gatilho}
      acao={movimentarMeta}
      titulo={aporte ? `Guardar em ${meta.nome}` : `Retirar de ${meta.nome}`}
      descricao={
        investida
          ? 'Registra quanto do investimento é desta meta. Para mover dinheiro entre contas, registre uma transferência.'
          : aporte
            ? 'O dinheiro continua na sua conta. Ele só fica guardado para a meta e deixa de contar no livre para gastar do painel.'
            : 'Nada sai da sua conta. O valor deixa de ficar guardado na meta e volta a contar no livre para gastar do painel.'
      }
      confirmar={aporte ? 'Guardar' : 'Retirar'}
    >
      {(estado) => (
        <>
          <input type="hidden" name="metaId" value={meta.id} />
          <input type="hidden" name="tipo" value={tipo} />
          <CampoValor rotulo={aporte ? 'Valor a guardar' : 'Valor a retirar'} name="valor" erro={erroDe(estado, 'valor')} />
          <CampoDeData estado={estado} nome="data" rotulo="Data" hoje={hoje} />
          <CampoTexto
            rotulo="Observação"
            name="observacao"
            opcional
            maxLength={120}
            defaultValue={enviado(estado, 'observacao')}
            erro={erroDe(estado, 'observacao')}
          />
        </>
      )}
    </DialogoDeFormulario>
  );
}

// Dívidas

export function DialogoDeNovaDivida({ contas, hoje, ...gatilho }: Gatilho & { contas: Opcao[]; hoje: string }) {
  return (
    <DialogoDeFormulario
      {...gatilho}
      acao={criarDivida}
      titulo="Nova dívida"
      descricao="Empréstimo, financiamento, carnê ou dinheiro que você deve a alguém."
      confirmar="Cadastrar dívida"
    >
      {(estado) => <CamposDaDivida estado={estado} contas={contas} hoje={hoje} />}
    </DialogoDeFormulario>
  );
}

function CamposDaDivida({ estado, contas, hoje }: { estado: EstadoDoFormulario; contas: Opcao[]; hoje: string }) {
  const [forma, setForma] = useState<'parcelas' | 'sem-parcelas'>(enviado(estado, 'forma') === 'sem-parcelas' ? 'sem-parcelas' : 'parcelas');
  const campo = (nome: string) => ({ name: nome, defaultValue: enviado(estado, nome), erro: erroDe(estado, nome) });
  return (
    <>
      <CampoTexto rotulo="Credor" maxLength={60} placeholder="Banco, loja ou pessoa" {...campo('credor')} />
      <CampoTexto rotulo="Descrição" opcional maxLength={60} placeholder="Ex.: Empréstimo pessoal" {...campo('descricao')} />
      <div className={estilosDosCampos.campo}>
        <RotuloDoGrupo>Como é paga</RotuloDoGrupo>
        <GrupoDeOpcoes
          key={chave(estado, 'forma')}
          legenda="Como é paga"
          name="forma"
          valor={forma}
          aoMudar={setForma}
          opcoes={[
            { valor: 'parcelas', rotulo: 'Em parcelas' },
            { valor: 'sem-parcelas', rotulo: 'Sem parcelas fixas' },
          ]}
        />
      </div>
      {forma === 'parcelas' ? (
        <>
          <div className={estilos.dupla}>
            <CampoTexto rotulo="Total de parcelas" type="number" inputMode="numeric" min={1} {...campo('totalDeParcelas')} />
            <CampoTexto
              rotulo="Já pagas"
              type="number"
              inputMode="numeric"
              min={0}
              opcional
              ajuda="Antes de cadastrar aqui."
              {...campo('parcelasPagas')}
            />
          </div>
          <CampoValor rotulo="Valor da parcela" name="valorDaParcela" erro={erroDe(estado, 'valorDaParcela')} />
          <CampoDeData estado={estado} nome="proximoVencimento" rotulo="Vencimento da próxima parcela" hoje={hoje} ateHoje={false} />
          <CampoDeConta estado={estado} contas={contas} ajuda="As parcelas que faltam entram como contas a pagar nesta conta." />
          <CampoValor
            rotulo="Valor original"
            name="valorOriginal"
            opcional
            erro={erroDe(estado, 'valorOriginal')}
            ajuda="Quanto foi emprestado ou o preço à vista. Em branco, vale o total das parcelas."
          />
        </>
      ) : (
        <>
          <CampoValor rotulo="Valor da dívida" name="valorOriginal" erro={erroDe(estado, 'valorOriginal')} ajuda="Quanto você pegou ou ficou devendo." />
          <CampoValor rotulo="Já pago" name="pagoAntes" opcional erro={erroDe(estado, 'pagoAntes')} ajuda="O que já foi pago antes de cadastrar aqui." />
        </>
      )}
      <CampoTexto
        rotulo="Encargos"
        opcional
        maxLength={80}
        placeholder="Ex.: 2,99% ao mês + IOF"
        ajuda="Como o credor informa. Fica só para consulta, fora dos cálculos."
        {...campo('encargos')}
      />
    </>
  );
}

export function DialogoDeSaldo({ divida, hoje, ...gatilho }: Gatilho & { divida: Opcao; hoje: string }) {
  return (
    <DialogoDeFormulario
      {...gatilho}
      acao={informarSaldo}
      titulo={`Saldo devedor com ${divida.nome}`}
      descricao="Use o valor que o credor mostra para quitar hoje, no app, no boleto ou no contrato. Pagamentos registrados depois da data são descontados dele. Se não deve mais nada, use Quitar."
      confirmar="Salvar saldo"
    >
      {(estado) => (
        <>
          <input type="hidden" name="dividaId" value={divida.id} />
          <CampoValor rotulo="Saldo devedor" name="valor" erro={erroDe(estado, 'valor')} />
          <CampoDeData estado={estado} nome="data" rotulo="Data do saldo" hoje={hoje} />
        </>
      )}
    </DialogoDeFormulario>
  );
}

export function DialogoDePagamento({ divida, contas, hoje, ...gatilho }: Gatilho & { divida: Opcao; contas: Opcao[]; hoje: string }) {
  return (
    <DialogoDeFormulario
      {...gatilho}
      acao={registrarPagamento}
      titulo={`Pagamento para ${divida.nome}`}
      descricao="O valor sai da conta escolhida como despesa e entra no total pago da dívida."
      confirmar="Registrar pagamento"
    >
      {(estado) => (
        <>
          <input type="hidden" name="dividaId" value={divida.id} />
          <CampoValor rotulo="Valor pago" name="valor" erro={erroDe(estado, 'valor')} />
          <CampoDeData estado={estado} nome="data" rotulo="Data do pagamento" hoje={hoje} />
          <CampoDeConta estado={estado} contas={contas} />
        </>
      )}
    </DialogoDeFormulario>
  );
}

/** Quitar e excluir uma dívida em aberto, no menu "…": lado a lado, os dois botões se distinguiam só pelo ícone. */
export function AcoesDaDivida({ divida, contas, hoje }: { divida: Opcao; contas: Opcao[]; hoje: string }) {
  return (
    <MenuComFolhas
      rotulo={`Mais ações da dívida com ${divida.nome}`}
      folhas={{
        quitacao: {
          titulo: `Quitar a dívida com ${divida.nome}`,
          descricao:
            'A dívida passa a constar como paga, e as parcelas ainda não pagas são apagadas. Se houve um último pagamento, como numa quitação com desconto, informe o valor e a conta.',
          conteudo: (fechar) => (
            <Formulario
              acao={quitarDivida}
              confirmar="Quitar dívida"
              fechar={fechar}
              campos={(estado) => (
                <>
                  <input type="hidden" name="dividaId" value={divida.id} />
                  <CampoDeData estado={estado} nome="data" rotulo="Data da quitação" hoje={hoje} />
                  <CampoValor
                    rotulo="Pagamento final"
                    name="valorFinal"
                    opcional
                    erro={erroDe(estado, 'valorFinal')}
                    ajuda="Em branco se não houve pagamento na quitação."
                  />
                  <CampoDeConta estado={estado} contas={contas} opcional ajuda="De onde saiu o pagamento final." />
                </>
              )}
            />
          ),
        },
        exclusao: {
          titulo: `Excluir a dívida com ${divida.nome}?`,
          descricao: 'As parcelas ainda não pagas são apagadas. Os pagamentos já feitos continuam no extrato, sem a ligação com a dívida.',
          conteudo: (fechar) => <Exclusao acao={excluirDivida} campos={{ dividaId: divida.id }} confirmar="Excluir dívida" fechar={fechar} />,
        },
      }}
    >
      {(abrir) => (
        <>
          <button type="button" onClick={() => abrir('quitacao')}>
            <CircleCheck aria-hidden />
            Quitar
          </button>
          <button type="button" className={estilosDoDialogo.perigoso} onClick={() => abrir('exclusao')}>
            <Trash2 aria-hidden />
            Excluir
          </button>
        </>
      )}
    </MenuComFolhas>
  );
}
