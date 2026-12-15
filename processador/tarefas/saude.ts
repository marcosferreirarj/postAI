/** Sinal de vida em `sistema/processador` (o /api/health do painel mostra). */
import { execFileSync } from 'node:child_process';
import { agoraIso, db } from '../firestore.ts';
import { versaoWhisper } from '../whisper.ts';

let ffmpeg = '';
let whisper = '';
const inicio = agoraIso();

export async function saude(): Promise<string> {
  if (!ffmpeg) {
    try {
      ffmpeg = execFileSync('ffmpeg', ['-version']).toString().split('\n')[0] ?? '';
    } catch {
      ffmpeg = 'ffmpeg ausente';
    }
  }
  whisper ||= await versaoWhisper();
  await db().doc('sistema/processador').set({ vistoEm: agoraIso(), inicio, ffmpeg, whisper, emailLigado: !!process.env.RESEND_API_KEY }, { merge: true });
  return `${ffmpeg.slice(0, 30)}; ${whisper}`;
}
