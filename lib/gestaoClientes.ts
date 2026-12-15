/**
 * Cadastro do SaaS (`clientes`, `usuarios`, `marcas`): criar, editar, bloquear, trocar o e-mail e pedir a exclusão.
 * Recebe o banco global e quem fez; cada mudança fica em `clientes/{id}/historico`. Conta de login é em lib/firebase/senha.ts.
 */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { NOME_STATUS, PLANOS_PADRAO, PRINCIPAL, STATUS_CLIENTE, emailId, novoId, validarLimites, type Cliente, type Limites, type Marca, type StatusCliente, type TipoCliente } from './clientes.ts';
import { hojeSp, somarDias } from './cobranca.ts';
import { NOTIFICACOES_PADRAO } from './notificacoes.ts';
import { ALERTAS_PERCENTUAIS } from './orcamento.ts';

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro: string };

/** Planos de referência, dias de teste e cadastro aberto (`saas/config`), editados em /admin/planos. */
export interface ConfigSaas {
  planos: typeof PLANOS_PADRAO;
  testeDias: number;
  cadastroAberto: boolean;
}
export async function lerConfigSaas(db: Firestore): Promise<ConfigSaas> {
  const d = (await db.doc('saas/config').get()).data() as Partial<ConfigSaas> | undefined;
  const p = d?.planos;
  return {
    planos: { loja: { ...PLANOS_PADRAO.loja, ...p?.loja }, agencia: { ...PLANOS_PADRAO.agencia, ...p?.agencia }, teste: { ...PLANOS_PADRAO.teste, ...p?.teste } },
    testeDias: d?.testeDias ?? 7,
    cadastroAberto: d?.cadastroAberto === true,
  };
}

export interface DadosCliente {
  nome: string;
  tipo: Exclude<TipoCliente, 'canal_dark'>;
  email: string;
  whatsapp: string;
  status: StatusCliente;
  limites: Limites;
  testeAte: string | null;
  pagoAte: string | null;
  /** Mensalidade combinada; `null` = a do plano. */
  preco?: number | null;
}

const dia = (v: string | null) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Confere e normaliza o que vem do formulário. */
export function validarCliente(d: DadosCliente): Resultado<{ dados: DadosCliente }> {
  const nome = d.nome.trim();
  if (nome.length < 2 || nome.length > 80) return { ok: false, erro: 'Nome do cliente: de 2 a 80 letras.' };
  if (d.tipo !== 'loja' && d.tipo !== 'agencia') return { ok: false, erro: 'Escolha loja ou agência.' };
  if (!STATUS_CLIENTE.includes(d.status)) return { ok: false, erro: 'Situação inválida.' };
  const email = emailId(d.email);
  if (!email) return { ok: false, erro: 'Informe um e-mail válido.' };
  const whatsapp = d.whatsapp.replace(/\D/g, '');
  if (whatsapp && (whatsapp.length < 12 || whatsapp.length > 13)) return { ok: false, erro: 'WhatsApp com DDI e DDD: 12 ou 13 dígitos (ex.: 5521999998888).' };
  if (!dia(d.testeAte) || !dia(d.pagoAte)) return { ok: false, erro: 'Data inválida.' };
  if (d.preco != null && !(d.preco >= 1 && d.preco <= 100_000)) return { ok: false, erro: 'Mensalidade: de R$ 1 a R$ 100.000, ou vazia para usar a do plano.' };
  const limites = { ...d.limites, marcas: d.tipo === 'loja' ? 1 : d.limites.marcas };
  const erro = validarLimites(limites);
  return erro ? { ok: false, erro } : { ok: true, dados: { ...d, preco: d.preco ?? null, nome, email, whatsapp, limites } };
}

const anotar = (db: Firestore, t: Transaction, id: string, por: string, texto: string) => void t.set(db.collection(`clientes/${id}/historico`).doc(), { texto, por, em: new Date().toISOString() });

/** Configuração inicial da marca: teto da IA, para onde vão os e-mails e quem aprova pelo WhatsApp. */
function semearMarca(db: Firestore, t: Transaction, m: Marca, c: Pick<Cliente, 'email' | 'whatsapp' | 'limites'>) {
  const raiz = `marcas/${m.id}`;
  t.set(db.doc(raiz), { clienteId: m.clienteId, nome: m.nome, criadaEm: m.criadaEm });
  t.set(db.doc(`${raiz}/config/orcamento`), { teto: c.limites!.tetoIa, alertas: [...ALERTAS_PERCENTUAIS] });
  t.set(db.doc(`${raiz}/config/notificacoes`), { ...NOTIFICACOES_PADRAO, email: c.email });
  t.set(db.doc(`${raiz}/config/perfil`), { numeroWhatsapp: c.whatsapp });
}

/** Cliente, primeira marca e acesso, tudo ou nada. Um e-mail entra em um cliente só. */
export async function criarCliente(db: Firestore, entrada: DadosCliente, por: string, donos: readonly string[] = []): Promise<Resultado<{ id: string; email: string }>> {
  const v = validarCliente(entrada);
  if (!v.ok) return v;
  const d = v.dados;
  if (donos.includes(d.email)) return { ok: false, erro: 'Este e-mail já é do canal dark.' };
  const id = novoId(d.nome);
  const em = new Date().toISOString();
  return db.runTransaction(async (t) => {
    const usuario = db.collection('usuarios').doc(d.email);
    if ((await t.get(usuario)).exists) return { ok: false as const, erro: 'Este e-mail já entra em outro cliente.' };
    const cliente: Omit<Cliente, 'id'> = { ...d, motivoBloqueio: d.status === 'bloqueado' ? 'admin' : null, criadoEm: em, aceite: null, assinatura: null };
    t.set(db.collection('clientes').doc(id), cliente);
    t.set(usuario, { clienteId: id, papel: 'dono', criadoEm: em });
    semearMarca(db, t, { id, clienteId: id, nome: d.nome, criadaEm: em }, d);
    anotar(db, t, id, por, 'Cliente criado');
    return { ok: true as const, id, email: d.email };
  });
}

/** Contas de teste abertas por dia, no máximo: cada uma pode gastar o teto de IA do teste. */
export const CADASTROS_DIA = 20;

/** Cadastro aberto. `novo: false` = o e-mail já tinha conta: quem chama responde igual, para não contar quem é cliente. */
export async function abrirTeste(db: Firestore, d: { nome: string; email: string; whatsapp: string }, donos: readonly string[], agora = new Date()): Promise<Resultado<{ email: string; novo: boolean }>> {
  const cfg = await lerConfigSaas(db);
  if (!cfg.cadastroAberto) return { ok: false, erro: 'As contas novas são por convite.' };
  const numero = d.whatsapp.replace(/\D/g, '');
  const { preco: _, ...limites } = cfg.planos.teste;
  const hoje = hojeSp(agora);
  const v = validarCliente({ nome: d.nome, tipo: 'loja', email: d.email, whatsapp: numero.length === 10 || numero.length === 11 ? `55${numero}` : numero, status: 'teste', limites, testeAte: somarDias(hoje, cfg.testeDias), pagoAte: null });
  if (!v.ok) return v;
  const { email, whatsapp } = v.dados;
  if (!whatsapp) return { ok: false, erro: 'Informe o WhatsApp com DDD.' };
  if (donos.includes(email) || (await db.collection('usuarios').doc(email).get()).exists) return { ok: true, email, novo: false };
  if (!(await db.collection('clientes').where('whatsapp', '==', whatsapp).limit(1).get()).empty) return { ok: false, erro: 'Este WhatsApp já tem uma conta. Se for sua, entre com o e-mail dela ou fale com o suporte.' };
  const conta = db.doc('saas/cadastros');
  const cabe = await db.runTransaction(async (t) => {
    const s = (await t.get(conta)).data() as { dia?: string; n?: number } | undefined;
    const n = s?.dia === hoje ? Number(s.n) : 0;
    if (n >= CADASTROS_DIA) return false;
    t.set(conta, { dia: hoje, n: n + 1 });
    return true;
  });
  if (!cabe) return { ok: false, erro: 'As contas de teste de hoje acabaram. Tente amanhã.' };
  const r = await criarCliente(db, v.dados, 'cadastro pelo site', donos);
  return r.ok ? { ok: true, email, novo: true } : r;
}

const BRL = (n: number) => n.toFixed(2).replace('.', ',');
/** O que mudou, em português, para o histórico. */
function mudancas(a: Cliente, d: DadosCliente): string {
  const r: string[] = [];
  const eq = (nome: string, x: unknown, y: unknown) => (x ?? '') !== (y ?? '') && r.push(`${nome}: ${x || '—'} → ${y || '—'}`);
  eq('Nome', a.nome, d.nome);
  eq('Tipo', a.tipo, d.tipo);
  eq('Situação', NOME_STATUS[a.status], NOME_STATUS[d.status]);
  eq('E-mail', a.email, d.email);
  eq('WhatsApp', a.whatsapp, d.whatsapp);
  eq('Posts', String(a.limites?.posts), String(d.limites.posts));
  eq('Reels', String(a.limites?.reels), String(d.limites.reels));
  eq('Refações', String(a.limites?.refacoes), String(d.limites.refacoes));
  eq('Marcas', String(a.limites?.marcas), String(d.limites.marcas));
  eq('Teto de IA', BRL(a.limites?.tetoIa ?? 0), BRL(d.limites.tetoIa));
  eq('Anúncios', a.limites?.anuncios ? 'sim' : 'não', d.limites.anuncios ? 'sim' : 'não');
  eq('Teste até', a.testeAte, d.testeAte);
  eq('Pago até', a.pagoAte, d.pagoAte);
  eq('Mensalidade', a.preco ? BRL(a.preco) : '', d.preco ? BRL(d.preco) : '');
  return r.join('; ');
}

/** Grava a edição. O teto de IA novo vale em todas as marcas. `emailAntigo` = trocou o e-mail: a conta antiga sai. */
export async function editarCliente(db: Firestore, id: string, entrada: DadosCliente, por: string, donos: readonly string[] = []): Promise<Resultado<{ emailAntigo: string | null; mudou: boolean }>> {
  const v = validarCliente(entrada);
  if (!v.ok) return v;
  const d = v.dados;
  if (id === PRINCIPAL) return { ok: false, erro: 'O canal dark não é editado por aqui.' };
  if (donos.includes(d.email)) return { ok: false, erro: 'Este e-mail já é do canal dark.' };
  return db.runTransaction(async (t) => {
    const ref = db.collection('clientes').doc(id);
    const [doc, marcas, novo] = await Promise.all([t.get(ref), t.get(db.collection('marcas').where('clienteId', '==', id)), t.get(db.collection('usuarios').doc(d.email))]);
    if (!doc.exists) return { ok: false as const, erro: 'Cliente não encontrado.' };
    const antes = { ...(doc.data() as Cliente), id };
    if (antes.exclusao) return { ok: false as const, erro: 'Este cliente está sendo excluído.' };
    const trocou = antes.email !== d.email;
    if (trocou && novo.exists) return { ok: false as const, erro: 'Este e-mail já entra em outro cliente.' };
    if (marcas.docs.length > d.limites.marcas) return { ok: false as const, erro: `O cliente já tem ${marcas.docs.length} marcas: o limite não pode ser menor.` };
    const texto = mudancas(antes, d);
    if (!texto) return { ok: true as const, emailAntigo: null, mudou: false };
    const motivoBloqueio = d.status !== 'bloqueado' ? null : antes.status === 'bloqueado' ? (antes.motivoBloqueio ?? 'admin') : 'admin';
    t.update(ref, { ...d, motivoBloqueio });
    if (antes.limites?.tetoIa !== d.limites.tetoIa) for (const m of marcas.docs) t.set(db.doc(`marcas/${m.id}/config/orcamento`), { teto: d.limites.tetoIa }, { merge: true });
    if (trocou) {
      t.delete(db.collection('usuarios').doc(antes.email));
      t.set(db.collection('usuarios').doc(d.email), { clienteId: id, papel: 'dono', criadoEm: new Date().toISOString() });
    }
    anotar(db, t, id, por, texto);
    return { ok: true as const, emailAntigo: trocou ? antes.email : null, mudou: true };
  });
}

/** Marca nova do cliente, até o limite do plano. */
export async function criarMarca(db: Firestore, clienteId: string, nomeBruto: string, por: string): Promise<Resultado<{ id: string }>> {
  const nome = nomeBruto.trim();
  if (nome.length < 2 || nome.length > 80) return { ok: false, erro: 'Nome da marca: de 2 a 80 letras.' };
  const id = novoId(nome);
  return db.runTransaction(async (t) => {
    const [doc, marcas] = await Promise.all([t.get(db.collection('clientes').doc(clienteId)), t.get(db.collection('marcas').where('clienteId', '==', clienteId))]);
    const c = doc.data() as Cliente | undefined;
    if (!c?.limites || c.exclusao) return { ok: false as const, erro: 'Cliente não encontrado.' };
    if (marcas.docs.length >= c.limites.marcas) return { ok: false as const, erro: `O plano tem ${c.limites.marcas} ${c.limites.marcas === 1 ? 'marca' : 'marcas'}. Para ter mais, fale com o suporte.` };
    semearMarca(db, t, { id, clienteId, nome, criadaEm: new Date().toISOString() }, c);
    // Toca o cliente: duas criações ao mesmo tempo não passam do limite.
    t.update(doc.ref, { marcasEm: new Date().toISOString() });
    anotar(db, t, clienteId, por, `Marca criada: ${nome}`);
    return { ok: true as const, id };
  });
}

/** Só bloqueado e com o nome digitado. Corta o acesso agora; quem apaga os dados e os arquivos é o processador. */
export async function pedirExclusao(db: Firestore, id: string, nome: string, por: string): Promise<Resultado<{ emails: string[] }>> {
  if (id === PRINCIPAL) return { ok: false, erro: 'O canal dark não pode ser excluído.' };
  return db.runTransaction(async (t) => {
    const ref = db.collection('clientes').doc(id);
    const [doc, usuarios] = await Promise.all([t.get(ref), t.get(db.collection('usuarios').where('clienteId', '==', id))]);
    const c = doc.data() as Cliente | undefined;
    if (!c) return { ok: false as const, erro: 'Cliente não encontrado.' };
    if (c.status !== 'bloqueado') return { ok: false as const, erro: 'Bloqueie o cliente antes de excluir.' };
    if (c.assinatura && c.assinatura.status !== 'cancelled') return { ok: false as const, erro: 'O cliente tem assinatura no Mercado Pago. Cancele a assinatura antes.' };
    if (nome.trim() !== c.nome) return { ok: false as const, erro: 'O nome digitado não confere.' };
    const em = new Date().toISOString();
    t.update(ref, { exclusao: { em, por } });
    for (const u of usuarios.docs) t.delete(u.ref);
    t.set(db.collection('auditoria').doc(), { acao: 'excluir cliente', alvo: id, por, em });
    return { ok: true as const, emails: usuarios.docs.map((u) => u.id) };
  });
}
