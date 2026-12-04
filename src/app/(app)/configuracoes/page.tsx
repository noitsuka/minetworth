import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { CabecalhoDaPagina, Etiqueta, Secao } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { formatarData } from '@/dominio/datas';
import { obterContexto, obterSessao } from '@/servidor/sessao';
import { listarSessoes } from '@/servidor/sessoes-abertas';
import { escolherTema } from '../acoes-da-sessao';
import { encerrarOutrasSessoes, encerrarSessao } from './acoes';
import estilos from './configuracoes.module.css';
import { descreverDispositivo } from './dispositivo';
import { AtivarDoisFatores, DesativarDoisFatores, ExcluirConta, FormularioDePerfil, FormularioDePreferencias, FormularioDeSenha } from './formularios';

export const metadata: Metadata = { title: 'Configurações' };

const TEMAS = [
  { valor: 'sistema', rotulo: 'Igual ao sistema' },
  { valor: 'claro', rotulo: 'Claro' },
  { valor: 'escuro', rotulo: 'Escuro' },
] as const;

function quando(instante: Date, fuso: string): string {
  const data = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante);
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(instante);
  return `${formatarData(data)} às ${hora}`;
}

// O Better Auth guarda o IPv6 cortado no prefixo da rede e completado com zeros: não identifica o aparelho.
const ehIpv4 = (ip: string | null): ip is string => Boolean(ip && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip));

export default async function PaginaDeConfiguracoes() {
  const contexto = await obterContexto();
  const sessao = await obterSessao();
  const sessoes = await listarSessoes(contexto.usuarioId);
  const tema = (await cookies()).get('tema')?.value ?? 'sistema';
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
            <form action={escolherTema} className={estilos.linha}>
              <p>
                <strong>Tema</strong>
                Claro, escuro ou o mesmo do aparelho.
              </p>
              <div className={estilos.temas} role="group" aria-label="Tema">
                {TEMAS.map((t) => (
                  <Botao key={t.valor} type="submit" name="tema" value={t.valor} variante="secundario" pequeno aria-pressed={tema === t.valor}>
                    {t.rotulo}
                  </Botao>
                ))}
              </div>
            </form>
            <hr className={estilos.separador} />
            <FormularioDePreferencias moeda={contexto.moeda} fuso={contexto.fuso} />
          </div>
        </Secao>

        <Secao titulo="Organização" rotuloId="organizacao">
          <ul className={estilos.links}>
            <li>
              <Link href={'/configuracoes/categorias' as never}>
                <div>
                  Categorias
                  <span>Criar, renomear, mudar a cor e arquivar.</span>
                </div>
                <ChevronRight aria-hidden />
              </Link>
            </li>
            <li>
              <Link href={'/configuracoes/dados' as never}>
                <div>
                  Importar e exportar dados
                  <span>Extratos OFX e CSV do banco, cópia completa em JSON, planilha em CSV.</span>
                </div>
                <ChevronRight aria-hidden />
              </Link>
            </li>
          </ul>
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
              {sessoes.length > 1 && (
                <form action={encerrarOutrasSessoes}>
                  <Botao type="submit" variante="secundario" pequeno>
                    Encerrar as outras
                  </Botao>
                </form>
              )}
            </div>
            <ul className={estilos.sessoes}>
              {sessoes.map((s) => {
                const dispositivo = descreverDispositivo(s.navegador);
                const entrada = quando(s.criadaEm, contexto.fuso);
                return (
                  <li key={s.id}>
                    <div>
                      {dispositivo} {s.id === sessao?.session.id && <Etiqueta tom="marca">Esta sessão</Etiqueta>}
                      <small>
                        Entrou em {entrada}
                        {ehIpv4(s.ip) ? `, IP ${s.ip}` : ''}
                      </small>
                    </div>
                    {s.id !== sessao?.session.id && (
                      <form action={encerrarSessao}>
                        <input type="hidden" name="id" value={s.id} />
                        <Botao type="submit" variante="fantasma" pequeno>
                          Encerrar
                          <span className="so-leitor">
                            {' '}
                            a sessão {dispositivo} de {entrada}
                          </span>
                        </Botao>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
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
