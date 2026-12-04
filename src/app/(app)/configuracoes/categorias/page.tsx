import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { CabecalhoDaPagina, Etiqueta, PontoDeCor, Secao } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import type { Cor } from '@/dominio/categorias';
import { type Categoria, categoriasEmUso, listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import estilos from '../configuracoes.module.css';
import { AcoesDaCategoria, NovaCategoria } from './formularios';

export const metadata: Metadata = { title: 'Categorias' };

function Lista({ categorias, emUso }: { categorias: Categoria[]; emUso: Set<string> }) {
  return (
    <ul className={estilos.sessoes}>
      {categorias.map((c) => (
        <li key={c.id}>
          <div className={estilos.categoria}>
            <PontoDeCor cor={c.cor} />
            <span>{c.nome}</span>
            {c.arquivada && <Etiqueta>Arquivada</Etiqueta>}
          </div>
          {/* Salvar redireciona para esta mesma tela, que não remonta: a chave fecha a folha aberta quando o salvo muda. */}
          <AcoesDaCategoria
            key={`${c.nome}:${c.cor}`}
            categoria={{ id: c.id, nome: c.nome, cor: c.cor as Cor, arquivada: c.arquivada }}
            emUso={emUso.has(c.id)}
          />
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
      <LinkDeBotao href={'/configuracoes' as never} variante="fantasma" pequeno className={estilos.voltar}>
        <ChevronLeft aria-hidden />
        Configurações
      </LinkDeBotao>
      <CabecalhoDaPagina titulo="Categorias" descricao="Arquivar tira a categoria dos formulários e mantém o histórico e os relatórios." />
      <div className={estilos.grade}>
        <Secao titulo="Nova categoria" rotuloId="nova">
          <NovaCategoria />
        </Secao>
        <Secao titulo="Despesas" rotuloId="despesas">
          <Lista categorias={categorias.filter((c) => c.tipo === 'despesa')} emUso={emUso} />
        </Secao>
        <Secao titulo="Receitas" rotuloId="receitas">
          <Lista categorias={categorias.filter((c) => c.tipo === 'receita')} emUso={emUso} />
        </Secao>
      </div>
    </>
  );
}
