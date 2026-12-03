import { describe, expect, it } from 'vitest';
import { gerarHashDeSenha, verificarSenha } from './senha';

describe('hash de senha', () => {
  it('confere a senha certa e recusa a errada', async () => {
    const hash = await gerarHashDeSenha('correta-cavalo-bateria-grampo');
    expect(hash).toMatch(/^scrypt\$131072\$8\$1\$/);
    expect(await verificarSenha({ hash, password: 'correta-cavalo-bateria-grampo' })).toBe(true);
    expect(await verificarSenha({ hash, password: 'correta-cavalo-bateria-grampO' })).toBe(false);
  });

  it('gera sal diferente a cada vez', async () => {
    expect(await gerarHashDeSenha('mesma senha 123')).not.toBe(await gerarHashDeSenha('mesma senha 123'));
  });

  it('trata formas Unicode equivalentes como a mesma senha', async () => {
    const composta = 'ação-pé-ônibus';
    const decomposta = composta.normalize('NFD');
    expect(composta).not.toBe(decomposta);
    const hash = await gerarHashDeSenha(composta);
    expect(await verificarSenha({ hash, password: decomposta })).toBe(true);
  });

  it('recusa hash malformado ou com parâmetros abusivos', async () => {
    expect(await verificarSenha({ hash: 'bcrypt$x', password: 'a' })).toBe(false);
    expect(await verificarSenha({ hash: 'scrypt$1048577$8$1$c2Fs$aGFzaA==', password: 'a' })).toBe(false);
    expect(await verificarSenha({ hash: `scrypt$${2 ** 22}$8$1$c2Fs$${'A'.repeat(88)}`, password: 'a' })).toBe(false);
  });
});
