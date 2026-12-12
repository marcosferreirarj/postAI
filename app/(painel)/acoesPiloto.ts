'use server';

/** Server Actions do Piloto automático (`config/autonomia`) e do desfazer das ações automáticas. */

import { revalidatePath } from 'next/cache';
import { dbAdmin } from '@/lib/firebase/admin';
import { exigirSessao } from '@/lib/firebase/sessao';
import { aplicarPreset, normalizarAutonomia, presetDe, validarAutonomia, type Autonomia, type NomePreset } from '@/lib/autonomia';
import { aprovarSozinho, vetar } from '@/lib/autoaprovacao';
import { escolherVersao as escolherNoBanco } from '@/lib/gastos';
import { lerAutonomiaCache, lerOrcamento, lerPerfil } from '@/lib/dados';
import { apagarDoYoutubePainel } from '@/lib/youtubePainel';
import type { Item, Letra } from '@/lib/tipos';

type R = { ok: true; msg?: string } | { ok: false; erro: string };

/** Grava numa transação: valida, sobe a versão e marca o preset que a configuração reproduz (ou Personalizado). */
async function gravar(fn: (atual: Autonomia) => Autonomia, email: string): Promise<R> {
  const { teto } = await lerOrcamento();
  const db = dbAdmin();
  const ref = db.doc('config/autonomia');
  return db.runTransaction(async (t) => {
    const atual = normalizarAutonomia((await t.get(ref)).data() as Partial<Autonomia> | undefined);
    const nova = fn(atual);
    const erros = validarAutonomia(nova, teto);
    if (erros.length) return { ok: false as const, erro: erros.join(' ') };
    t.set(ref, { ...nova, preset: presetDe(nova), versao: atual.versao + 1, atualizadoEm: new Date().toISOString(), atualizadoPor: email });
    return { ok: true as const };
  });
}

export async function aplicarPresetAcao(nome: NomePreset): Promise<R> {
  const c = await exigirSessao();
  if (!['conferir', 'equilibrado', 'piloto'].includes(nome)) return { ok: false, erro: 'Preset inválido.' };
  const r = await gravar((atual) => aplicarPreset(nome, atual), c.email ?? '');
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true, msg: 'Nível de autonomia atualizado.' } : r;
}

export async function salvarAutonomia(cfg: Autonomia): Promise<R> {
  const c = await exigirSessao();
  // Só os blocos editáveis: versão, preset e autoria vêm da transação.
  const r = await gravar((atual) => normalizarAutonomia({ ...atual, duasVersoes: cfg.duasVersoes, aprovacaoAuto: cfg.aprovacaoAuto, respostas: cfg.respostas, lote: cfg.lote, remix: cfg.remix }), c.email ?? '');
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true, msg: 'Ajustes salvos. Valem na próxima decisão.' } : r;
}

/** Desfaz uma ação automática do histórico. Aprovação → volta para a fila; resposta → apaga no Instagram (tarefa do processador). */
export async function desfazerAcao(id: string): Promise<R> {
  const c = await exigirSessao();
  const db = dbAdmin();
  const a = await db.collection('acoesAuto').doc(id).get();
  if (!a.exists || !a.get('desfazivel') || a.get('desfeitaEm')) return { ok: false, erro: 'Essa ação não pode ser desfeita.' };
  const tipo = String(a.get('tipo'));
  const alvo = String(a.get('alvo'));
  if (tipo === 'aprovacao') {
    const r = await vetar(db, Number(alvo.split('/')[1]), c.email ?? 'painel');
    if (!r.ok) return r;
    revalidatePath('/', 'layout');
    return { ok: true, msg: `Aprovação desfeita: #${alvo.split('/')[1]} voltou para a fila.${await apagarDoYoutubePainel(r.ytVideoId)}` };
  }
  if (tipo === 'resposta' || tipo === 'ocultarComentario') {
    // O processador apaga a resposta ou mostra o comentário de novo na próxima rodada.
    await db.doc(alvo).update({ desfazer: tipo, desfazerPor: c.email ?? 'painel' });
    await db.doc('sistema/comentarios').set({ pedidos: true }, { merge: true });
    await a.ref.update({ desfeitaEm: new Date().toISOString(), desfeitaPor: c.email ?? 'painel' });
    revalidatePath('/', 'layout');
    return { ok: true, msg: tipo === 'resposta' ? 'A resposta será apagada no Instagram em até 2 minutos.' : 'O comentário volta a aparecer em até 2 minutos.' };
  }
  return { ok: false, erro: 'Essa ação não tem desfazer.' };
}

/** Escolha da versão no painel; se a regra deixar, aprova sozinho na mesma ação (a escolha era o que faltava). */
export async function escolherVersao(codigo: number, letra: Letra): Promise<R> {
  await exigirSessao();
  if (!Number.isSafeInteger(codigo) || !['A', 'B'].includes(letra)) return { ok: false, erro: 'Pedido inválido.' };
  const db = dbAdmin();
  const r = await escolherNoBanco(db, codigo, letra, 'usuario', (await lerOrcamento()).teto, (await lerAutonomiaCache()).respostas.sublimiteMes);
  if (!r.ok) return r;
  revalidatePath('/', 'layout');
  if (r.renarrar) return { ok: true, msg: `Versão ${letra} escolhida. O Reel está sendo narrado de novo (sem novo clipe); ele volta para aprovação em alguns minutos.` };
  const d = await db.collection('itens').doc(String(codigo)).get();
  const [cfg, perfil] = await Promise.all([db.doc('config/autonomia').get(), lerPerfil()]);
  const auto = await aprovarSozinho(db, { ...(d.data() as Item), id: d.id }, normalizarAutonomia(cfg.data() as Partial<Autonomia> | undefined), perfil.filasPausadas);
  revalidatePath('/', 'layout');
  return { ok: true, msg: auto.ok ? `Versão ${letra} escolhida e ${auto.texto.replace(/^#\d+ /, '')}` : `Versão ${letra} escolhida.` };
}
