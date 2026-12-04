import { Tags } from 'lucide-react';
import type { Metadata } from 'next';
import { CabecalhoDaPagina, Etiqueta, LinkDeVolta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import type { Cor } from '@/dominio/categorias';
import { type Categoria, categoriasEmUso, listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import estilos from '../configuracoes.module.css';
import { AcoesDaCategoria, NovaCategoria } from './formularios';

export const metadata: Metadata = { title: 'Categorias' };

function Lista({ categorias, emUso, tipo }: { categorias: Categoria[]; emUso: Set<string>; tipo: 'despesa' | 'receita' }) {
  const doTipo = categorias.filter((c) => c.tipo === tipo);
  if (doTipo.length === 0) {
    return (
      <Vazio icone={Tags} titulo={`Nenhuma categoria de ${tipo}`}>
        Crie uma em Nova categoria.
      </Vazio>
    );
  }
  return (
    <ul className={estilos.sessoes}>
      {doTipo.map((c) => (
        <li key={c.id}>
          <div className={estilos.categoria}>
            <PontoDeCor cor={c.cor} />
            <span>{c.nome}</span>
            {c.arquivada && <Etiqueta>Arquivada</Etiqueta>}
          </div>
          <AcoesDaCategoria categoria={{ id: c.id, nome: c.nome, cor: c.cor as Cor, arquivada: c.arquivada }} emUso={emUso.has(c.id)} />
        </li>
      ))}
    </ul>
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
          <Lista categorias={categorias} emUso={emUso} tipo="despesa" />
        </Secao>
        <Secao titulo="Receitas" rotuloId="receitas">
          <Lista categorias={categorias} emUso={emUso} tipo="receita" />
        </Secao>
      </div>
    </>
  );
}
