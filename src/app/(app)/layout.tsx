import { Eye, EyeOff, LogOut, Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { LinkDeBotao } from '@/componentes/botao';
import { Marca } from '@/componentes/marca';
import { BotaoDeEnvio, IconeDoLink } from '@/componentes/pendente';
import { OuvinteDoTema } from '@/componentes/tema';
import { TransicaoDaPagina } from '@/componentes/transicao/transicao-da-pagina';
import { obterContexto } from '@/servidor/sessao';
import { alternarValoresOcultos, sair } from './acoes-da-sessao';
import { AvisoDaAcao } from './aviso-da-acao';
import estilos from './casca.module.css';
import { NavegacaoInferior, NavegacaoLateral } from './navegacao';

export default async function LayoutDaAreaLogada({ children }: { children: React.ReactNode }) {
  const contexto = await obterContexto();
  if (!contexto.concluiuBoasVindas) redirect('/boas-vindas');

  return (
    <div className={estilos.casca}>
      <a href="#conteudo" className={estilos.pular}>
        Pular para o conteúdo
      </a>
      <aside className={estilos.lateral}>
        <Marca href="/painel" className={estilos.marca} />
        {/* Secundário: o verde cheio fica para a ação principal de cada tela. */}
        <LinkDeBotao href="/lancamentos/novo" variante="secundario" largo className={estilos.novo}>
          <IconeDoLink>
            <Plus aria-hidden />
          </IconeDoLink>
          Novo lançamento
        </LinkDeBotao>
        <nav aria-label="Seções">
          <NavegacaoLateral />
        </nav>
        <div className={estilos.usuario}>
          <div>
            <strong>{contexto.nome}</strong>
            {/* O nome começa igual ao de usuário, só com as maiúsculas do cadastro: repetido, não diria nada. */}
            {contexto.nome.toLowerCase() !== contexto.nomeDeUsuario && <span>{contexto.nomeDeUsuario}</span>}
          </div>
          {/* A preferência vale para o app inteiro; daqui ela fica a um clique em qualquer tela. */}
          <div className={estilos.acoesDoUsuario}>
            <form action={alternarValoresOcultos}>
              <BotaoDeEnvio variante="fantasma" pequeno rotuloPendente={contexto.ocultarValores ? 'Mostrando…' : 'Ocultando…'}>
                {contexto.ocultarValores ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
                {contexto.ocultarValores ? 'Mostrar valores' : 'Ocultar valores'}
              </BotaoDeEnvio>
            </form>
            <form action={sair}>
              <BotaoDeEnvio variante="fantasma" pequeno rotuloPendente="Saindo…">
                <LogOut aria-hidden />
                Sair
              </BotaoDeEnvio>
            </form>
          </div>
        </div>
      </aside>
      <main id="conteudo" className={estilos.conteudo}>
        <TransicaoDaPagina>{children}</TransicaoDaPagina>
      </main>
      <NavegacaoInferior oculto={contexto.ocultarValores} />
      <AvisoDaAcao />
      <OuvinteDoTema />
    </div>
  );
}
