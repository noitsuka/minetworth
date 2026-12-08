import { describe, expect, it, vi } from 'vitest';
import { chaveDoIp, ipDaRequisicao } from './limite-de-taxa';

const cabecalho = vi.hoisted(() => ({ valores: {} as Record<string, string> }));
vi.mock('next/headers', () => ({ headers: async () => new Headers(cabecalho.valores) }));

describe('chave do IP nos limites', () => {
  it('IPv4 fica como veio', () => {
    expect(chaveDoIp('10.140.212.43')).toBe('10.140.212.43');
  });

  it('IPv6 conta pelo /64: endereços do mesmo prefixo dão a mesma chave, em qualquer grafia', () => {
    const chave = chaveDoIp('2001:db8:8e18:7db3::1');
    expect(chave).toBe('2001:db8:8e18:7db3::/64');
    expect(chaveDoIp('2001:0db8:8E18:7db3:0000:0000:0000:ffff')).toBe(chave);
    expect(chaveDoIp('2001:db8:8e18:7db3:a1b2:c3d4:e5f6:789')).toBe(chave);
    expect(chaveDoIp('2001:db8:8e18:7db4::1')).not.toBe(chave);
  });

  it('o "::" pode estar no começo, no meio ou no fim', () => {
    expect(chaveDoIp('::1')).toBe('0:0:0:0::/64');
    expect(chaveDoIp('fe80::')).toBe('fe80:0:0:0::/64');
    expect(chaveDoIp('2001:db8::7db3:1:2:3')).toBe('2001:db8:0:0::/64');
  });

  it('IPv4 mapeado em IPv6 volta a ser o IPv4, nas duas grafias', () => {
    expect(chaveDoIp('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(chaveDoIp('::FFFF:a00:1')).toBe('10.0.0.1');
  });

  it('valor que não é IP fica como veio', () => {
    expect(chaveDoIp('desconhecido')).toBe('desconhecido');
    expect(chaveDoIp('2001:db8::zz')).toBe('2001:db8::zz');
  });

  it('ipDaRequisicao usa o primeiro endereço de x-forwarded-for, já como chave', async () => {
    cabecalho.valores = { 'x-forwarded-for': '2001:db8:8e18:7db3::abcd, 10.0.0.9' };
    expect(await ipDaRequisicao()).toBe('2001:db8:8e18:7db3::/64');
    cabecalho.valores = {};
    expect(await ipDaRequisicao()).toBe('desconhecido');
  });

  it('ação reenviada pelo Next de uma página para outra divide uma chave só, qualquer que seja o IP que chega', async () => {
    cabecalho.valores = { 'x-forwarded-for': '10.0.0.9', 'x-action-forwarded': '1' };
    expect(await ipDaRequisicao()).toBe('encaminhado');
    cabecalho.valores = { 'x-forwarded-for': '10.7.7.7', 'x-action-forwarded': '1' };
    expect(await ipDaRequisicao()).toBe('encaminhado');
  });
});
