'use client';

import { Download } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Aviso } from './basicos';
import { Botao, LinkDeBotao } from './botao';
import estilos from './codigos-de-recuperacao.module.css';
import { Copiar } from './copiar';

/**
 * Os códigos de recuperação de senha na única vez em que saem do servidor: a resposta da ação que os
 * gerou. Copiar e baixar acontecem no navegador; o .txt é montado aqui, sem pedir os códigos de novo.
 */
export function CodigosDeRecuperacao({ codigos, nomeDeUsuario, continuar }: { codigos: string[]; nomeDeUsuario?: string; continuar?: { href: string; rotulo: string } }) {
  const instrucao = useRef<HTMLParagraphElement>(null);
  // O formulário que pediu os códigos sumiu, e o foco cairia no <body>: daqui o leitor de tela segue para a lista.
  useEffect(() => instrucao.current?.focus(), []);
  const texto = codigos.join('\n');

  function baixar() {
    const conteudo = [
      'Códigos de recuperação de senha da MiNetworth',
      ...(nomeDeUsuario ? [`Nome de usuário: ${nomeDeUsuario}`] : []),
      `Gerados em ${new Date().toLocaleString('pt-BR')}`,
      '',
      'Se você esquecer a senha, use um código em "Esqueci a senha", na tela de entrada.',
      'Cada código vale uma vez. Risque o que usar.',
      '',
      ...codigos.map((c, i) => `${String(i + 1).padStart(2)}. ${c}`),
      '',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'minetworth-codigos-de-recuperacao.txt';
    link.click();
    // O download começa depois do clique, e Firefox e Safari já perderam o arquivo com a URL revogada na hora.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className={estilos.codigos}>
      <p ref={instrucao} tabIndex={-1} className={estilos.instrucao}>
        Se você esquecer a senha, cada código permite trocá-la uma vez. Eles só aparecem agora: baixe o arquivo, anote ou guarde num gerenciador de senhas.
      </p>
      <ol className={estilos.lista} aria-label="Códigos de recuperação">
        {codigos.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ol>
      <div className={estilos.acoes}>
        <Botao variante="secundario" pequeno onClick={baixar}>
          <Download aria-hidden />
          Baixar arquivo
        </Botao>
        <Copiar texto={texto} rotulo="Copiar códigos" />
      </div>
      <Aviso tom="atencao">Quem perde a senha e os códigos perde a conta. A MiNetworth não guarda e-mail nem telefone para devolver o acesso.</Aviso>
      {continuar && (
        <LinkDeBotao href={continuar.href as never} largo>
          {continuar.rotulo}
        </LinkDeBotao>
      )}
    </div>
  );
}
