/**
 * Banco da marca: o mesmo Firestore, com `collection('itens')` apontando para `marcas/{id}/itens`. A marca `principal`
 * (canal dark do dono) continua nas coleções da raiz. Toda leitura e gravação do painel e do processador passa por aqui.
 */
// Só tipos: roda também no processador, onde lib/ não enxerga o firebase-admin.
import type { Firestore } from 'firebase-admin/firestore';
import { PRINCIPAL, type Limites } from './clientes.ts';

/** Coleções do sistema, iguais para todas as marcas. */
const COLECOES_GLOBAIS = new Set(['catalogoModelos', 'entradaWhatsapp']);
/** Documentos do sistema. O contador é único: `A 57` no WhatsApp e `imagens/57/…` no R2 nunca se repetem entre marcas. */
const DOCS_GLOBAIS = new Set(['config/chaves', 'sistema/contadores', 'sistema/processador']);

export interface InfoMarca {
  id: string;
  limites: Limites | null;
}
export type BancoMarca = Firestore & { marca?: InfoMarca };

export function bancoDaMarca(db: Firestore, marca: InfoMarca): BancoMarca {
  if (marca.id === PRINCIPAL) return db;
  if (!/^[a-z0-9-]{1,40}$/.test(marca.id)) throw new Error(`Marca inválida: ${marca.id}`);
  const raiz = `marcas/${marca.id}`;
  const banco = {
    marca,
    collection: (c: string) => db.collection(COLECOES_GLOBAIS.has(c) ? c : `${raiz}/${c}`),
    doc: (d: string) => db.doc(DOCS_GLOBAIS.has(d) || COLECOES_GLOBAIS.has(d.split('/')[0]!) ? d : `${raiz}/${d}`),
    collectionGroup: () => {
      throw new Error('Consulta em grupo lê todas as marcas: use o banco global.');
    },
    runTransaction: db.runTransaction.bind(db),
    batch: db.batch.bind(db),
    getAll: db.getAll.bind(db),
  };
  return banco as unknown as BancoMarca;
}

/** Limites do plano de quem é dono do banco; `null` = sem limite (canal dark). */
export const limitesDe = (db: Firestore): Limites | null => (db as BancoMarca).marca?.limites ?? null;
/** Cliente do SaaS: textos e avisos não podem mostrar o custo da IA. */
export const escondeValores = (db: Firestore): boolean => !!(db as BancoMarca).marca;

/** Marca dona de um documento achado numa consulta em grupo. */
export function marcaDoCaminho(caminho: string): string {
  const m = /^marcas\/([^/]+)\//.exec(caminho);
  return m ? m[1]! : PRINCIPAL;
}

/** Arquivo de nome fixo no R2 (logo): cada marca nova tem a sua pasta. */
export const chaveFixa = (marcaId: string, chave: string) => (marcaId === PRINCIPAL ? chave : `marcas/${marcaId}/${chave}`);

/**
 * Envios do navegador: `envios/<arquivo>` na principal e `envios/<marca>/<arquivo>` nas outras. A chave volta do navegador,
 * então `envioDaMarca` só devolve o nome interno quando o envio é da marca da sessão; senão `null`.
 */
export const envioParaMarca = (marcaId: string, chave: string) => (marcaId === PRINCIPAL ? chave : chave.replace(/^envios\//, `envios/${marcaId}/`));
export function envioDaMarca(marcaId: string, chave: string): string | null {
  if (marcaId === PRINCIPAL) return /^envios\/[^/]+$/.test(chave) ? chave : null;
  const prefixo = `envios/${marcaId}/`;
  return chave.startsWith(prefixo) && !chave.slice(prefixo.length).includes('/') ? `envios/${chave.slice(prefixo.length)}` : null;
}
