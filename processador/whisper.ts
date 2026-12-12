/** Tempo de cada palavra da narração (o TTS não devolve), com whisper.cpp na VM. */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { Palavra } from '../lib/legendas.ts';

const MODELO = process.env.WHISPER_MODELO ?? '/modelos/ggml-base.bin';

/** JSON do `whisper-cli -oj` com `-ml 1 -sow`: um segmento por palavra, offsets em ms. */
export function lerWhisper(json: unknown): Palavra[] {
  const segs = (json as { transcription?: { offsets?: { from?: number; to?: number }; text?: string }[] })?.transcription ?? [];
  return segs
    .map((s) => ({ texto: String(s.text ?? '').trim(), inicio: (s.offsets?.from ?? 0) / 1000, fim: (s.offsets?.to ?? 0) / 1000 }))
    .filter((p) => p.texto);
}

/** `wav16k`: WAV 16 kHz mono (o whisper-cli só aceita esse formato). */
export async function alinhar(wav16k: string): Promise<Palavra[]> {
  const saida = wav16k.replace(/\.wav$/, '');
  await promisify(execFile)('whisper-cli', ['-m', MODELO, '-f', wav16k, '-l', 'pt', '-ml', '1', '-sow', '-oj', '-of', saida, '-t', '4', '-np'], { timeout: 300_000 });
  return lerWhisper(JSON.parse(await readFile(`${saida}.json`, 'utf8')));
}

export async function versaoWhisper(): Promise<string> {
  try {
    const { stderr, stdout } = await promisify(execFile)('whisper-cli', ['--help'], { timeout: 10_000 });
    return (stdout + stderr).includes('usage') ? 'whisper-cli ok' : 'whisper-cli ?';
  } catch (e) {
    return (e as { code?: string }).code === 'ENOENT' ? 'whisper-cli ausente' : 'whisper-cli ok';
  }
}
