/**
 * Firebase Admin SDK — só no servidor. Ignora as firestore.rules: quem
 * autoriza é o código (toda Server Action começa pela guarda de lib/contexto.ts).
 * Mesmo desenho de lib/firebase/admin.ts do kina.
 */

import 'server-only';

import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

/** Falha de inicialização vira string, não exceção no import: a rota responde legível. */
export let initializationError: string | null = null;

let cache: App | null = null;

function limparChavePrivada(bruta: string): string {
  // A Vercel entrega o "\n" de duas letras do JSON da service account sem desescapar.
  return bruta.replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
}

export function appAdmin(): App {
  if (cache) return cache;
  const existente = getApps()[0];
  if (existente) return (cache = existente);

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const chaveBruta = process.env.FIREBASE_PRIVATE_KEY;
  if (!projectId || !clientEmail || !chaveBruta) {
    throw new Error(
      'Credenciais do Firebase Admin ausentes. Defina FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY.',
    );
  }
  const privateKey = limparChavePrivada(chaveBruta);
  if (!privateKey.includes('-----BEGIN PRIVATE KEY-----')) {
    throw new Error('FIREBASE_PRIVATE_KEY não parece uma chave PEM (copie o private_key inteiro).');
  }

  cache = initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || undefined,
  });
  return cache;
}

try {
  appAdmin();
} catch (e) {
  initializationError = e instanceof Error ? e.message : String(e);
}

export function authAdmin(): Auth {
  return getAuth(appAdmin());
}

export function dbAdmin(): Firestore {
  return getFirestore(appAdmin());
}

export function storageAdmin(): Storage {
  return getStorage(appAdmin());
}
