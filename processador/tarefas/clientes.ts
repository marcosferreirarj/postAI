/** De hora em hora: confere as assinaturas no Mercado Pago, bloqueia ou libera pelas datas e apaga os clientes com exclusão pedida. */
import { midiaDoItem } from '../../lib/aprovacao.ts';
import { chaveFixa } from '../../lib/bancoMarca.ts';
import { NOME_STATUS, PRINCIPAL, type Cliente } from '../../lib/clientes.ts';
import { avisoDeCobranca, hojeSp, situacaoDevida } from '../../lib/cobranca.ts';
import { lerConfigSaas } from '../../lib/gestaoClientes.ts';
import { conferirAssinatura } from '../../lib/mercadoPago.ts';
import { notificar } from '../../lib/notificacoes.ts';
import { LOGO_CHAVE } from '../../lib/perfil.ts';
import type { Item } from '../../lib/tipos.ts';
import { chaves } from '../chaves.ts';
import { agoraIso, comMarca, db, dbGlobal } from '../firestore.ts';
import { esquecerMarcas } from '../marcas.ts';
import { apagarArquivo } from '../midia.ts';

const marcasDo = async (id: string) => (await dbGlobal().collection('marcas').where('clienteId', '==', id).get()).docs.map((d) => d.id);

export async function clientes(agora = new Date()): Promise<string> {
  const hoje = hojeSp(agora);
  const feitos: string[] = [];
  for (const d of (await dbGlobal().collection('clientes').get()).docs) {
    let c = { ...(d.data() as Cliente), id: d.id };
    if (c.id === PRINCIPAL || !c.limites) continue;
    if (c.exclusao) {
      feitos.push(`${c.id}: ${await excluir(c.id)}`);
      continue;
    }
    if (c.assinatura && c.assinatura.status !== 'cancelled') {
      const mp = (await chaves()).mercadoPago;
      const r = mp ? await conferirAssinatura(dbGlobal(), c.id, mp.token, (await lerConfigSaas(dbGlobal())).planos, agora) : { ok: false as const, erro: 'sem a chave do Mercado Pago' };
      // Mercado Pago fora do ar não bloqueia na hora: valem as datas já gravadas, com a tolerância.
      if (!r.ok) feitos.push(`${c.id}: ${r.erro}`);
      else if (r.mudou) {
        c = r.cliente;
        esquecerMarcas();
        feitos.push(`${c.id}: assinatura ${c.assinatura?.status}, pago até ${c.pagoAte ?? '—'}`);
      }
    }
    const m = situacaoDevida(c, hoje);
    if (m) {
      await d.ref.update({ ...m });
      await d.ref.collection('historico').doc().set({ texto: `Situação: ${NOME_STATUS[c.status]} → ${NOME_STATUS[m.status]} (automático)`, por: 'sistema', em: agoraIso() });
      esquecerMarcas();
      feitos.push(`${c.id}: ${m.status}`);
    }
    const aviso = m ? null : avisoDeCobranca(c, hoje);
    // Um aviso só, na primeira marca: é ela que manda o e-mail do responsável.
    const [marca] = aviso ? await marcasDo(c.id) : [];
    if (aviso && marca) await comMarca({ id: marca, limites: c.limites }, () => notificar(db(), { tipo: 'erro', link: '/uso', ...aviso }));
  }
  return feitos.join('; ') || 'nada a mudar';
}

/**
 * Apaga arquivos, depois dados, e por último o cadastro: se algo falhar no meio, a próxima rodada recomeça.
 * shortcut: foto enviada pelo painel e nunca usada em um post fica no R2 (o Worker não lista arquivos); regra de
 * validade em `envios/` no bucket resolve quando houver volume.
 */
async function excluir(id: string): Promise<string> {
  const g = dbGlobal();
  const marcas = await marcasDo(id);
  let arquivos = 0;
  for (const m of marcas) {
    const itens = await g.collection(`marcas/${m}/itens`).get();
    const chaves = [chaveFixa(m, LOGO_CHAVE), ...itens.docs.flatMap((i) => midiaDoItem(i.id, i.get('arquivos') as Item['arquivos'] | undefined))];
    for (let i = 0; i < chaves.length; i += 10) await Promise.all(chaves.slice(i, i + 10).map(apagarArquivo));
    arquivos += chaves.length;
    for (const c of ['perfisIg', 'links']) for (const d of (await g.collection(c).where('marca', '==', m).get()).docs) await d.ref.delete();
    await g.recursiveDelete(g.doc(`marcas/${m}`));
  }
  for (const u of (await g.collection('usuarios').where('clienteId', '==', id).get()).docs) await u.ref.delete();
  await g.recursiveDelete(g.doc(`clientes/${id}`));
  esquecerMarcas();
  return `excluído (${marcas.length} marca(s), ${arquivos} arquivos)`;
}
