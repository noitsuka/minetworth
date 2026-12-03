import type { Metadata } from 'next';
import { CabecalhoDaPagina, Etiqueta, PontoDeCor, Secao } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import type { Cor } from '@/dominio/categorias';
import { type Categoria, listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import estilos from '../configuracoes.module.css';
import { alternarArquivamento } from './acoes';
import { EditarCategoria, ExcluirCategoria, NovaCategoria } from './formularios';

export const metadata: Metadata = { title: 'Categorias' };

function Lista({ categorias }: { categorias: Categoria[] }) {
  return (
    <ul className={estilos.sessoes}>
      {categorias.map((c) => (
        <li key={c.id}>
          <div className={estilos.linha}>
            <PontoDeCor cor={c.cor} />
            <span>{c.nome}</span>
            {c.arquivada && <Etiqueta>Arquivada</Etiqueta>}
          </div>
          <div className={estilos.acoes}>
            <EditarCategoria id={c.id} nome={c.nome} cor={c.cor as Cor} />
            <form action={alternarArquivamento}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="arquivada" value={c.arquivada ? 'nao' : 'sim'} />
              <Botao type="submit" variante="fantasma" pequeno>
                {c.arquivada ? 'Reativar' : 'Arquivar'}
              </Botao>
            </form>
            <ExcluirCategoria id={c.id} nome={c.nome} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function PaginaDeCategorias() {
  const categorias = await noEscopoDoUsuario((escopo) => listarCategorias(escopo, { incluirArquivadas: true }));
  return (
    <>
      <CabecalhoDaPagina titulo="Categorias" descricao="Arquivar tira a categoria dos formulários e mantém o histórico e os relatórios." />
      <div className={estilos.grade}>
        <Secao titulo="Nova categoria" rotuloId="nova">
          <NovaCategoria />
        </Secao>
        <Secao titulo="Despesas" rotuloId="despesas">
          <Lista categorias={categorias.filter((c) => c.tipo === 'despesa')} />
        </Secao>
        <Secao titulo="Receitas" rotuloId="receitas">
          <Lista categorias={categorias.filter((c) => c.tipo === 'receita')} />
        </Secao>
      </div>
    </>
  );
}
