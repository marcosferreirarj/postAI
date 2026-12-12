/** Lê `entradaWhatsapp` (gravada pelo Worker), aplica A/R do número permitido, responde e apaga. */
import { decidirItem } from '../../lib/aprovacao.ts';
import { vetar } from '../../lib/autoaprovacao.ts';
import { escolherVersao } from '../../lib/gastos.ts';
import { lerAutonomia } from '../autonomia.ts';
import { lerOrcamento } from '../custos.ts';
import { apagarDoYoutube } from './youtube.ts';
import type { Comando } from '../../lib/whatsappComando.ts';
import { interpretarEntrada } from '../aprovacaoWhatsapp.ts';
import { avisar } from '../alerta.ts';
import { db } from '../firestore.ts';
import { lerPerfil } from '../perfil.ts';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Resposta ao "A 12": aprovado vai para o próximo horário livre da agenda. */
export function confirmacao(codigo: number, status: string, agendadoPara: string | null): string {
  if (status === 'REFAZER') return `Item ${codigo} volta para refação.`;
  if (status === 'APROVADO') return `Item ${codigo} aprovado, publicando agora.`;
  return agendadoPara ? `Item ${codigo} aprovado para ${quando(agendadoPara)}.` : `Item ${codigo} aprovado. Não há horário livre na agenda: escolha a data no painel (Calendário).`;
}

async function executar(c: Comando, numero: string): Promise<{ resposta: string; aceito: boolean }> {
  if (c.acao === 'vetar') {
    const v = await vetar(db(), c.codigo, numero);
    if (!v.ok) return { resposta: v.erro, aceito: false };
    return { resposta: `Item ${c.codigo} vetado: voltou para a fila de aprovação.${await apagarDoYoutube(v.ytVideoId)}${v.tkEntregue ? ' O rascunho do TikTok já foi entregue; apague no app.' : ''}`, aceito: true };
  }
  if (c.acao === 'aprovar' && c.letra) {
    const esc = await escolherVersao(db(), c.codigo, c.letra, 'usuario', (await lerOrcamento()).teto, (await lerAutonomia()).respostas.sublimiteMes);
    if (!esc.ok) return { resposta: esc.erro, aceito: false };
    if (esc.renarrar) return { resposta: `Versão ${c.letra} escolhida. O Reel ${c.codigo} está sendo narrado de novo (sem novo clipe); aviso quando ficar pronto para aprovar.`, aceito: true };
  }
  const d = await decidirItem(db(), c.codigo, c.acao, c.motivo, numero, 'whatsapp');
  if (!d.aceita) return { resposta: d.erro ? `${d.erro} Responda A ${c.codigo} A ou A ${c.codigo} B.` : `Item ${c.codigo} não está pendente.`, aceito: false };
  return { resposta: confirmacao(c.codigo, d.status, d.agendadoPara), aceito: true };
}

export async function whatsapp(): Promise<string> {
  const docs = (await db().collection('entradaWhatsapp').orderBy('recebidoEm').limit(20).get()).docs;
  if (!docs.length) return 'sem mensagens';
  const { numeroWhatsapp } = await lerPerfil();
  const feitos: string[] = [];
  for (const d of docs) {
    const e = interpretarEntrada({ jid: String(d.get('jid') ?? ''), texto: String(d.get('texto') ?? '') }, numeroWhatsapp);
    if (e.tipo === 'invalido') await avisar('Não entendi. Use A 12 para aprovar (A 12 B para aprovar com a versão B), R 12 motivo para refazer ou V 12 para vetar.');
    if (e.tipo === 'comando') {
      const c = e.comando;
      const r = await executar(c, numeroWhatsapp);
      await avisar(r.resposta);
      feitos.push(`${c.acao} ${c.codigo}${r.aceito ? '' : ' (recusado)'}`);
    }
    await d.ref.delete();
  }
  return `${docs.length} mensagem(ns); ${feitos.join(', ') || 'nenhum comando'}`;
}
