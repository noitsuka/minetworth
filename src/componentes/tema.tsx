'use client';

import { Check } from 'lucide-react';
import { useEffect } from 'react';
import { useFormStatus } from 'react-dom';

const TEMAS = [
  { valor: 'sistema', rotulo: 'Igual ao sistema' },
  { valor: 'claro', rotulo: 'Claro' },
  { valor: 'escuro', rotulo: 'Escuro' },
] as const;

export type Tema = (typeof TEMAS)[number]['valor'];

let congelamentos = 0;

// Por dois quadros, a regra de base.css desliga as transições: o primeiro pinta as cores novas de uma
// vez, e no seguinte elas voltam. A contagem cobre dois toques seguidos.
function congelarTransicoes(raiz: HTMLElement) {
  congelamentos++;
  raiz.dataset.trocandoTema = '';
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (--congelamentos === 0) delete raiz.dataset.trocandoTema;
    }),
  );
}

/**
 * Troca o tema no <html> já no toque; o cookie, que vale para as próximas páginas, a Server Action grava.
 * shortcut: se o envio falhar (sem rede), a tela de erro fica no tema novo e a próxima carga volta ao
 * antigo; se isso incomodar, devolver o data-tema ao valor do cookie quando a ação falhar.
 */
export function aplicarTema(tema: Tema) {
  const raiz = document.documentElement;
  congelarTransicoes(raiz);
  if (tema === 'sistema') delete raiz.dataset.tema;
  else raiz.dataset.tema = tema;
}

/**
 * As pílulas do tema, dentro do <form> da Server Action de uma página de Server Component.
 * Enquanto o cookie é gravado, a pílula tocada já aparece escolhida: useFormStatus dá o valor enviado
 * e deixa o formulário ser de Server Component, o que useOptimistic com uma ação cliente não deixaria.
 */
export function PilulasDoTema({ tema, className }: { tema: Tema; className?: string }) {
  const { pending, data } = useFormStatus();
  const enviado = TEMAS.find((t) => t.valor === data?.get('tema'))?.valor;
  const escolhido = (pending && enviado) || tema;
  return (
    <div className={className} role="group" aria-labelledby="rotulo-do-tema">
      {TEMAS.map((t) => (
        <button key={t.valor} type="submit" name="tema" value={t.valor} aria-pressed={escolhido === t.valor} onClick={() => aplicarTema(t.valor)}>
          {escolhido === t.valor && <Check aria-hidden />}
          {t.rotulo}
        </button>
      ))}
    </div>
  );
}

/**
 * Com "Igual ao sistema", o sistema pode trocar de claro para escuro sozinho (ao anoitecer, por
 * exemplo). shortcut: no Chromium, com a mídia emulada, o evento chega um quadro depois das cores
 * novas, então sobra um quadro com as transições saindo das cores antigas (eram 150 ms); se aparecer
 * num aparelho real, a saída é trocar as transições de cor por troca seca nos controles.
 */
export function OuvinteDoTema() {
  useEffect(() => {
    const escuro = matchMedia('(prefers-color-scheme: dark)');
    const aoMudar = () => {
      if (!document.documentElement.dataset.tema) congelarTransicoes(document.documentElement);
    };
    escuro.addEventListener('change', aoMudar);
    return () => escuro.removeEventListener('change', aoMudar);
  }, []);
  return null;
}
