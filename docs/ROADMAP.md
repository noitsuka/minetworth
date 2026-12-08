# Roadmap

## Antes de publicar

1. Configurar o GitHub, o Neon, a Vercel e o Turnstile conforme [IMPLANTACAO.md](IMPLANTACAO.md), seções 1 a 4, e rodar o checklist de publicação (seção 7).
2. Atualizar o Next.js para a release de segurança anunciada para 15/12/2026.
3. Preencher o responsável e o contato da política de privacidade.
4. Testar a restauração de backup no projeto Neon de testes.
5. Medir Core Web Vitals em produção (LCP, INP e CLS no percentil 75) e registrar em TESTES.md.

## Depois

- Reconhecer na importação as transferências e os pagamentos de fatura que ainda não estão no app. Hoje só os já registrados ou agendados casam com o extrato; os outros entram como despesa.
- Regras de categorização automática definidas pelo usuário ("Uber" → Transporte).
- Anexar comprovantes a lançamentos (exige armazenamento de arquivos e revisão de privacidade).
- Divisão de despesas entre pessoas.
- Aplicativo instalável (PWA) com uso offline de leitura.
