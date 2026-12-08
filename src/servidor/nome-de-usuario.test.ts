import { describe, expect, it } from 'vitest';
import { erroDeFormato, nomeDeExibicao, normalizarNomeDeUsuario, validarNomeDeUsuario } from './nome-de-usuario';

const NEUTRA = 'Esse nome não pode ser usado. Escolha outro.';
const validar = (texto: string) => validarNomeDeUsuario(normalizarNomeDeUsuario(texto));

describe('normalização do nome de usuário', () => {
  it('junta formas largas, tira espaços das pontas e passa para minúsculas', () => {
    expect(normalizarNomeDeUsuario('  Marina.Souza ')).toBe('marina.souza');
    expect(normalizarNomeDeUsuario('ｍａｒｉｎａ')).toBe('marina');
    // O sinal de Kelvin vira K em NFKC.
    expect(normalizarNomeDeUsuario('Karla')).toBe('karla');
  });

  it('é idempotente', () => {
    for (const texto of ['Ana_B', 'ｍａｒｉｎａ', ' joão ', 'İzmir']) {
      const uma = normalizarNomeDeUsuario(texto);
      expect(normalizarNomeDeUsuario(uma)).toBe(uma);
    }
  });

  it('o nome exibido guarda as maiúsculas', () => {
    expect(nomeDeExibicao('  Marina.Souza ')).toBe('Marina.Souza');
  });
});

describe('formato do nome de usuário', () => {
  it.each(['ana', 'marina.souza', 'joao_123', 'a1b', 'x'.repeat(30), 'a.b_c.d'])('aceita %s', (nome) => {
    expect(validar(nome)).toBeNull();
  });

  it.each([
    ['', 'Escolha um nome de usuário.'],
    ['ab', 'Use pelo menos 3 caracteres.'],
    ['a'.repeat(31), 'Use no máximo 30 caracteres.'],
    ['joão', 'Use só letras sem acento, números, ponto e sublinhado.'],
    ['ana-paula', 'Use só letras sem acento, números, ponto e sublinhado.'],
    ['ana paula', 'Use só letras sem acento, números, ponto e sublinhado.'],
    // Cirílico: "а" parece "a", mas é outra letra.
    ['аna', 'Use só letras sem acento, números, ponto e sublinhado.'],
    ['1ana', 'Comece com uma letra.'],
    ['.ana', 'Comece com uma letra.'],
    ['_ana', 'Comece com uma letra.'],
    ['ana.', 'Termine com uma letra ou um número.'],
    ['ana_', 'Termine com uma letra ou um número.'],
    ['ana..paula', 'Não use ponto e sublinhado juntos nem repetidos.'],
    ['ana__paula', 'Não use ponto e sublinhado juntos nem repetidos.'],
    ['ana._paula', 'Não use ponto e sublinhado juntos nem repetidos.'],
  ])('recusa "%s"', (nome, mensagem) => {
    expect(validar(nome)).toBe(mensagem);
  });

  it('o tamanho vale depois da normalização', () => {
    expect(validar(`  ${'a'.repeat(30)}  `)).toBeNull();
  });
});

describe('nomes proibidos', () => {
  it.each(['admin', 'Admin', 'ROOT', 'suporte', 'ajuda', 'minetworth', 'sistema', 'api', 'entrar', 'sair', 'criarconta', 'configuracoes', 'painel', 'seguranca', 'null', 'undefined'])(
    'reservado: %s',
    (nome) => expect(validar(nome)).toBe(NEUTRA),
  );

  it.each(['r00t', 'adm1n', 'nu11', 'sup0rt3', 'ajud4', 'm1n3tw0rth', 'l0g1n'])('com números no lugar de letras: %s', (nome) => {
    expect(validar(nome)).toBe(NEUTRA);
  });

  it.each(['a.d.m.i.n', 'cri.ar_conta', 'mi.networth', 'admin2024', 'root_1'])('com sinais ou números no fim: %s', (nome) => {
    expect(validar(nome)).toBe(NEUTRA);
  });

  it.each(['minetworth.oficial', 'suporte_mi', 'equipe.minetworth', 'moderador1', 'joao.administrador'])('imitação da marca ou da equipe: %s', (nome) => {
    expect(validar(nome)).toBe(NEUTRA);
  });

  it.each(['merda', 'fuck', 'fuckyou', 'caralho.voador', 'puta', 'p0rra'])('ofensivo: %s', (nome) => {
    expect(validar(nome)).toBe(NEUTRA);
  });

  it.each(['filho.da.puta', 'filhodaputa', 'puta.que.pariu', 'vai.se.foder', 'pau.no.cu', 'putinha', 'merdinha', 'viadinho', 'fdp', 'vsf', 'pqp'])(
    'ofensa composta, sigla ou diminutivo: %s',
    (nome) => expect(validar(nome)).toBe(NEUTRA),
  );

  it.each(['rninetworth', 'mlnetworth', 'minetvvorth', 'mnetworth', 'adrnin', 'admln', 'rnoderador', 'admins', 'rn1netw0rth'])(
    'letras que imitam outras à vista: %s',
    (nome) => expect(validar(nome)).toBe(NEUTRA),
  );

  it.each(['computador', 'badminton', 'scunthorpe', 'grape', 'peacock', 'marcos', 'ana.paula', 'administra', 'curitiba', 'bernardo', 'carla', 'aviador', 'turno'])(
    'não confunde palavra comum com palavra proibida: %s',
    (nome) => expect(validar(nome)).toBeNull(),
  );

  it('formato inválido tem prioridade sobre a lista', () => {
    expect(validar('admin.')).toBe('Termine com uma letra ou um número.');
  });

  it('erroDeFormato não olha as listas: a entrada e a recuperação aceitam qualquer nome bem formado', () => {
    expect(erroDeFormato('admin')).toBeNull();
  });
});
