/*
 * Nome de usuário: o identificador público de cada conta, usado para entrar e para recuperar a
 * senha. Só ASCII minúsculo, para que nomes iguais à vista (letras de outros alfabetos, com e sem
 * acento, maiúsculas) não virem contas diferentes. Funções puras: a interface pode usá-las para
 * avisar antes do envio, e o servidor confere de novo.
 */

export const TAMANHO_MINIMO_DO_NOME = 3;
export const TAMANHO_MAXIMO_DO_NOME = 30;

/** NFKC junta formas largas e compatíveis ("ｍａｒｉａ" vira "maria"); depois, minúsculas sem espaço nas pontas. */
export function normalizarNomeDeUsuario(texto: string): string {
  return texto.normalize('NFKC').trim().toLowerCase();
}

/** Como a pessoa digitou, sem as diferenças invisíveis: vira o nome exibido no app. */
export function nomeDeExibicao(texto: string): string {
  return texto.normalize('NFKC').trim();
}

/** Problema de formato de um nome já normalizado, ou null. Não olha as listas de nomes proibidos. */
export function erroDeFormato(nome: string): string | null {
  if (!nome) return 'Escolha um nome de usuário.';
  if (nome.length < TAMANHO_MINIMO_DO_NOME) return `Use pelo menos ${TAMANHO_MINIMO_DO_NOME} caracteres.`;
  if (nome.length > TAMANHO_MAXIMO_DO_NOME) return `Use no máximo ${TAMANHO_MAXIMO_DO_NOME} caracteres.`;
  if (!/^[a-z0-9._]+$/.test(nome)) return 'Use só letras sem acento, números, ponto e sublinhado.';
  if (!/^[a-z]/.test(nome)) return 'Comece com uma letra.';
  if (/[._]$/.test(nome)) return 'Termine com uma letra ou um número.';
  if (/[._]{2}/.test(nome)) return 'Não use ponto e sublinhado juntos nem repetidos.';
  return null;
}

// Comparados com o nome sem ponto e sublinhado, sem números no fim e com os números lidos como letras.
const PROIBIDOS = new Set([
  // Funções do app, rotas e palavras que o código pode confundir com ausência de valor.
  'admin', 'admins', 'adm', 'root', 'sudo', 'superuser', 'sysadmin', 'sistema', 'system', 'api', 'app', 'www', 'web',
  'mail', 'email', 'noreply', 'naoresponda', 'postmaster', 'webmaster', 'hostmaster', 'abuse',
  'ajuda', 'help', 'contato', 'contact', 'info', 'equipe', 'team', 'staff', 'mod', 'dono', 'owner',
  'seguranca', 'security', 'privacidade', 'privacy', 'termos', 'terms', 'usuario', 'user', 'conta', 'contas',
  'entrar', 'sair', 'login', 'logout', 'signin', 'signup', 'cadastro', 'criarconta', 'registrar', 'register',
  'recuperar', 'recuperarconta', 'redefinir', 'senha', 'password', 'escolhernome', 'perfil', 'configuracoes',
  'config', 'settings', 'painel', 'dashboard', 'inicio', 'home', 'boasvindas', 'lancamentos', 'cartoes',
  'contasfixas', 'calendario', 'projecao', 'relatorios', 'planejamento',
  'null', 'undefined', 'nil', 'none', 'nan', 'true', 'false', 'anonimo', 'anonymous', 'desconhecido', 'unknown',
  'todos', 'everyone', 'ninguem', 'nobody',
  // Ofensas curtas, que dentro de outra palavra dariam falso positivo ("computador", "grape").
  'puta', 'puto', 'merda', 'bosta', 'foda', 'fodase', 'foder', 'cuzao', 'viado', 'corno', 'vadia', 'otario',
  'babaca', 'idiota', 'imbecil', 'retardado', 'cacete', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy',
  'bastard', 'slut', 'fag', 'rape', 'retard', 'nazi', 'pedo',
  // Siglas e diminutivos das mesmas ofensas.
  'fdp', 'vsf', 'pqp', 'tnc', 'putinha', 'putona', 'merdinha', 'viadinho', 'viadao',
]);

// Bloqueados em qualquer parte do nome: imitação da marca ou da equipe, e ofensas sem uso inocente.
const PROIBIDOS_EM_QUALQUER_PARTE = [
  'minetworth', 'mnetworth', 'administrador', 'administrator', 'suporte', 'support', 'oficial', 'official', 'moderador', 'moderator',
  'filhodaputa', 'putaquepariu', 'vaisefoder', 'vaitomarnocu', 'tomarnocu', 'tomanocu', 'paunocu',
  'porra', 'caralho', 'buceta', 'boceta', 'piroca', 'arrombad', 'vagabund', 'punheta', 'xoxota', 'xereca', 'estupr',
  'pedofil', 'nazista', 'hitler', 'fuck', 'nigger', 'nigga', 'faggot', 'asshole', 'whore', 'rapist',
];

const NUMERO_COMO_LETRA: Record<string, string> = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };

function formasDeComparacao(nome: string): string[] {
  const semSinais = nome.replace(/[._]/g, '');
  // O 1 tanto pode ser i quanto l ("4dm1n", "1ogin").
  const lido = (um: string) => semSinais.replace(/[0134578]/g, (d) => (d === '1' ? um : NUMERO_COMO_LETRA[d]!));
  // Letras que juntas imitam outra à vista: "rn" e "m", "vv" e "w", "l" e "i" ("rninetworth", "admln").
  const parecida = lido('i').replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/l/g, 'i');
  return [semSinais, semSinais.replace(/\d+$/, ''), lido('i'), lido('l'), parecida];
}

function proibido(nome: string): boolean {
  return formasDeComparacao(nome).some((forma) => PROIBIDOS.has(forma) || PROIBIDOS_EM_QUALQUER_PARTE.some((p) => forma.includes(p)));
}

/** Nome novo (cadastro ou escolha de conta antiga), já normalizado: a mensagem do problema ou null. */
export function validarNomeDeUsuario(nome: string): string | null {
  // Mensagem neutra: dizer qual lista barrou o nome ensinaria a contorná-la.
  return erroDeFormato(nome) ?? (proibido(nome) ? 'Esse nome não pode ser usado. Escolha outro.' : null);
}
