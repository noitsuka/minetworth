import { ChevronDown, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CabecalhoDaPagina, Etiqueta, Secao } from '@/componentes/basicos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Linha, Lista } from '@/componentes/lista';
import { PilulasDoTema } from '@/componentes/tema';
import { formatarData } from '@/dominio/datas';
import { contarCodigosRestantes } from '@/servidor/codigos-de-recuperacao';
import { obterContexto, obterSessao } from '@/servidor/sessao';
import { listarSessoes } from '@/servidor/sessoes-abertas';
import { escolherTema } from '../acoes-da-sessao';
import estilos from './configuracoes.module.css';
import { descreverDispositivo } from './dispositivo';
import {
  AtivarDoisFatores,
  DesativarDoisFatores,
  EncerrarSessao,
  ExcluirConta,
  FormularioDePerfil,
  FormularioDePreferencias,
  FormularioDeSenha,
  GerarCodigosDeRecuperacao,
} from './formularios';

export const metadata: Metadata = { title: 'Configurações' };

function quando(instante: Date, fuso: string, hoje: string): string {
  const data = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante);
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(instante);
  const dia = data.slice(0, 4) === hoje.slice(0, 4) ? formatarData(data, 'diaMes') : `${formatarData(data, 'diaMes')} de ${data.slice(0, 4)}`;
  return `${dia} às ${hora}`;
}

// A deste aparelho e as 5 mais recentes; com muitas abertas, o resto fica num details em vez de ocupar a tela.
const SESSOES_A_VISTA = 6;

// O Better Auth guarda o IPv6 cortado no prefixo da rede e completado com zeros: não identifica o aparelho.
const ehIpv4 = (ip: string | null): ip is string => Boolean(ip && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip));

export default async function PaginaDeConfiguracoes() {
  const contexto = await obterContexto();
  const sessao = await obterSessao();
  // A sessão deste aparelho no topo, depois as mais recentes: com várias abertas, ela ficava perdida no meio da lista.
  const sessoes = (await listarSessoes(contexto.usuarioId)).sort((a, b) => Number(b.id === sessao?.session.id) - Number(a.id === sessao?.session.id));
  const cookieDoTema = (await cookies()).get('tema')?.value;
  const tema = cookieDoTema === 'claro' || cookieDoTema === 'escuro' ? cookieDoTema : 'sistema';
  const codigosRestantes = await contarCodigosRestantes(contexto.usuarioId);
  const doisFatoresAtivo = Boolean((sessao?.user as { twoFactorEnabled?: boolean } | undefined)?.twoFactorEnabled);

  const linhaDaSessao = (s: (typeof sessoes)[number]) => {
    const dispositivo = descreverDispositivo(s.navegador);
    const entrada = quando(s.criadaEm, contexto.fuso, contexto.hoje);
    return (
      <Linha
        key={s.id}
        titulo={
          <>
            {dispositivo} {s.id === sessao?.session.id && <Etiqueta tom="marca">Esta sessão</Etiqueta>}
          </>
        }
        detalhes={`Entrou em ${entrada}${ehIpv4(s.ip) ? `, IP ${s.ip}` : ''}`}
        acoes={
          s.id !== sessao?.session.id && (
            <EncerrarSessao id={s.id}>
              Encerrar
              <span className="so-leitor">
                {' '}
                a sessão {dispositivo} de {entrada}
              </span>
            </EncerrarSessao>
          )
        }
      />
    );
  };

  return (
    <>
      <CabecalhoDaPagina titulo="Configurações" />
      <div className={estilos.grade}>
        <Secao titulo="Perfil" rotuloId="perfil">
          <FormularioDePerfil nome={contexto.nome} nomeDeUsuario={contexto.nomeDeUsuario} />
        </Secao>

        <Secao titulo="Aparência e região" rotuloId="preferencias">
          <div className={estilos.formulario}>
            {/* Pílulas como as do período: a escolha vale no toque e o formulário grava. Sem JavaScript, hoje o loading.tsx da rota nem revela a página. */}
            <form action={escolherTema} className={estilosDosCampos.campo}>
              <span id="rotulo-do-tema" className={estilosDosCampos.rotulo}>
                Tema
              </span>
              <PilulasDoTema tema={tema} className={estilos.temas} />
            </form>
            <hr className={estilos.separador} />
            <FormularioDePreferencias moeda={contexto.moeda} fuso={contexto.fuso} />
          </div>
        </Secao>

        <Secao titulo="Organização" rotuloId="organizacao">
          <Lista>
            <Linha
              href="/configuracoes/categorias"
              titulo="Categorias"
              detalhes="Criar, renomear, mudar a cor e arquivar."
              valor={<ChevronRight aria-hidden className={estilos.seta} />}
            />
            <Linha
              href="/configuracoes/dados"
              titulo="Importar e exportar dados"
              detalhes="Extratos OFX e CSV do banco, cópia completa em JSON, planilha em CSV."
              valor={<ChevronRight aria-hidden className={estilos.seta} />}
            />
          </Lista>
        </Secao>

        <Secao titulo="Segurança" rotuloId="seguranca">
          <div className={estilos.formulario}>
            <FormularioDeSenha />
            <hr className={estilos.separador} />
            <div className={estilos.linha}>
              <p>
                <strong>
                  Códigos de recuperação de senha{' '}
                  <Etiqueta tom={codigosRestantes <= 3 ? 'atencao' : 'neutro'}>
                    {codigosRestantes === 0 ? 'Nenhum restante' : codigosRestantes === 1 ? '1 restante' : `${codigosRestantes} restantes`}
                  </Etiqueta>
                </strong>
                {codigosRestantes === 0
                  ? 'Sem códigos, esquecer a senha significa perder a conta. Gere novos e guarde.'
                  : 'Se você esquecer a senha, cada código serve para trocá-la uma vez.'}
              </p>
              <GerarCodigosDeRecuperacao nomeDeUsuario={contexto.nomeDeUsuario} />
            </div>
            <hr className={estilos.separador} />
            <div className={estilos.linha}>
              <p>
                <strong>Verificação em duas etapas {doisFatoresAtivo ? <Etiqueta tom="marca">Ativa</Etiqueta> : <Etiqueta>Desativada</Etiqueta>}</strong>
                Pede um código do app autenticador além da senha.
              </p>
              {doisFatoresAtivo ? <DesativarDoisFatores /> : <AtivarDoisFatores />}
            </div>
            <hr className={estilos.separador} />
            <div className={estilos.linha}>
              <p>
                <strong>Sessões abertas</strong>
                Aparelhos com acesso à sua conta agora.
              </p>
              {sessoes.length > 1 && <EncerrarSessao>Encerrar as outras</EncerrarSessao>}
            </div>
            <Lista rotulo="Sessões abertas">{sessoes.slice(0, SESSOES_A_VISTA).map(linhaDaSessao)}</Lista>
            {sessoes.length > SESSOES_A_VISTA && (
              <details className={estilos.sessoes}>
                <summary>
                  <span className={estilos.verTodas}>Ver todas ({sessoes.length})</span>
                  <span className={estilos.verMenos}>Ver menos</span>
                  <ChevronDown aria-hidden />
                </summary>
                <Lista rotulo="Outras sessões abertas">{sessoes.slice(SESSOES_A_VISTA).map(linhaDaSessao)}</Lista>
              </details>
            )}
          </div>
        </Secao>

        <Secao titulo="Excluir a conta" rotuloId="excluir" className={estilos.perigo}>
          <div className={estilos.linha}>
            <p>Apaga a conta e todos os dados financeiros. Exporte antes se quiser guardar uma cópia.</p>
            <ExcluirConta />
          </div>
        </Secao>
      </div>
    </>
  );
}
