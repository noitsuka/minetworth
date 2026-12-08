import 'server-only';
import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { sql } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { hojeNoFuso } from '@/dominio/datas';
import { segredoAtual } from './ambiente';
import { banco } from './banco/cliente';
import { ErroDeNegocio } from './erros';

/*
 * Limites de tentativa guardados no Postgres. Em funções serverless cada instância tem a própria memória,
 * então um contador em memória não limitaria nada. As Server Actions chamam a API do Better Auth direto,
 * e ele não tem rota HTTP no app: os limites de entrada, cadastro e recuperação são todos estes.
 * As chaves são HMAC de IP, nome de usuário e id do usuário: o banco guarda contagens, não identificadores.
 *
 * A política, com a fonte ou a conta de cada número, está em docs/SEGURANCA.md ("Limites de tentativa").
 */

export const MINUTO = 60;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;

/** Chave, máximo e janela em segundos. */
export type Limite = readonly [chave: string, maximo: number, janela: number];

const guardada = (chave: string) => createHmac('sha256', segredoAtual()).update(chave).digest('base64url');

/** Janela fixa: soma `peso` à contagem e diz se ela ainda está dentro do máximo. Peso negativo devolve vagas. */
export async function consumirTentativa(chave: string, limite: number, janelaEmSegundos: number, peso = 1): Promise<boolean> {
  const { rows } = await banco().execute<{ contagem: number }>(sql`
    insert into limite_de_taxa (chave, contagem, janela_iniciada_em)
    values (${guardada(chave)}, ${peso}, now())
    on conflict (chave) do update set
      contagem = case
        when limite_de_taxa.janela_iniciada_em < now() - make_interval(secs => ${janelaEmSegundos}) then ${peso}
        else limite_de_taxa.contagem + ${peso}
      end,
      janela_iniciada_em = case
        when limite_de_taxa.janela_iniciada_em < now() - make_interval(secs => ${janelaEmSegundos}) then now()
        else limite_de_taxa.janela_iniciada_em
      end
    returning contagem`);

  if (Math.random() < 0.01) {
    await banco().execute(sql`delete from limite_de_taxa where janela_iniciada_em < now() - interval '1 day'`);
  }
  return (rows[0]?.contagem ?? Number.POSITIVE_INFINITY) <= limite;
}

export const consumir = ([chave, maximo, janela]: Limite, peso = 1) => consumirTentativa(chave, maximo, janela, peso);
export const devolver = (...limites: Limite[]) => Promise.all(limites.map((limite) => consumir(limite, -1)));

/** A senha certa esquece as falhas anteriores daquele nome (NIST SP 800-63B-4, 3.2.2). */
export async function zerarTentativas(...chaves: string[]): Promise<void> {
  for (const chave of chaves) await banco().execute(sql`delete from limite_de_taxa where chave = ${guardada(chave)}`);
}

const LIVRES = 5;
const PRIMEIRA_ESPERA = 30;
const ESPERA_MAXIMA = HORA;
const SEGUIDAS_NO_MAXIMO = 100;

/**
 * Espera crescente entre senhas erradas: 5 livres; depois, 30 s desde a última tentativa, dobrando a cada
 * erro até 1 hora; com 100 seguidas, para (NIST SP 800-63B-4, 3.2.2). A contagem sobe antes do hash, numa
 * instrução só, para pedidos simultâneos não passarem juntos pelas tentativas livres. Só a senha certa
 * (zerarTentativas) ou um dia inteiro sem tentativas zeram a contagem.
 */
export async function consumirComEspera(chave: string): Promise<boolean> {
  const { rows } = await banco().execute<{ contagem: number }>(sql`
    insert into limite_de_taxa (chave, contagem, janela_iniciada_em)
    values (${guardada(chave)}, 1, now())
    on conflict (chave) do update set
      contagem = case when limite_de_taxa.janela_iniciada_em < now() - interval '1 day' then 1 else limite_de_taxa.contagem + 1 end,
      janela_iniciada_em = now()
    where limite_de_taxa.janela_iniciada_em < now() - interval '1 day'
      or limite_de_taxa.contagem < ${LIVRES}
      or (
        limite_de_taxa.contagem < ${SEGUIDAS_NO_MAXIMO}
        and limite_de_taxa.janela_iniciada_em <= now() - make_interval(secs => least(${ESPERA_MAXIMA}, ${PRIMEIRA_ESPERA} * power(2, limite_de_taxa.contagem - ${LIVRES})))
      )
    returning contagem`);
  return rows.length > 0;
}

// Orçamento diário de hashes de senha no app inteiro (scrypt de 128 MiB). A conta, em docs/SEGURANCA.md: o plano
// Hobby da Vercel dá 4 h de CPU ativa por mês e, se passar, pausa o projeto por 30 dias; metade fica para os
// hashes; cada um custa 0,66 s (máximo de 0,33 s em 20 medições num Ryzen 5 5500 com Node 26, vezes 2 pela vCPU
// da Vercel, que não foi medida); uma janela de 30 dias encosta em 31 datas.
export const HASHES_POR_DIA = Math.floor((4 * HORA * 0.5) / (0.33 * 2) / 31);
// Quem não resolveu a verificação contra robôs (desafio.ts) alcança só uma parte do orçamento: dois terços se
// já provou algo além do nome (sessão aberta, navegador reconhecido ou código de recuperação), um terço se não.
// O último terço fica para quem resolveu: robôs sem a verificação, mesmo com contas próprias, não o alcançam.
export const HASHES_SEM_DESAFIO = Math.floor((HASHES_POR_DIA * 2) / 3);
export const HASHES_SEM_DESAFIO_NEM_PROVA = Math.floor(HASHES_POR_DIA / 3);
export const ORCAMENTO_ESGOTADO =
  'A MiNetworth chegou ao limite de verificações de senha de hoje, que existe para o app continuar gratuito. Tente de novo depois da meia-noite, no horário de Brasília.';

/** Conta antes do hash, com peso igual ao número de hashes. Vira na meia-noite de Brasília. */
export const orcamentoDeHashes = ({ desafio, prova }: { desafio: boolean; prova: boolean }): Limite => [
  `hash:dia:${hojeNoFuso('America/Sao_Paulo')}`,
  desafio ? HASHES_POR_DIA : prova ? HASHES_SEM_DESAFIO : HASHES_SEM_DESAFIO_NEM_PROVA,
  DIA,
];

/*
 * Navegador reconhecido: depois da senha certa (e do 2FA, se houver), o navegador recebe um cookie que prova
 * que já entrou naquela conta. Com ele, a entrada não depende das contagens por conexão nem da espera por
 * senhas erradas de outras pessoas naquele nome, e conta só as próprias falhas. Quem divide o IP com um
 * atacante, ou tem o nome atacado, continua entrando no navegador de sempre (OWASP, "Slow Down Online
 * Guessing Attacks with Device Cookies"; Authentication Cheat Sheet: o bloqueio não pode virar negação de
 * serviço contra o dono da conta). A assinatura inclui o hash da senha guardado: trocar a senha, inclusive
 * pela recuperação, invalida os cookies de quem entrou com a senha antiga.
 */
const COOKIE_DO_NAVEGADOR = process.env.NODE_ENV === 'production' ? '__Secure-minetworth.navegador' : 'minetworth.navegador';

async function assinaturaDoNavegador(nomeDeUsuario: string, id: string): Promise<string> {
  const { rows } = await banco().execute<{ senha: string | null }>(sql`
    select a.password as senha from account a join "user" u on u.id = a.user_id
    where u.username = ${nomeDeUsuario} and a.provider_id = 'credential'`);
  return createHmac('sha256', Buffer.from(hkdfSync('sha256', segredoAtual(), '', 'minetworth:navegador-reconhecido', 32)))
    .update(`${nomeDeUsuario}:${id}:${rows[0]?.senha ?? ''}`)
    .digest('base64url');
}

/** Id do navegador, se o cookie dele vale para este nome de usuário (já normalizado) e a senha atual; senão, null. */
export async function navegadorReconhecido(nomeDeUsuario: string): Promise<string | null> {
  const [id, assinatura] = ((await cookies()).get(COOKIE_DO_NAVEGADOR)?.value ?? '').split('.');
  if (!id || !assinatura) return null;
  const esperada = Buffer.from(await assinaturaDoNavegador(nomeDeUsuario, id));
  const recebida = Buffer.from(assinatura);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida) ? id : null;
}

/** Só o id aleatório e a assinatura vão no cookie; o nome de usuário não. */
export async function reconhecerNavegador(nomeDeUsuario: string): Promise<void> {
  const id = randomBytes(16).toString('base64url');
  (await cookies()).set(COOKIE_DO_NAVEGADOR, `${id}.${await assinaturaDoNavegador(nomeDeUsuario, id)}`, {
    path: '/',
    maxAge: 365 * DIA,
    sameSite: 'lax',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
  });
}

// Linhas gravadas por dia, pela data de Brasília. No pior caso que a validação aceita (todo texto no tamanho máximo,
// com caracteres de 3 e 4 bytes que não comprimem), uma linha de lançamento ocupa uns 6,3 KB com os índices (medido em
// limite-de-taxa.test.ts): 15 mil por dia levam mais de 10 dias para encher o 1 GB do Neon Free, mais que o
// intervalo da conferência semanal de uso. A conta está em docs/SEGURANCA.md.
export const LINHAS_POR_USUARIO_POR_DIA = 10_000;
export const LINHAS_POR_DIA = 15_000;
export const LINHAS_DO_USUARIO_ESGOTADAS =
  'Isso passa do limite de gravações de hoje: 10 mil por pessoa, contando cada parcela, cada vencimento de conta fixa e cada linha importada. Tente de novo depois da meia-noite, no horário de Brasília.';
export const LINHAS_DO_APP_ESGOTADAS =
  'A MiNetworth chegou ao limite de gravações de hoje, que existe para o app continuar gratuito. Tente de novo depois da meia-noite, no horário de Brasília.';

/**
 * Teto de gravações: 60 pedidos por minuto por usuário e, por dia, 10 mil linhas por usuário e 15 mil no app.
 * Uso normal não chega perto; os tetos existem para um script com sessão válida, ou muitas contas criadas
 * para isso, não encherem o banco nem a conta da hospedagem. `linhas` é o máximo de linhas que o pedido
 * grava (parcelas, vencimentos de uma conta fixa nova, transações importadas) e é contado antes de gravar.
 * Devolve a função que devolve essas linhas, para quem descobre depois que nada foi gravado.
 */
export async function limitarEscritas(usuarioId: string, peso = 1, linhas = peso): Promise<() => Promise<void>> {
  if (!(await consumirTentativa(`escrita:usuario:${usuarioId}`, 60, 60, peso))) {
    throw new ErroDeNegocio('Muitas gravações seguidas. Espere um minuto e tente de novo.');
  }
  const dia = hojeNoFuso('America/Sao_Paulo');
  const doUsuario: Limite = [`linhas:usuario:${usuarioId}:${dia}`, LINHAS_POR_USUARIO_POR_DIA, DIA];
  const doApp: Limite = [`linhas:app:${dia}`, LINHAS_POR_DIA, DIA];
  const devolverLinhas = async (...limites: Limite[]) => {
    await Promise.all(limites.map((limite) => consumir(limite, -linhas)));
  };
  // O pedido recusado devolve o que contou: senão um parcelamento grande recusado gastaria o resto do dia.
  if (!(await consumir(doUsuario, linhas))) {
    await devolverLinhas(doUsuario);
    throw new ErroDeNegocio(LINHAS_DO_USUARIO_ESGOTADAS);
  }
  if (!(await consumir(doApp, linhas))) {
    await devolverLinhas(doUsuario, doApp);
    throw new ErroDeNegocio(LINHAS_DO_APP_ESGOTADAS);
  }
  return () => devolverLinhas(doUsuario, doApp);
}

// Bytes lidos do banco por dia, pela data de Brasília, nas leituras que trazem muitas linhas de uma vez (exportação,
// conferência e importação de extrato), no app inteiro: metade dos 5 GB de transferência do mês do Neon Free, numa
// janela que encosta em 31 datas. Conta bytes, e não lançamentos, porque um lançamento sai com 0,4 KB a 4,1 KB.
// A conta está em docs/SEGURANCA.md.
export const BYTES_LIDOS_POR_DIA = Math.floor((5e9 * 0.5) / 31);
export const LEITURAS_DO_APP_ESGOTADAS =
  'A MiNetworth chegou ao limite de importações e exportações de hoje, que existe para o app continuar gratuito. Tente de novo depois da meia-noite, no horário de Brasília.';

/**
 * Teto do app para as leituras pesadas: a transferência do Neon, quando acaba, desliga o banco para todos até o
 * mês seguinte. `bytes` é quanto a leitura vai tirar do banco, estimado antes de ler; a recusada devolve o que contou.
 */
export async function limitarBytesLidos(bytes: number): Promise<boolean> {
  // Acima do teto a recusa é certa; o corte mantém a contagem dentro do integer da coluna.
  const peso = Math.min(bytes, BYTES_LIDOS_POR_DIA + 1);
  const doApp: Limite = [`leitura:app:${hojeNoFuso('America/Sao_Paulo')}`, BYTES_LIDOS_POR_DIA, DIA];
  if (await consumir(doApp, peso)) return true;
  await consumir(doApp, -peso);
  return false;
}

/**
 * Teto diário por usuário, pela data de Brasília, de uma leitura que traz muitos lançamentos de uma vez
 * (exportação, conferência do extrato), e o teto do app. `medir` diz quantos bytes ela vai tirar do banco e só
 * roda dentro do teto do usuário; recusada pelo app, a leitura devolve a vaga do usuário. Diz quem recusou.
 */
export async function limitarLeitura(nome: string, usuarioId: string, maximo: number, medir: () => Promise<number>): Promise<'usuario' | 'app' | null> {
  const doUsuario: Limite = [`${nome}:usuario:${usuarioId}:${hojeNoFuso('America/Sao_Paulo')}`, maximo, DIA];
  if (!(await consumir(doUsuario))) return 'usuario';
  if (await limitarBytesLidos(await medir())) return null;
  await devolver(doUsuario);
  return 'app';
}

/**
 * IP do cliente. Na Vercel, x-forwarded-for é reescrito pela borda e não aceita valor
 * vindo do cliente; atrás de outro proxy, revise esta função.
 *
 * Pedido com x-action-forwarded é recusado antes de qualquer contagem. O Next põe esse cabeçalho ao
 * reenviar uma ação mandada a uma página que não a tem (next/dist/server/app-render/action-handler.js,
 * createForwardedActionResponse), e na Vercel o reenvio chegaria com o IP da própria função. O Next
 * também aceita o cabeçalho vindo do cliente, o que daria a um IP um segundo balde de tentativas.
 * O app não reenvia ações no uso normal: quem manda esse cabeçalho é um script.
 */
export async function ipDaRequisicao(): Promise<string> {
  const cabecalhos = await headers();
  if (cabecalhos.has('x-action-forwarded')) throw new Error('Ação reenviada recusada.');
  const valor = cabecalhos.get('x-forwarded-for') ?? '';
  return chaveDoIp(valor.split(',')[0]?.trim() || 'desconhecido');
}

/**
 * IPv4 fica como veio. IPv6 vira o prefixo /64: um provedor comum entrega um /64 inteiro a cada
 * cliente, e contar por endereço daria 2^64 chaves a uma pessoa só. IPv4 mapeado (::ffff:a.b.c.d) volta a IPv4.
 */
export function chaveDoIp(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  // O IPv4 escrito no fim de um IPv6 ocupa dois grupos.
  const texto = ip.toLowerCase().replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => `${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`);
  const [esquerda = [], direita] = texto.split('::').map((parte) => (parte ? parte.split(':') : []));
  const grupos = direita ? [...esquerda, ...Array<string>(8 - esquerda.length - direita.length).fill('0'), ...direita] : esquerda;
  const numeros = grupos.map((g) => parseInt(g, 16));
  if (numeros.slice(0, 5).every((n) => n === 0) && numeros[5] === 0xffff) {
    return [numeros[6]! >> 8, numeros[6]! & 255, numeros[7]! >> 8, numeros[7]! & 255].join('.');
  }
  return `${numeros
    .slice(0, 4)
    .map((n) => n.toString(16))
    .join(':')}::/64`;
}
