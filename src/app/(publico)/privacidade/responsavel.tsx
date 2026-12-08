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

/** "2026-12-08" vira "8 de dezembro de 2026": a data de vigência no topo é a mesma versão gravada no aceite. */
export const dataPorExtenso = (data: string) =>
  new Date(`${data}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Só aparece até quem publica definir RESPONSAVEL_PELOS_DADOS e EMAIL_DE_PRIVACIDADE no ambiente. */
export function AvisoDePendencia({ titulo }: { titulo: string }) {
  return (
    <div className={estilos.bloco}>
      <Aviso tom="atencao" titulo={titulo}>
        Faltam o nome de quem responde pelos dados e o e-mail de privacidade. Não crie conta antes de eles aparecerem aqui.
      </Aviso>
    </div>
  );
}
