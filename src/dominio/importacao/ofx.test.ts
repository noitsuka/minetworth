import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VALOR_MAXIMO } from '../dinheiro';
import { ArquivoRecusado, TAMANHO_MAXIMO, ehTransacaoValida } from './arquivo';
import { lerOfx } from './ofx';

const utf8 = (texto: string) => new TextEncoder().encode(texto);
const windows1252 = (texto: string) => Uint8Array.from(texto, (c) => c.charCodeAt(0));

/** Extrato OFX 1.x como os bancos brasileiros exportam: cabeçalho chave:valor e elementos sem fechamento. */
const sgml = (transacoes: string, charset = 'CHARSET:1252') => `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
${charset}
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261203120000[-3:BRT]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>0341<ACCTID>12345<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261101<DTEND>20261203
${transacoes}
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1000.00<DTASOF>20261203</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
`;

type Campos = Partial<Record<'DTPOSTED' | 'TRNAMT' | 'FITID' | 'MEMO' | 'NAME', string>>;
let proximoFitid = 0;
const stmttrn = (campos: Campos = {}) => {
  const todos = { DTPOSTED: '20261201', TRNAMT: '-10.00', FITID: `F${++proximoFitid}`, MEMO: 'Compra', ...campos };
  const tags = Object.entries(todos).flatMap(([tag, valor]) => (valor === undefined ? [] : [`<${tag}>${valor}`]));
  return `<STMTTRN>\n<TRNTYPE>OTHER\n${tags.join('\n')}\n</STMTTRN>`;
};
const umaTransacao = (campos: Campos) => lerOfx(utf8(sgml(stmttrn(campos))));

describe('lerOfx', () => {
  it('lê OFX 1.x sem tags de fechamento, usando só AAAAMMDD da data', () => {
    const { transacoes, erros } = lerOfx(
      windows1252(
        sgml(`<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261130230000[-3:BRT]
<TRNAMT>-45.50
<FITID>2026113001
<MEMO>Padaria São João
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261201000000
<TRNAMT>1500,00
<FITID>2026120101
<NAME>Salário
</STMTTRN>`),
      ),
    );
    expect(erros).toEqual([]);
    expect(transacoes).toEqual([
      { data: '2026-11-30', valor: -4550, descricao: 'Padaria São João', idExterno: '2026113001' },
      { data: '2026-12-01', valor: 150000, descricao: 'Salário', idExterno: '2026120101' },
    ]);
    expect(transacoes.every(ehTransacaoValida)).toBe(true);
  });

  it('lê OFX 2.x em XML, tolerando espaços e quebras de linha dentro e entre as tags', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<?OFX OFXHEADER="200" VERSION="220" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
    <BANKTRANLIST>
      <STMTTRN>
        <TRNTYPE>DEBIT</TRNTYPE>
        <DTPOSTED>
          20261202
        </DTPOSTED>
        <TRNAMT> -1234.56 </TRNAMT>
        <FITID>abc-1</FITID>
        <NAME>Loja</NAME>
        <MEMO>Compra   em
           duas linhas &amp; espaços</MEMO>
      </STMTTRN>
      < STMTTRN ><TRNAMT>10</TRNAMT><DTPOSTED>20261203120000.000[-3:BRT]</DTPOSTED><FITID>abc-2</FITID><PAYEE><NAME>C&amp;A</NAME></PAYEE></ STMTTRN >
    </BANKTRANLIST>
  </CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>
</OFX>`;
    expect(lerOfx(utf8(xml))).toEqual({
      transacoes: [
        { data: '2026-12-02', valor: -123456, descricao: 'Compra em duas linhas & espaços', idExterno: 'abc-1' },
        { data: '2026-12-03', valor: 1000, descricao: 'C&A', idExterno: 'abc-2' },
      ],
      erros: [],
    });
  });

  it.each([
    ['1252 declarado e usado', 'CHARSET:1252', windows1252],
    ['1252 declarado, mas gravado em UTF-8', 'CHARSET:1252', utf8],
    ['UTF-8 declarado, mas gravado em 1252', 'CHARSET:UTF-8', windows1252],
  ])('decodifica acentos com o cabeçalho como dica: %s', (_, charset, codificar) => {
    const { transacoes } = lerOfx(codificar(sgml(stmttrn({ MEMO: 'Pão de açúcar à vista' }), charset)));
    expect(transacoes[0]?.descricao).toBe('Pão de açúcar à vista');
  });

  it.each([
    ['1.500', 150],
    ['-1,5', -150],
    ['+10', 1000],
    ['-.99', -99],
    ['12.300', 1230],
    ['999999999.99', VALOR_MAXIMO],
  ])('lê TRNAMT "%s" como %i centavos', (texto, centavos) => {
    expect(umaTransacao({ TRNAMT: texto }).transacoes[0]?.valor).toBe(centavos);
  });

  it('converte TRNAMT para centavos sem passar por ponto flutuante', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -VALOR_MAXIMO, max: VALOR_MAXIMO }).filter((v) => v !== 0),
        fc.constantFrom('.', ','),
        (centavos, separador) => {
          const absoluto = Math.abs(centavos);
          const texto = `${centavos < 0 ? '-' : ''}${Math.trunc(absoluto / 100)}${separador}${String(absoluto % 100).padStart(2, '0')}`;
          expect(umaTransacao({ TRNAMT: texto }).transacoes[0]?.valor).toBe(centavos);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('devolve as transações boas e um erro para cada transação ruim', () => {
    const { transacoes, erros } = lerOfx(
      utf8(
        sgml(
          [
            stmttrn({ TRNAMT: '1.000,00' }),
            stmttrn({ MEMO: 'Boa' }),
            stmttrn({ TRNAMT: '12.345' }),
            stmttrn({ TRNAMT: undefined }),
            stmttrn({ TRNAMT: '0.00' }),
            stmttrn({ DTPOSTED: '20260230' }),
            stmttrn({ DTPOSTED: '2026-12-01' }),
            stmttrn({ FITID: 'x'.repeat(256) }),
            stmttrn({ TRNAMT: '1000000000.00' }),
          ].join('\n'),
        ),
      ),
    );
    expect(transacoes.map((t) => t.descricao)).toEqual(['Boa']);
    expect(erros).toEqual([
      { posicao: 1, mensagem: 'Valor ilegível.' },
      { posicao: 3, mensagem: 'Valor ilegível.' },
      { posicao: 4, mensagem: 'Valor ilegível.' },
      { posicao: 5, mensagem: 'Valor zerado.' },
      { posicao: 6, mensagem: 'Data ilegível.' },
      { posicao: 7, mensagem: 'Data ilegível.' },
      { posicao: 8, mensagem: 'Identificador (FITID) longo demais.' },
      { posicao: 9, mensagem: 'Valor ilegível.' },
    ]);
  });

  it('prefere MEMO a NAME, limpa a descrição e corta em 120 caracteres', () => {
    const descricao = (campos: Campos) => umaTransacao(campos).transacoes[0]?.descricao;
    expect(descricao({ MEMO: 'Detalhe', NAME: 'Nome' })).toBe('Detalhe');
    expect(descricao({ MEMO: '  ', NAME: 'Nome' })).toBe('Nome');
    expect(descricao({ MEMO: undefined, NAME: undefined })).toBe('Sem descrição');
    expect(descricao({ MEMO: `a\tb${'c'.repeat(200)}` })).toBe(`a b${'c'.repeat(117)}`);
  });

  it('descarta o FITID que o banco repetiu dentro do arquivo', () => {
    const { transacoes } = lerOfx(
      utf8(sgml([stmttrn({ FITID: 'X' }), stmttrn({ FITID: 'X' }), stmttrn({ FITID: 'Y' }), stmttrn({ FITID: undefined })].join(''))),
    );
    expect(transacoes.map((t) => t.idExterno)).toEqual([null, null, 'Y', null]);
  });

  it('recusa arquivo grande, com transações demais, com DTD ou entidade, ou que não é OFX', () => {
    expect(() => lerOfx(new Uint8Array(TAMANHO_MAXIMO + 1))).toThrow(ArquivoRecusado);
    expect(() => lerOfx(utf8(sgml('<STMTTRN></STMTTRN>'.repeat(5_001))))).toThrow(/5\.000 transações/);
    expect(lerOfx(utf8(sgml(stmttrn().repeat(5_000)))).transacoes).toHaveLength(5_000);
    const xxe = `<?xml version="1.0"?><!DOCTYPE OFX [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><OFX><STMTTRN><MEMO>&xxe;</STMTTRN></OFX>`;
    expect(() => lerOfx(utf8(xxe))).toThrow(ArquivoRecusado);
    expect(() => lerOfx(utf8(sgml('<!entity bomba "x">' + stmttrn())))).toThrow(ArquivoRecusado);
    expect(() => lerOfx(utf8('Data;Valor\n01/12/2026;10,00\n'))).toThrow(/não parece um extrato OFX/);
  });
});
