import 'server-only';
import { z } from 'zod';
import { ErroDeNegocio } from '@/servidor/erros';
import { registrarFalha } from '@/servidor/registro';
import { errosPorCampo } from '@/servidor/validacao';

/** Estado devolvido pelas Server Actions aos formulários (useActionState). */
export type EstadoDoFormulario =
  | { ok: true; mensagem?: string }
  | { ok: false; erro?: string; campos?: Record<string, string>; valores?: Record<string, string> }
  | null;

/**
 * Converte o que pode dar errado numa ação em mensagem para a tela: erro de validação
 * vira mensagem por campo, erro de regra vira o texto do próprio erro, e qualquer outra
 * falha vira uma frase genérica, com o detalhe só no log do servidor.
 */
export function falha(erro: unknown, valores?: Record<string, string>): EstadoDoFormulario {
  if (erro instanceof z.ZodError) return { ok: false, campos: errosPorCampo(erro), valores };
  if (erro instanceof ErroDeNegocio) return { ok: false, erro: erro.message, valores };
  // Redirecionamentos do Next também chegam aqui como exceção e precisam seguir adiante.
  if (erro && typeof erro === 'object' && 'digest' in erro && String((erro as { digest: unknown }).digest).startsWith('NEXT_')) throw erro;
  registrarFalha('acao', erro);
  return { ok: false, erro: 'Não foi possível salvar agora. Tente de novo. Se o erro continuar, volte mais tarde.', valores };
}
