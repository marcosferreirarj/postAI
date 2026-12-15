/** Clientes do SaaS: tipos, o que cada tipo pode usar, limites do plano e situação. Puro, sem Firebase. */

export const TIPOS_CLIENTE = ['canal_dark', 'loja', 'agencia'] as const;
export type TipoCliente = (typeof TIPOS_CLIENTE)[number];
export const NOME_TIPO: Record<TipoCliente, string> = { canal_dark: 'Canal dark', loja: 'Loja', agencia: 'Agência' };

export const STATUS_CLIENTE = ['ativo', 'teste', 'bloqueado'] as const;
export type StatusCliente = (typeof STATUS_CLIENTE)[number];
export const NOME_STATUS: Record<StatusCliente, string> = { ativo: 'Ativo', teste: 'Em teste', bloqueado: 'Bloqueado' };

/** O que varia por tipo. O que não está aqui (criar, aprovar, agendar, comentários, resultados) todos têm. */
export type Recurso =
  | 'custos' // valores da IA em R$: revelam a margem
  | 'piloto'
  | 'experimentos'
  | 'omni' // Reel só com vídeo da IA, o mais caro
  | 'youtube'
  | 'tiktok'
  | 'chaves' // chaves e preços valem para o sistema todo
  | 'molde'
  | 'prints'
  | 'robo' // conectar ou desconectar o número do robô, que atende todos os clientes
  | 'uso'
  | 'marcas'
  | 'link_aprovacao'
  | 'link_whatsapp'
  | 'conversas'
  | 'anuncios';

const DA_LOJA: Recurso[] = ['uso', 'link_whatsapp', 'conversas', 'anuncios'];
const RECURSOS: Record<TipoCliente, readonly Recurso[]> = {
  canal_dark: ['custos', 'piloto', 'experimentos', 'omni', 'youtube', 'tiktok', 'chaves', 'molde', 'prints', 'robo'],
  loja: DA_LOJA,
  agencia: [...DA_LOJA, 'marcas', 'link_aprovacao'],
};

/** Limites do plano. Posts, Reels, refações e teto da IA valem por marca. */
export interface Limites {
  posts: number;
  reels: number;
  refacoes: number;
  marcas: number;
  /** Teto de IA por marca no mês, em R$. */
  tetoIa: number;
  anuncios: boolean;
}

export interface Cliente {
  id: string;
  nome: string;
  tipo: TipoCliente;
  status: StatusCliente;
  /** Quem bloqueou: pagamento em dia só desfaz o bloqueio por cobrança. */
  motivoBloqueio?: 'admin' | 'cobranca' | 'teste' | null;
  /** `null` = sem limite (canal dark). */
  limites: Limites | null;
  email: string;
  whatsapp: string;
  criadoEm: string;
  /** Aceite dos termos: versão, data e e-mail. */
  aceite?: { versao: string; em: string; email: string } | null;
  /** Último dia (AAAA-MM-DD) coberto pelo pagamento; `null` = sem cobrança. */
  pagoAte?: string | null;
  testeAte?: string | null;
  assinatura?: { id: string; status: string; valor: number; url?: string; email?: string } | null;
  /** Mensalidade combinada, em R$; vazio = a do plano. */
  preco?: number | null;
  /** Pedido de exclusão aceito: o acesso já caiu e o processador está apagando os dados. */
  exclusao?: { em: string; por: string } | null;
}

export interface Marca {
  id: string;
  clienteId: string;
  nome: string;
  criadaEm: string;
}

/** A marca do dono: mora nas coleções da raiz, onde sempre esteve. Só este id é a raiz. */
export const PRINCIPAL = 'principal';

/** Cliente canal dark fixo no código: o sistema do dono funciona mesmo sem os documentos do SaaS. */
export const CLIENTE_PRINCIPAL: Cliente = { id: PRINCIPAL, nome: 'Meu canal', tipo: 'canal_dark', status: 'ativo', limites: null, email: '', whatsapp: '', criadoEm: '2026-12-10T00:00:00.000Z' };
export const MARCA_PRINCIPAL: Marca = { id: PRINCIPAL, clienteId: PRINCIPAL, nome: 'Meu canal', criadaEm: CLIENTE_PRINCIPAL.criadoEm };

export const pode = (c: Pick<Cliente, 'tipo' | 'limites'>, r: Recurso): boolean => RECURSOS[c.tipo].includes(r) && (r !== 'anuncios' || !!c.limites?.anuncios);

export const recursosDe = (c: Pick<Cliente, 'tipo' | 'limites'>): Recurso[] => RECURSOS[c.tipo].filter((r) => pode(c, r));

/** Leituras por dia com tudo parado, medidas em scripts/marcas.test.mjs. A cota grátis do Firestore é de 50 mil. */
export const LEITURAS_DIA = { dono: 15_576, porMarca: 886, porRegraDm: 1_440, cota: 50_000 };

/** Planos de fábrica; o admin edita em /admin/planos (documento `saas/config`). */
export const PLANOS_PADRAO: Record<'loja' | 'agencia' | 'teste', Limites & { preco: number }> = {
  loja: { preco: 197, posts: 12, reels: 4, refacoes: 1, marcas: 1, tetoIa: 32.45, anuncios: false },
  agencia: { preco: 697, posts: 12, reels: 4, refacoes: 1, marcas: 5, tetoIa: 32.45, anuncios: false },
  teste: { preco: 0, posts: 3, reels: 0, refacoes: 1, marcas: 1, tetoIa: 6, anuncios: false },
};

export function validarLimites(l: Limites): string | null {
  const inteiro = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v <= max;
  if (!inteiro(l.posts, 500) || !inteiro(l.reels, 500)) return 'Posts e Reels por mês: números inteiros de 0 a 500.';
  if (!inteiro(l.refacoes, 10)) return 'Refações por post: de 0 a 10.';
  if (!inteiro(l.marcas, 100) || l.marcas < 1) return 'Marcas: de 1 a 100.';
  if (!Number.isFinite(l.tetoIa) || l.tetoIa < 1 || l.tetoIa > 6000) return 'Teto de IA por marca: de R$ 1 a R$ 6.000.';
  return null;
}

/** E-mail como o Firebase entrega (minúsculo): é o id de `usuarios` e de `admins`. `null` = inválido. */
export function emailId(e: string | null | undefined): string | null {
  const n = String(e ?? '').trim().toLowerCase();
  return n.length <= 200 && /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(n) ? n : null;
}

/** Id curto de cliente, marca e link: letras do nome + sorteio. */
export function novoId(nome: string): string {
  const base = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || 'cliente';
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${base}-${Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6)}`;
}

/** Tira as frases com valores em R$ de um texto que o cliente vai ler; sem nada sobrando, usa `padrao`. */
export function semValores(texto: string, padrao = 'O limite de uso da IA deste mês foi atingido. Volta na virada do mês.'): string {
  if (!/R\$/.test(texto)) return texto;
  const limpo = texto.split(/(?<=[.;!?])\s+/).filter((f) => !/R\$/.test(f)).join(' ').trim();
  return limpo || padrao;
}
