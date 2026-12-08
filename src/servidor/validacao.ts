import { z } from 'zod';
import { CORES } from '@/dominio/categorias';
import { ehDataValida, ehMesValido } from '@/dominio/datas';
import { lerValor } from '@/dominio/dinheiro';

/*
 * Esquemas de entrada das Server Actions. Tudo o que chega do navegador passa por aqui
 * antes de tocar no banco: o formulário é uma fronteira de confiança, mesmo o nosso.
 * Chaves desconhecidas são descartadas pelo Zod, o que impede mass assignment
 * (ninguém consegue mandar `usuarioId` ou `efetivado` por um campo extra).
 */

export const zId = z.uuid('Registro inválido.');

export const zTexto = (maximo: number) =>
  z
    .string('Preencha este campo.')
    .trim()
    .min(1, 'Preencha este campo.')
    .max(maximo, `Use no máximo ${maximo} caracteres.`);

export const zTextoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo, `Use no máximo ${maximo} caracteres.`)
    .optional()
    .transform((t) => t || null);

/** Valor digitado em reais ("1.234,56") convertido para centavos positivos. */
export const zValor = z.string('Informe o valor.').transform((texto, ctx) => {
  const centavos = lerValor(texto);
  if (centavos === null || centavos <= 0) {
    ctx.addIssue({ code: 'custom', message: 'Informe um valor maior que zero, como 49,90.' });
    return z.NEVER;
  }
  return centavos;
});

/** Valor que pode ser zero ou negativo, como um saldo inicial de conta no cheque especial. */
export const zValorComSinal = z.string().transform((texto, ctx) => {
  const centavos = lerValor(texto || '0');
  if (centavos === null) {
    ctx.addIssue({ code: 'custom', message: 'Informe um valor como 1.250,00 ou -80,00.' });
    return z.NEVER;
  }
  return centavos;
});

/** Como zValorComSinal, mas o campo vazio é recusado: num ajuste, vazio não pode virar zero. */
export const zValorComSinalInformado = z.string().min(1, 'Informe o valor.').pipe(zValorComSinal);

/** O dia vem vazio na tela: vazio pede o dia, e não "use um dia de 1 a 31". */
export const zDia = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.coerce.number('Informe o dia.').int('Use um dia de 1 a 31.').min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.'),
);

export const zData = z.string('Informe a data.').refine(ehDataValida, 'Informe uma data válida.');

export const zMes = z.string().refine(ehMesValido, 'Mês inválido.');

/**
 * Colado do app autenticador, o código vem como "123 456": sem os espaços, se sobrarem 6 números.
 * O resto só perde os espaços das pontas; o hífen do código de recuperação fica.
 */
function juntarCodigo(texto: string): string {
  const semEspacos = texto.replace(/\s/g, '');
  return /^\d{6}$/.test(semEspacos) ? semEspacos : texto.trim();
}

/** Código de 6 números do app autenticador (TOTP). */
export const zCodigoDoAutenticador = z.string().transform(juntarCodigo).pipe(z.string().regex(/^\d{6}$/));

/** Na entrada: os 6 números do app ou um código de recuperação. */
export const zCodigoDeVerificacao = z
  .string()
  .transform(juntarCodigo)
  .pipe(z.string().regex(/^(\d{6}|[\w-]{8,20})$/, 'Digite os 6 números do app autenticador ou um código de recuperação.'));

export const zCor = z.enum(CORES, 'Escolha uma cor da lista.');

/** Caixa de seleção de formulário HTML: presente = "on", ausente = undefined. */
export const zMarcado = z
  .string()
  .optional()
  .transform((v) => v === 'on' || v === 'true');

export const zEtiquetas = z
  .string()
  .optional()
  .transform((texto) =>
    [...new Set((texto ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean))].slice(0, 10),
  )
  .pipe(z.array(z.string().max(30, 'Cada etiqueta pode ter até 30 caracteres.')));

export type ErrosDeCampo = Record<string, string>;

/** Converte os erros do Zod em uma mensagem por campo, para mostrar ao lado de cada um. */
export function errosPorCampo(erro: z.ZodError): ErrosDeCampo {
  const campos: ErrosDeCampo = {};
  for (const problema of erro.issues) {
    const chave = problema.path.join('.') || 'formulario';
    campos[chave] ??= problema.message;
  }
  return campos;
}

export function lerFormulario(dados: FormData): Record<string, string> {
  const objeto: Record<string, string> = {};
  for (const [chave, valor] of dados) {
    if (typeof valor === 'string' && !chave.startsWith('$')) objeto[chave] = valor;
  }
  return objeto;
}
