/**
 * Firestore (Admin SDK). Na VM: GOOGLE_APPLICATION_CREDENTIALS aponta para a chave da
 * conta kinamidia-processador. Local: FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY do .env.local.
 */
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { amb } from './ambiente.ts';

let banco: Firestore | null = null;

export function db(): Firestore {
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

/** Testes: troca o banco por um falso em memória (scripts/fakeFirestore.mjs). */
export function usarBanco(b: unknown): void {
  banco = b as Firestore;
}

export const agoraIso = () => new Date().toISOString();
