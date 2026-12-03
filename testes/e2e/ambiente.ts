// Endereços e segredos do ambiente E2E: PGlite em memória e build de produção, nada real.
export const PORTA_DO_APP = 3200;
export const PORTA_DO_BANCO = 5499;
export const BANCO = `postgres://postgres@127.0.0.1:${PORTA_DO_BANCO}/postgres`;
export const ENDERECO_DO_APP = `http://localhost:${PORTA_DO_APP}`;
export const SEGREDO = 'segredo-dos-testes-e2e-nao-usar-em-producao-0123';
