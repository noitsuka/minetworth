'use client';

import { FileUp, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState, useTransition } from 'react';
import { Aviso, Etiqueta } from '@/componentes/basicos';
import { Botao, LinkDeBotao, classesDeBotao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoSelecao, GrupoDeOpcoes } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { Valor } from '@/componentes/valor';
import { formatarData } from '@/dominio/datas';
import { ArquivoRecusado, type ErroDeLeitura, TAMANHO_MAXIMO, type TransacaoImportada } from '@/dominio/importacao/arquivo';
import { type MapeamentoDoCsv, lerCsv, mapearCsv } from '@/dominio/importacao/csv';
import { lerOfx } from '@/dominio/importacao/ofx';
import type { TransacaoNaPrevia } from '@/servidor/casos-de-uso/dados';
import { type Resposta, desfazer, importar, prepararPrevia } from './acoes';
import estilos from './dados.module.css';

export interface ContaDaImportacao {
  id: string;
  nome: string;
  cartao: boolean;
}

export interface CategoriaDaImportacao {
  id: string;
  nome: string;
  tipo: 'receita' | 'despesa';
}

type Etapa =
  | { nome: 'escolha' }
  | { nome: 'colunas'; linhas: string[][] }
  | { nome: 'previa'; previa: TransacaoNaPrevia[]; erros: ErroDeLeitura[]; unidade: Unidade }
  | { nome: 'concluida'; loteId: string; importadas: number; efetivadas: number; ignoradas: number };

/** Como o arquivo conta as posições dos erros: o OFX por transação, o CSV por linha. */
interface Unidade {
  nome: string;
  plural: string;
}
const POR_TRANSACAO: Unidade = { nome: 'Transação', plural: 'transações' };
const POR_LINHA: Unidade = { nome: 'Linha', plural: 'linhas' };

const quantos = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** Falha de rede ou do próprio Next (corpo grande demais, por exemplo) chega como exceção, não como resposta. */
async function enviar<T>(chamada: () => Promise<Resposta<T>>): Promise<Resposta<T>> {
  try {
    return (await chamada()) ?? { ok: false, erro: 'O servidor não respondeu. Tente de novo.' };
  } catch {
    return { ok: false, erro: 'Não foi possível falar com o servidor. Confira a conexão e tente de novo.' };
  }
}

/**
 * Importação de extrato em etapas: o arquivo é lido no navegador (o OFX direto; o CSV depois
 * de a pessoa dizer quais colunas são data, descrição e valor), o servidor marca o que já
 * existe na conta, a pessoa confere e confirma, e a importação inteira pode ser desfeita.
 */
export function Importacao({
  contas,
  categorias,
  oculto,
}: {
  contas: ContaDaImportacao[];
  categorias: CategoriaDaImportacao[];
  oculto: boolean;
}) {
  const roteador = useRouter();
  const [contaId, setContaId] = useState(contas[0]?.id ?? '');
  const [etapa, setEtapa] = useState<Etapa>({ nome: 'escolha' });
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const [nomeDoArquivo, setNomeDoArquivo] = useState('');
  const idDoArquivo = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const etapaAnterior = useRef(etapa.nome);
  const conta = contas.find((c) => c.id === contaId);

  // Quem usa leitor de tela fica sabendo que a etapa mudou: o foco vai para o título dela.
  useEffect(() => {
    if (etapaAnterior.current !== etapa.nome) titulo.current?.focus();
    etapaAnterior.current = etapa.nome;
  }, [etapa.nome]);

  function recomecar() {
    setErro(null);
    setNomeDoArquivo('');
    setEtapa({ nome: 'escolha' });
  }

  async function conferir(transacoes: TransacaoImportada[], erros: ErroDeLeitura[], unidade: Unidade) {
    const resposta = await enviar(() => prepararPrevia(contaId, JSON.stringify(transacoes)));
    if (!resposta.ok) return setErro(resposta.erro);
    setErro(null);
    setEtapa({ nome: 'previa', previa: resposta.previa, erros, unidade });
  }

  function lerArquivo(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    const arquivo = new FormData(evento.currentTarget).get('arquivo');
    if (!(arquivo instanceof File) || !arquivo.name) return setErro('Escolha o arquivo do extrato.');
    const ehOfx = /\.(ofx|qfx)$/i.test(arquivo.name);
    if (!ehOfx && !/\.(csv|txt)$/i.test(arquivo.name)) return setErro('Use um arquivo OFX ou CSV exportado pelo banco.');

    iniciar(async () => {
      try {
        // Um byte além do limite basta para o leitor recusar o arquivo sem carregá-lo inteiro na memória.
        const bytes = new Uint8Array(await arquivo.slice(0, TAMANHO_MAXIMO + 1).arrayBuffer());
        if (ehOfx) {
          const leitura = lerOfx(bytes);
          if (leitura.transacoes.length === 0) return setErro('Não achamos transações legíveis nesse arquivo.');
          return await conferir(leitura.transacoes, leitura.erros, POR_TRANSACAO);
        }
        const linhas = lerCsv(bytes);
        if (!linhas.some((l) => l.some((c) => c.trim()))) return setErro('O arquivo está vazio.');
        setEtapa({ nome: 'colunas', linhas });
      } catch (falha) {
        setErro(falha instanceof ArquivoRecusado ? falha.message : 'Não foi possível ler esse arquivo. Confira se é o extrato em OFX ou CSV.');
      }
    });
  }

  function confirmar(selecionadas: TransacaoImportada[], categoriaDeDespesaId: string, categoriaDeReceitaId: string) {
    iniciar(async () => {
      const json = JSON.stringify(selecionadas);
      const resposta = await enviar(() => importar({ contaId, json, categoriaDeDespesaId, categoriaDeReceitaId }));
      if (!resposta.ok) return setErro(resposta.erro);
      setErro(null);
      setEtapa({
        nome: 'concluida',
        loteId: resposta.loteId,
        importadas: resposta.importadas,
        efetivadas: resposta.efetivadas,
        ignoradas: selecionadas.length - resposta.importadas - resposta.efetivadas,
      });
      roteador.replace('/configuracoes/dados?aviso=importacao-concluida' as never, { scroll: false });
    });
  }

  function desfazerLote(loteId: string) {
    iniciar(async () => {
      const resposta = await enviar(() => desfazer(loteId));
      if (!resposta.ok) return setErro(resposta.erro);
      recomecar();
      roteador.replace('/configuracoes/dados?aviso=importacao-desfeita' as never, { scroll: false });
    });
  }

  const tituloDaEtapa = (texto: string) => (
    <h3 ref={titulo} tabIndex={-1} className={estilos.tituloDaEtapa}>
      {texto}
    </h3>
  );

  return (
    <div className={estilos.importacao} aria-busy={pendente}>
      {erro && (
        <Aviso tom="alerta" papel="alert">
          {erro}
        </Aviso>
      )}

      {etapa.nome === 'escolha' && (
        <form className={estilos.etapa} onSubmit={lerArquivo}>
          {tituloDaEtapa('Conta e arquivo')}
          <div className={estilos.duplo}>
            <CampoSelecao
              rotulo="Conta ou cartão do extrato"
              value={contaId}
              onChange={(e) => setContaId(e.target.value)}
              ajuda={conta?.cartao ? 'No cartão entram as compras. Pagamento da fatura e estorno ficam de fora.' : undefined}
            >
              <optgroup label="Contas">
                {contas
                  .filter((c) => !c.cartao)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </optgroup>
              {contas.some((c) => c.cartao) && (
                <optgroup label="Cartões de crédito">
                  {contas
                    .filter((c) => c.cartao)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                </optgroup>
              )}
            </CampoSelecao>
            {/* O botão nativo do campo de arquivo segue o idioma do navegador ("Choose File"): fica invisível, e o rótulo faz o papel dele. */}
            <div className={estilosDosCampos.campo}>
              <label htmlFor={idDoArquivo} className={estilosDosCampos.rotulo}>
                Arquivo do extrato
              </label>
              <div className={estilos.escolhaDoArquivo}>
                <input
                  id={idDoArquivo}
                  name="arquivo"
                  type="file"
                  accept=".ofx,.qfx,.csv,.txt"
                  className={estilos.arquivo}
                  aria-describedby={`${idDoArquivo}-ajuda`}
                  onChange={(e) => setNomeDoArquivo(e.target.files?.[0]?.name ?? '')}
                />
                <label htmlFor={idDoArquivo} className={classesDeBotao({ variante: 'secundario' })}>
                  <FileUp aria-hidden />
                  Escolher arquivo
                </label>
                <span className={estilos.nomeDoArquivo} aria-hidden>
                  {nomeDoArquivo || 'Nenhum arquivo escolhido'}
                </span>
              </div>
              <p id={`${idDoArquivo}-ajuda`} className={estilosDosCampos.ajuda}>
                OFX ou CSV exportado pelo banco, até 2 MB. O arquivo é lido aqui no navegador.
              </p>
            </div>
          </div>
          <div className={estilos.botoes}>
            <Botao type="submit" pendente={pendente} rotuloPendente="Lendo o arquivo…">
              Ler arquivo
            </Botao>
          </div>
        </form>
      )}

      {etapa.nome === 'colunas' && (
        <Colunas
          linhas={etapa.linhas}
          cartao={Boolean(conta?.cartao)}
          pendente={pendente}
          titulo={tituloDaEtapa('Quais colunas são o quê')}
          aoConferir={(transacoes, erros) => iniciar(() => conferir(transacoes, erros, POR_LINHA))}
          aoVoltar={recomecar}
        />
      )}

      {etapa.nome === 'previa' && (
        <Previa
          previa={etapa.previa}
          erros={etapa.erros}
          unidade={etapa.unidade}
          conta={conta}
          categorias={categorias}
          oculto={oculto}
          pendente={pendente}
          titulo={tituloDaEtapa('Confira antes de importar')}
          aoConfirmar={confirmar}
          aoVoltar={recomecar}
        />
      )}

      {etapa.nome === 'concluida' && (
        <div className={estilos.etapa}>
          {tituloDaEtapa('Importação concluída')}
          <Aviso tom="sucesso">
            {etapa.importadas > 0
              ? `${quantos(etapa.importadas, 'lançamento entrou', 'lançamentos entraram')} em ${conta?.nome ?? 'sua conta'}.`
              : 'Nenhum lançamento novo entrou.'}
            {etapa.efetivadas > 0 &&
              ` ${quantos(etapa.efetivadas, 'lançamento previsto passou', 'lançamentos previstos passaram')} a contar no saldo.`}
            {etapa.ignoradas > 0 &&
              ` ${quantos(etapa.ignoradas, 'transação já estava', 'transações já estavam')} na conta e ${etapa.ignoradas === 1 ? 'ficou' : 'ficaram'} de fora.`}
          </Aviso>
          {pendente && (
            <p role="status" className={estilos.nota}>
              Desfazendo a importação…
            </p>
          )}
          <div className={estilos.botoes}>
            <LinkDeBotao href={`/lancamentos?conta=${contaId}` as never} variante="secundario">
              Ver lançamentos
            </LinkDeBotao>
            <Botao variante="secundario" onClick={recomecar} disabled={pendente}>
              Importar outro arquivo
            </Botao>
            {etapa.importadas > 0 && (
              <Dialogo
                rotuloDoBotao={
                  <>
                    <Undo2 aria-hidden />
                    Desfazer importação
                  </>
                }
                botaoPequeno={false}
                titulo="Desfazer esta importação?"
                descricao={`${quantos(etapa.importadas, 'lançamento sai', 'lançamentos saem')} de ${conta?.nome ?? 'sua conta'}, com os estornos ligados a eles. O que você editou neles depois da importação também sai.${etapa.efetivadas > 0 ? ' Os lançamentos previstos que ela confirmou continuam confirmados.' : ''}`}
              >
                {(fechar) => (
                  <form
                    className={estilosDoDialogo.acoes}
                    action={() => {
                      fechar();
                      desfazerLote(etapa.loteId);
                    }}
                  >
                    <Botao variante="secundario" onClick={fechar}>
                      Cancelar
                    </Botao>
                    <Botao type="submit" variante="perigo" disabled={pendente}>
                      Desfazer
                    </Botao>
                  </form>
                )}
              </Dialogo>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ListaDeErros({ erros, unidade }: { erros: ErroDeLeitura[]; unidade: string }) {
  if (erros.length === 0) return null;
  return (
    <details className={estilos.erros}>
      <summary>Ver o que ficou de fora ({erros.length.toLocaleString('pt-BR')})</summary>
      <ul>
        {erros.slice(0, 100).map((e) => (
          <li key={e.posicao}>
            {unidade} {e.posicao}: {e.mensagem}
          </li>
        ))}
        {erros.length > 100 && <li>E mais {(erros.length - 100).toLocaleString('pt-BR')}.</li>}
      </ul>
    </details>
  );
}

/** Sugestão pelos nomes do cabeçalho, quando o banco escreve um; sem cabeçalho, as primeiras colunas. */
function sugerirColunas(cabecalho: string[]) {
  const VALOR = /valor|amount|quantia/i;
  const SAIDA = /d[eé]bito|sa[ií]da/i;
  const ENTRADA = /cr[eé]dito|entrada/i;
  const achar = (padrao: RegExp, senao: number) => {
    const i = cabecalho.findIndex((c) => padrao.test(c));
    return i >= 0 ? i : senao;
  };
  return {
    colunas: {
      data: achar(/data|date/i, 0),
      descricao: achar(/descri|hist[oó]rico|lan[cç]amento|title|memo/i, 1),
      valor: achar(VALOR, 2),
      debito: achar(SAIDA, 2),
      credito: achar(ENTRADA, 3),
    },
    separadas: !cabecalho.some((c) => VALOR.test(c)) && cabecalho.some((c) => SAIDA.test(c)) && cabecalho.some((c) => ENTRADA.test(c)),
  };
}

function Colunas({
  linhas,
  cartao,
  pendente,
  titulo,
  aoConferir,
  aoVoltar,
}: {
  linhas: string[][];
  cartao: boolean;
  pendente: boolean;
  titulo: ReactNode;
  aoConferir: (transacoes: TransacaoImportada[], erros: ErroDeLeitura[]) => void;
  aoVoltar: () => void;
}) {
  const cabecalho = linhas.find((l) => l.some((c) => c.trim())) ?? [];
  const [sugestao] = useState(() => sugerirColunas(cabecalho));
  const [colunas, setColunas] = useState(sugestao.colunas);
  const [separadas, setSeparadas] = useState(sugestao.separadas);
  // A fatura em CSV de alguns bancos traz a compra positiva: no cartão, com maioria positiva, o sinal já vem invertido.
  const [inverter, setInverter] = useState(() => {
    if (!cartao || sugestao.separadas) return false;
    const { transacoes } = mapearCsv(linhas, { data: sugestao.colunas.data, descricao: sugestao.colunas.descricao, valor: sugestao.colunas.valor });
    return transacoes.filter((t) => t.valor > 0).length > transacoes.length / 2;
  });
  const mapa: MapeamentoDoCsv = separadas
    ? { data: colunas.data, descricao: colunas.descricao, debito: colunas.debito, credito: colunas.credito }
    : { data: colunas.data, descricao: colunas.descricao, valor: colunas.valor, inverter };
  const leitura = mapearCsv(linhas, mapa);
  const largura = Math.max(...linhas.slice(0, 50).map((l) => l.length));
  const indices = Array.from({ length: largura }, (_, i) => i);

  const seletor = (rotulo: string, campo: keyof typeof colunas) => (
    <CampoSelecao rotulo={rotulo} value={colunas[campo]} onChange={(e) => setColunas({ ...colunas, [campo]: Number(e.target.value) })}>
      {indices.map((i) => {
        const nome = cabecalho[i]?.trim();
        return (
          <option key={i} value={i}>
            Coluna {i + 1}
            {nome ? `: ${nome.slice(0, 40)}` : ''}
          </option>
        );
      })}
    </CampoSelecao>
  );

  return (
    <div className={estilos.etapa}>
      {titulo}
      <p className={estilos.nota}>
        Cada banco organiza o CSV de um jeito. Diga onde estão a data, a descrição e o valor; a contagem abaixo mostra quantas linhas viram transação.
      </p>
      <div className={estilos.rolagem} tabIndex={0} role="region" aria-label="Primeiras linhas do arquivo">
        <table className={estilos.tabela}>
          <caption>Primeiras linhas do arquivo</caption>
          <thead>
            <tr>
              {indices.map((i) => (
                <th key={i} scope="col">
                  Coluna {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, 6).map((linha, i) => (
              <tr key={i}>
                {indices.map((j) => (
                  <td key={j}>{linha[j] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={estilos.duplo}>
        {seletor('Data', 'data')}
        {seletor('Descrição', 'descricao')}
      </div>
      <GrupoDeOpcoes
        legenda="Como o valor aparece"
        name="formaDoValor"
        valor={separadas ? 'separadas' : 'unica'}
        aoMudar={(forma) => setSeparadas(forma === 'separadas')}
        opcoes={[
          { valor: 'unica', rotulo: 'Valor numa coluna, com sinal' },
          { valor: 'separadas', rotulo: 'Saídas e entradas em colunas separadas' },
        ]}
      />
      {separadas ? (
        <div className={estilos.duplo}>
          {seletor('Saídas (débito)', 'debito')}
          {seletor('Entradas (crédito)', 'credito')}
        </div>
      ) : (
        <>
          {seletor('Valor', 'valor')}
          <CaixaDeMarcacao
            rotulo="Inverter o sinal (o arquivo traz as saídas positivas)"
            checked={inverter}
            onChange={(e) => setInverter(e.target.checked)}
          />
        </>
      )}

      <p role="status" className={estilos.contagem}>
        {quantos(leitura.transacoes.length, 'transação reconhecida', 'transações reconhecidas')}
        {leitura.erros.length > 0 && `; ${quantos(leitura.erros.length, 'linha não pôde ser lida', 'linhas não puderam ser lidas')}`}.
      </p>
      <ListaDeErros erros={leitura.erros} unidade={POR_LINHA.nome} />

      <div className={estilos.botoes}>
        <Botao variante="secundario" onClick={aoVoltar} disabled={pendente}>
          Escolher outro arquivo
        </Botao>
        <Botao
          onClick={() => aoConferir(leitura.transacoes, leitura.erros)}
          disabled={leitura.transacoes.length === 0}
          pendente={pendente}
          rotuloPendente="Conferindo…"
        >
          Conferir transações
        </Botao>
      </div>
    </div>
  );
}

const MOTIVOS: Record<Exclude<TransacaoNaPrevia['situacao'], 'nova'>, { etiqueta: string; texto: string; tom: 'marca' | 'previsto' | 'atencao' }> = {
  prevista: { etiqueta: 'Previsto', texto: 'Confirma um lançamento pendente desta conta, que passa a contar no saldo.', tom: 'marca' },
  duplicada: { etiqueta: 'Já está na conta', texto: 'Igual a um lançamento que já existe nesta conta.', tom: 'previsto' },
  credito_no_cartao: { etiqueta: 'Fica de fora', texto: 'Crédito no cartão: pagamento de fatura ou estorno.', tom: 'atencao' },
};

const entra = (t: TransacaoNaPrevia) => t.situacao === 'nova' || t.situacao === 'prevista';

function Previa({
  previa,
  erros,
  unidade,
  conta,
  categorias,
  oculto,
  pendente,
  titulo,
  aoConfirmar,
  aoVoltar,
}: {
  previa: TransacaoNaPrevia[];
  erros: ErroDeLeitura[];
  unidade: Unidade;
  conta: ContaDaImportacao | undefined;
  categorias: CategoriaDaImportacao[];
  oculto: boolean;
  pendente: boolean;
  titulo: ReactNode;
  aoConfirmar: (selecionadas: TransacaoImportada[], categoriaDeDespesaId: string, categoriaDeReceitaId: string) => void;
  aoVoltar: () => void;
}) {
  const prefixo = useId();
  const selecionaveis = previa.flatMap((t, i) => (entra(t) ? [i] : []));
  const [marcadas, setMarcadas] = useState(() => new Set(selecionaveis));
  const doTipo = (tipo: CategoriaDaImportacao['tipo']) => categorias.filter((c) => c.tipo === tipo);
  const padrao = (tipo: CategoriaDaImportacao['tipo'], nome: string) => (doTipo(tipo).find((c) => c.nome === nome) ?? doTipo(tipo)[0])?.id ?? '';
  const [despesaId, setDespesaId] = useState(() => padrao('despesa', 'Outras despesas'));
  const [receitaId, setReceitaId] = useState(() => padrao('receita', 'Outras receitas'));

  const selecionadas = previa.filter((_, i) => marcadas.has(i)).map(({ situacao: _situacao, ...t }) => t);
  // Só as novas precisam de categoria; a prevista já tem a do lançamento que confirma.
  const novasMarcadas = previa.filter((t, i) => marcadas.has(i) && t.situacao === 'nova');
  const novas = previa.filter((t) => t.situacao === 'nova').length;
  const previstas = previa.filter((t) => t.situacao === 'prevista').length;
  const duplicadas = previa.filter((t) => t.situacao === 'duplicada').length;
  const creditos = previa.filter((t) => t.situacao === 'credito_no_cartao').length;

  function alternar(i: number) {
    const proximas = new Set(marcadas);
    if (!proximas.delete(i)) proximas.add(i);
    setMarcadas(proximas);
  }

  const seletorDeCategoria = (rotulo: string, tipo: CategoriaDaImportacao['tipo'], valor: string, mudar: (id: string) => void) => (
    <CampoSelecao rotulo={rotulo} value={valor} onChange={(e) => mudar(e.target.value)} ajuda="Dá para trocar a categoria de cada lançamento depois.">
      {doTipo(tipo).map((c) => (
        <option key={c.id} value={c.id}>
          {c.nome}
        </option>
      ))}
    </CampoSelecao>
  );

  return (
    <form
      className={estilos.etapa}
      onSubmit={(e) => {
        e.preventDefault();
        aoConfirmar(selecionadas, despesaId, receitaId);
      }}
    >
      {titulo}
      <p className={estilos.contagem}>
        {quantos(previa.length, 'transação', 'transações')} para {conta?.nome ?? 'a conta escolhida'}: {quantos(novas, 'nova', 'novas')}
        {previstas > 0 && `, ${quantos(previstas, 'confirma', 'confirmam')} ${previstas === 1 ? 'um lançamento previsto' : 'lançamentos previstos'}`}
        {duplicadas > 0 && `, ${quantos(duplicadas, 'já está', 'já estão')} na conta`}
        {creditos > 0 && `, ${quantos(creditos, 'crédito', 'créditos')} no cartão`}.
      </p>
      {erros.length > 0 && (
        <Aviso
          tom="atencao"
          titulo={quantos(erros.length, `${unidade.nome.toLowerCase()} do arquivo não pôde ser lida`, `${unidade.plural} do arquivo não puderam ser lidas`)}
        >
          <ListaDeErros erros={erros} unidade={unidade.nome} />
        </Aviso>
      )}
      {creditos > 0 && (
        <Aviso tom="info">
          Pagamento de fatura e estorno não entram pela importação. Registre o pagamento como transferência da conta que pagou, e o estorno pela própria compra.
        </Aviso>
      )}
      {selecionaveis.length === 0 ? (
        <Aviso tom="info" titulo="Nada novo para importar">
          Tudo neste arquivo já está na conta ou fica de fora.
        </Aviso>
      ) : (
        <div className={estilos.duplo}>
          {novasMarcadas.some((t) => t.valor < 0) && seletorDeCategoria('Categoria das despesas', 'despesa', despesaId, setDespesaId)}
          {novasMarcadas.some((t) => t.valor > 0) && seletorDeCategoria('Categoria das receitas', 'receita', receitaId, setReceitaId)}
        </div>
      )}

      <div className={estilos.selecao}>
        {selecionaveis.length > 0 && (
          <CaixaDeMarcacao
            rotulo={`Todas as que podem entrar (${selecionaveis.length.toLocaleString('pt-BR')})`}
            checked={marcadas.size === selecionaveis.length}
            onChange={(e) => setMarcadas(new Set(e.target.checked ? selecionaveis : []))}
          />
        )}
        <div className={estilos.botoes}>
          <Botao variante="secundario" onClick={aoVoltar} disabled={pendente}>
            Escolher outro arquivo
          </Botao>
          {selecionaveis.length > 0 && (
            <Botao type="submit" disabled={selecionadas.length === 0} pendente={pendente} rotuloPendente="Importando…">
              Importar {quantos(selecionadas.length, 'lançamento', 'lançamentos')}
            </Botao>
          )}
        </div>
      </div>

      <ul className={estilos.transacoes} aria-label="Transações do arquivo">
        {previa.map((t, i) => {
          const motivo = t.situacao === 'nova' ? null : MOTIVOS[t.situacao];
          const idDoMotivo = `${prefixo}-motivo-${i}`;
          return (
            <li key={i} className={entra(t) ? estilos.transacao : `${estilos.transacao} ${estilos.bloqueada}`}>
              <CaixaDeMarcacao
                checked={marcadas.has(i)}
                disabled={!entra(t)}
                onChange={() => alternar(i)}
                aria-describedby={motivo ? idDoMotivo : undefined}
                rotulo={
                  <>
                    <span className={estilos.descricao}>{t.descricao}</span>
                    <span className={estilos.data}>{formatarData(t.data)}</span>
                    <Valor centavos={t.valor} sinal="sempre" colorir oculto={oculto} className={estilos.valor} />
                  </>
                }
              />
              {motivo && (
                <p id={idDoMotivo} className={estilos.motivo}>
                  <Etiqueta tom={motivo.tom}>{motivo.etiqueta}</Etiqueta>
                  {motivo.texto}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </form>
  );
}
