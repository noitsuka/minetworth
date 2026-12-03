import type { ReactNode } from 'react';
import { Aviso } from '@/componentes/basicos';
import estilos from './leitura.module.css';

/**
 * Quem responde pelos dados e como falar com essa pessoa. Vem da configuração de quem
 * publica a MiNetworth, lida a cada requisição; o código não inventa nome nem contato.
 */
export function lerResponsavel(): { pronto: boolean; nome: ReactNode; contato: ReactNode } {
  const nome = process.env.RESPONSAVEL_PELOS_DADOS?.trim();
  const email = process.env.EMAIL_DE_PRIVACIDADE?.trim();
  return {
    pronto: Boolean(nome && email),
    nome: nome || <span className={estilos.pendente}>[responsável não configurado]</span>,
    contato: email ? <a href={`mailto:${email}`}>{email}</a> : <span className={estilos.pendente}>[e-mail de privacidade não configurado]</span>,
  };
}

/** Só aparece antes de o responsável configurar o ambiente. */
export function AvisoDePendencia({ titulo }: { titulo: string }) {
  return (
    <div className={estilos.bloco}>
      <Aviso tom="atencao" titulo={titulo}>
        Faltam o responsável pelos dados e o e-mail de privacidade. Quem publica a MiNetworth precisa definir as variáveis de
        ambiente <code>RESPONSAVEL_PELOS_DADOS</code> e <code>EMAIL_DE_PRIVACIDADE</code> antes de abrir o cadastro.
      </Aviso>
    </div>
  );
}
