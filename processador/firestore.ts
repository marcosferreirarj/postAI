/**
 * Firestore (Admin SDK). Na VM: GOOGLE_APPLICATION_CREDENTIALS aponta para a chave da
 * conta kinamidia-processador. Local: FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY do .env.local.
 *
 * Cada tarefa roda dentro de `comMarca`: `db()` devolve o banco da marca corrente e, sem marca definida, lança
 * (nunca cai na marca do dono por engano). `dbGlobal()` é só para achar o que fazer e para o que é do sistema.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { bancoDaMarca, type BancoMarca, type InfoMarca } from '../lib/bancoMarca.ts';
import { PRINCIPAL } from '../lib/clientes.ts';
import { amb } from './ambiente.ts';

let banco: Firestore | null = null;
let deTeste = false;
const contexto = new AsyncLocalStorage<BancoMarca>();

export function dbGlobal(): Firestore {
  if (banco) return banco;
  if (!getApps().length) {
    const email = process.env.FIREBASE_CLIENT_EMAIL;
    const chave = process.env.FIREBASE_PRIVATE_KEY;
    const projectId = amb('FIREBASE_PROJECT_ID');
    initializeApp({
      projectId,
      credential: email && chave ? cert({ projectId, clientEmail: email, privateKey: chave.replace(/\\n/g, '\n') }) : applicationDefault(),
    });
  }
  banco = getFirestore();
  banco.settings({ ignoreUndefinedProperties: true });
  return banco;
}

export const MARCA_DONO: InfoMarca = { id: PRINCIPAL, limites: null };

export const comMarca = <T>(marca: InfoMarca, fn: () => Promise<T>): Promise<T> => contexto.run(bancoDaMarca(dbGlobal(), marca), fn);
/** No banco do dono: alertas do sistema, YouTube, TikTok e lote. */
export const comDono = <T>(fn: () => Promise<T>): Promise<T> => comMarca(MARCA_DONO, fn);

/** Banco da marca corrente. */
export function db(): BancoMarca {
  const b = contexto.getStore();
  if (b) return b;
  if (deTeste) return banco!;
  throw new Error('Acesso ao banco sem marca definida: rode dentro de comMarca().');
}

/** Id da marca corrente (chave dos caches em memória). */
export const marcaAtual = (): string => db().marca?.id ?? PRINCIPAL;

/** Testes: troca o banco por um falso em memória (scripts/fakeFirestore.mjs); sem `comMarca`, vale a marca do dono. */
export function usarBanco(b: unknown): void {
  banco = b as Firestore;
  deTeste = true;
}

export const agoraIso = () => new Date().toISOString();
