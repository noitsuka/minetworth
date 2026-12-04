import { describe, expect, it } from 'vitest';
import { dataNoAno } from './datas';

describe('dataNoAno', () => {
  it('mostra o ano só fora do ano corrente', () => {
    expect(dataNoAno('2026-12-20', '2026-12-04')).toBe('20 de dez');
    expect(dataNoAno('2028-01-20', '2026-12-04')).toBe('20 de jan de 2028');
  });
});
