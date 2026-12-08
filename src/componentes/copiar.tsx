'use client';

import { Check, Copy } from 'lucide-react';
import { useRef, useState } from 'react';
import { Botao } from './botao';
import estilos from './copiar.module.css';

/** O rótulo não muda, e o botão não muda de largura: a confirmação aparece ao lado, num role="status". */
export function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [resultado, setResultado] = useState<'copiado' | 'falhou' | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function copiar() {
    clearTimeout(espera.current);
    try {
      await navigator.clipboard.writeText(texto);
      setResultado('copiado');
    } catch {
      setResultado('falhou');
    }
    espera.current = setTimeout(() => setResultado(null), 4000);
  }
  return (
    <div className={estilos.copiar}>
      <Botao variante="secundario" pequeno onClick={copiar}>
        {resultado === 'copiado' ? <Check aria-hidden /> : <Copy aria-hidden />}
        {rotulo}
      </Botao>
      <span role="status">{resultado === 'copiado' ? 'Copiado.' : resultado === 'falhou' ? 'Não deu para copiar. Selecione o texto e copie.' : ''}</span>
    </div>
  );
}
