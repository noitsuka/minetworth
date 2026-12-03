# Roadmap

## Antes de publicar

1. Configurar Neon, Resend e Vercel conforme [IMPLANTACAO.md](IMPLANTACAO.md) e rodar o checklist de publicação.
2. Atualizar o Next.js para a release de segurança anunciada para 15/12/2026.
3. Preencher o responsável e o contato da política de privacidade.
4. Teste de restauração de backup no Neon.
5. Medir Core Web Vitals em produção (LCP, INP e CLS no percentil 75) e registrar em TESTES.md.

## Depois

- Detectar transferências e pagamentos de fatura em extratos importados.
- Regras de categorização automática definidas pelo usuário ("Uber" → Transporte).
- Anexar comprovantes a lançamentos (exige armazenamento de arquivos e revisão de privacidade).
- Lembretes de vencimento por e-mail, opcionais.
- Divisão de despesas entre pessoas.
- Aplicativo instalável (PWA) com uso offline de leitura.
- Open Finance, se houver caminho regulatório viável para um projeto deste porte.
