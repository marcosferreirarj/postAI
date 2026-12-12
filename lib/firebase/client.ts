/**
 * Firebase no navegador — usado APENAS para o login com Google. O ID token sai
 * daqui direto para /api/sessao, que o troca pelo cookie HttpOnly. Nenhuma
 * leitura ou escrita de dado passa pelo cliente: firestore.rules nega tudo.
 */

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '',
};

export function appCliente(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(config);
}

export function authCliente(): Auth {
  return getAuth(appCliente());
}

/** Falha cedo e com mensagem legível se as variáveis públicas estiverem incompletas. */
export function configuracaoCompleta(): boolean {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}
