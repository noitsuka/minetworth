import { ChevronLeft, Download, FileJson, FileSpreadsheet, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { Aviso, CabecalhoDaPagina, Secao, Vazio } from '@/componentes/basicos';
import { Botao, LinkDeBotao, classesDeBotao } from '@/componentes/botao';
import { CampoTexto } from '@/componentes/campos';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import estilosDasConfiguracoes from '../configuracoes.module.css';
import estilos from './dados.module.css';
import { Importacao } from './importacao';

export const metadata: Metadata = { title: 'Seus dados' };

export default async function PaginaDeDados() {
  const contexto = await obterContexto();
  const { contas, categorias } = await noEscopoDoUsuario(async (escopo) => ({
    contas: await listarContas(escopo),
    categorias: await listarCategorias(escopo),
  }));

  return (
    <>
      <LinkDeBotao href={'/configuracoes' as never} variante="fantasma" pequeno className={estilosDasConfiguracoes.voltar}>
        <ChevronLeft aria-hidden />
        Configurações
      </LinkDeBotao>
      <CabecalhoDaPagina titulo="Seus dados" descricao="Baixe uma cópia do que você registrou ou traga o extrato do seu banco." />
      <div className={estilosDasConfiguracoes.grade}>
        <Secao
          titulo="Exportar"
          rotuloId="exportar"
          descricao="Os arquivos levam só os seus registros financeiros: nada de senha nem de dados de acesso."
        >
          <div className={estilos.exportacoes}>
            <div className={estilos.exportacao}>
              <FileJson aria-hidden />
              <div>
                <h3>Cópia completa (JSON)</h3>
                <p>Contas, cartões, categorias, lançamentos, contas fixas, dívidas, metas, orçamentos e preferências, num formato que outros programas leem.</p>
              </div>
              <a href="/configuracoes/dados/exportar?formato=json" download className={classesDeBotao({ variante: 'secundario' })}>
                <Download aria-hidden />
                Baixar JSON
              </a>
            </div>

            <form className={estilos.exportacao} method="get" action="/configuracoes/dados/exportar">
              <FileSpreadsheet aria-hidden />
              <div>
                <h3>Lançamentos em planilha (CSV)</h3>
                <p>Data, descrição, valor, tipo, conta, categoria e situação de cada lançamento do período, para abrir no Excel ou no Google Planilhas.</p>
              </div>
              <input type="hidden" name="formato" value="csv" />
              <div className={estilos.periodo}>
                <CampoTexto rotulo="De" name="de" type="date" defaultValue={`${contexto.hoje.slice(0, 4)}-01-01`} />
                <CampoTexto rotulo="Até" name="ate" type="date" defaultValue={contexto.hoje} />
              </div>
              <Botao type="submit" variante="secundario">
                <Download aria-hidden />
                Baixar CSV
              </Botao>
            </form>
          </div>
        </Secao>

        <Secao
          titulo="Importar extrato"
          rotuloId="importar"
          descricao="Traga o OFX ou o CSV do internet banking. Antes de gravar, você confere cada transação, e dá para desfazer a importação inteira."
        >
          {contas.length === 0 ? (
            <Vazio
              icone={Wallet}
              titulo="Cadastre uma conta antes de importar"
              acao={<LinkDeBotao href={'/contas/nova' as never}>Cadastrar conta</LinkDeBotao>}
            >
              O extrato entra numa conta ou num cartão que você já tem na MiNetworth.
            </Vazio>
          ) : (
            <>
              <noscript>
                <Aviso tom="info">A importação lê o arquivo aqui no navegador e precisa de JavaScript ligado.</Aviso>
              </noscript>
              <Importacao
                contas={contas.map((c) => ({ id: c.id, nome: c.nome, cartao: Boolean(c.cartao) }))}
                categorias={categorias.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo }))}
                oculto={contexto.ocultarValores}
              />
            </>
          )}
        </Secao>
      </div>
    </>
  );
}
