/** Cópia diária do Firestore em JSON → R2 `backup/<AAAA-MM-DD>.json` (a regra do bucket apaga em 14 dias). */
import { agoraIso, comDono, comMarca, db, dbGlobal } from '../firestore.ts';
import { enviarArquivo } from '../midia.ts';

const COLECOES = ['config', 'sistema', 'catalogoModelos', 'temas', 'agendas', 'itens', 'custos', 'custosMes', 'aprovacoes', 'insights', 'insightsConta', 'ideias', 'prints', 'logs', 'despachos', 'acoesAuto', 'comentarios', 'experimentos', 'lotes'];

/** Cadastro do SaaS, só na raiz. */
const COLECOES_SAAS = ['admins', 'clientes', 'usuarios', 'marcas', 'saas', 'links', 'perfisIg', 'auditoria'];
/** Cópia de cada marca: o mesmo da raiz, menos o que é do sistema. */
const COLECOES_MARCA = [...COLECOES.filter((c) => c !== 'catalogoModelos' && c !== 'lotes'), 'usoMes', 'cliquesLink', 'anuncios'];

export async function backup(): Promise<string> {
  const g = dbGlobal();
  const dados: Record<string, unknown[]> = {};
  const copiar = async (c: string) => void (dados[c] = (await g.collection(c).get()).docs.map((d) => ({ id: d.id, ...d.data() })));
  for (const c of [...COLECOES, ...COLECOES_SAAS]) await copiar(c);
  // Todas as marcas, também as bloqueadas: os dados ficam.
  const marcas = (dados.marcas as { id: string }[]).map((m) => m.id);
  for (const m of marcas) for (const c of COLECOES_MARCA) await copiar(`marcas/${m}/${c}`);
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const corpo = Buffer.from(JSON.stringify({ geradoEm: agoraIso(), colecoes: dados }));
  await enviarArquivo(`backup/${dia}.json`, corpo, 'application/json');
  let limpas = await comDono(() => limparAntigas());
  for (const id of marcas) limpas += await comMarca({ id, limites: null }, () => limparAntigas());
  return `backup/${dia}.json (${corpo.length} bytes; ${COLECOES.map((c) => `${c} ${dados[c]!.length}`).join(', ')}; ${marcas.length} marca(s) de clientes); ${limpas} notificação(ões)/e-mail(s) antigos apagados`;
}

/** Apaga notificações lidas e travas de e-mail com mais de 30 dias. */
export async function limparAntigas(agora = new Date()): Promise<number> {
  const limite = new Date(agora.getTime() - 30 * 86_400_000).toISOString();
  const [lidas, emails] = await Promise.all([db().collection('notificacoes').where('lida', '==', true).get(), db().collection('emails').where('em', '<', limite).get()]);
  const velhas = [...lidas.docs.filter((d) => String(d.get('criadaEm')) < limite), ...emails.docs].map((d) => d.ref);
  for (let i = 0; i < velhas.length; i += 400) {
    const lote = db().batch();
    for (const r of velhas.slice(i, i + 400)) lote.delete(r);
    await lote.commit();
  }
  return velhas.length;
}
