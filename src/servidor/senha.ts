import 'server-only';
import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';

/**
 * Hash de senha com scrypt nos parâmetros mínimos da OWASP (Password Storage Cheat
 * Sheet): N = 2^17, r = 8, p = 1, ou 128 MiB de memória por tentativa. O padrão do
 * Better Auth fica abaixo disso. Os parâmetros vão dentro do hash para que um aumento
 * futuro não invalide as senhas já guardadas.
 *
 * A senha é normalizada em NFKC (NIST SP 800-63B): "é" digitado de jeitos diferentes
 * em teclados diferentes vira a mesma sequência de bytes.
 */

const PARAMETROS = { N: 2 ** 17, r: 8, p: 1 } as const;
const MEMORIA_MAXIMA = 256 * 1024 * 1024;
const TAMANHO_DO_HASH = 64;

function derivar(senha: string, sal: Buffer, tamanho: number, opcoes: ScryptOptions): Promise<Buffer> {
  return new Promise((resolver, rejeitar) => {
    scrypt(senha.normalize('NFKC'), sal, tamanho, { ...opcoes, maxmem: MEMORIA_MAXIMA }, (erro, chave) =>
      erro ? rejeitar(erro) : resolver(chave),
    );
  });
}

export async function gerarHashDeSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await derivar(senha, sal, TAMANHO_DO_HASH, PARAMETROS);
  const { N, r, p } = PARAMETROS;
  return ['scrypt', N, r, p, sal.toString('base64'), hash.toString('base64')].join('$');
}

export async function verificarSenha({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  const partes = hash.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [N, r, p] = partes.slice(1, 4).map(Number) as [number, number, number];
  // Limites contra um hash adulterado que pediria memória ou tempo absurdos.
  if (!Number.isInteger(Math.log2(N)) || N > 2 ** 20 || r < 1 || r > 32 || p < 1 || p > 16) return false;

  const esperado = Buffer.from(partes[5] ?? '', 'base64');
  if (esperado.length < 32) return false;
  const calculado = await derivar(password, Buffer.from(partes[4] ?? '', 'base64'), esperado.length, { N, r, p });
  return timingSafeEqual(calculado, esperado);
}
