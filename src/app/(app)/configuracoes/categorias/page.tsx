import { Tags } from 'lucide-react';
import type { Metadata } from 'next';
import { CabecalhoDaPagina, Etiqueta, LinkDeVolta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Linha, Lista } from '@/componentes/lista';
import type { Cor } from '@/dominio/categorias';
import { type Categoria, categoriasEmUso, listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import estilos from '../configuracoes.module.css';
import { AcoesDaCategoria, NovaCategoria } from './formularios';

export const metadata: Metadata = { title: 'Categorias' };

function ListaDoTipo({ categorias, emUso, tipo }: { categorias: Categoria[]; emUso: Set<string>; tipo: 'despesa' | 'receita' }) {
  const doTipo = categorias.filter((c) => c.tipo === tipo);
  if (doTipo.length === 0) {
    return (
      <Vazio icone={Tags} titulo={`Nenhuma categoria de ${tipo}`}>
        Crie uma em Nova categoria.
      </Vazio>
    );
  }
  return (
    <Lista>
      {doTipo.map((c) => (
        <Linha
          key={c.id}
          inicio={<PontoDeCor cor={c.cor} />}
          titulo={
            <>
              {c.nome} {c.arquivada && <Etiqueta>Arquivada</Etiqueta>}
            </>
          }
          acoes={<AcoesDaCategoria categoria={{ id: c.id, nome: c.nome, cor: c.cor as Cor, arquivada: c.arquivada }} emUso={emUso.has(c.id)} />}
        />
      ))}
    </Lista>
  );
}

export default async function PaginaDeCategorias() {
  const { categorias, emUso } = await noEscopoDoUsuario(async (escopo) => ({
    categorias: await listarCategorias(escopo, { incluirArquivadas: true }),
    emUso: await categoriasEmUso(escopo),
  }));
  return (
    <>
      <LinkDeVolta href="/configuracoes">Configurações</LinkDeVolta>
      <CabecalhoDaPagina titulo="Categorias" descricao="Arquivar tira a categoria dos formulários e mantém o histórico e os relatórios." />
      <div className={estilos.grade}>
        <Secao titulo="Nova categoria" rotuloId="nova">
          <NovaCategoria />
        </Secao>
        <Secao titulo="Despesas" rotuloId="despesas">
          <ListaDoTipo categorias={categorias} emUso={emUso} tipo="despesa" />
        </Secao>
        <Secao titulo="Receitas" rotuloId="receitas">
          <ListaDoTipo categorias={categorias} emUso={emUso} tipo="receita" />
        </Secao>
      </div>
    </>
  );
}
