import { Check, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CabecalhoDaPagina, Etiqueta, Secao } from '@/componentes/basicos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Linha, Lista } from '@/componentes/lista';
import { formatarData } from '@/dominio/datas';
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
} from './formularios';

export const metadata: Metadata = { title: 'Configurações' };

const TEMAS = [
  { valor: 'sistema', rotulo: 'Igual ao sistema' },
  { valor: 'claro', rotulo: 'Claro' },
  { valor: 'escuro', rotulo: 'Escuro' },
] as const;

function quando(instante: Date, fuso: string, hoje: string): string {
  const data = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante);
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(instante);
  const dia = data.slice(0, 4) === hoje.slice(0, 4) ? formatarData(data, 'diaMes') : `${formatarData(data, 'diaMes')} de ${data.slice(0, 4)}`;
  return `${dia} às ${hora}`;
}

// O Better Auth guarda o IPv6 cortado no prefixo da rede e completado com zeros: não identifica o aparelho.
const ehIpv4 = (ip: string | null): ip is string => Boolean(ip && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip));

export default async function PaginaDeConfiguracoes() {
  const contexto = await obterContexto();
  const sessao = await obterSessao();
  // A sessão deste aparelho no topo: com várias abertas, ela ficava perdida no meio da lista.
  const sessoes = (await listarSessoes(contexto.usuarioId)).sort((a, b) => Number(b.id === sessao?.session.id) - Number(a.id === sessao?.session.id));
  // `||`: logo depois de escolher "Igual ao sistema", o cookie apagado volta nesta resposta com valor vazio.
  const tema = (await cookies()).get('tema')?.value || 'sistema';
  const doisFatoresAtivo = Boolean((sessao?.user as { twoFactorEnabled?: boolean } | undefined)?.twoFactorEnabled);

  return (
    <>
      <CabecalhoDaPagina titulo="Configurações" />
      <div className={estilos.grade}>
        <Secao titulo="Perfil" rotuloId="perfil">
          <FormularioDePerfil nome={contexto.nome} email={contexto.email} />
        </Secao>

        <Secao titulo="Aparência e região" rotuloId="preferencias">
          <div className={estilos.formulario}>
            {/* Pílulas como as do período: a escolha vale na hora, pelo formulário, também sem JavaScript. */}
            <form action={escolherTema} className={estilosDosCampos.campo}>
              <span id="rotulo-do-tema" className={estilosDosCampos.rotulo}>
                Tema
              </span>
              <div className={estilos.temas} role="group" aria-labelledby="rotulo-do-tema">
                {TEMAS.map((t) => (
                  <button key={t.valor} type="submit" name="tema" value={t.valor} aria-pressed={tema === t.valor}>
                    {tema === t.valor && <Check aria-hidden />}
                    {t.rotulo}
                  </button>
                ))}
              </div>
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
          <div className={estilos.formulario} id="seguranca">
            <FormularioDeSenha />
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
            <Lista rotulo="Sessões abertas">
              {sessoes.map((s) => {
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
              })}
            </Lista>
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
