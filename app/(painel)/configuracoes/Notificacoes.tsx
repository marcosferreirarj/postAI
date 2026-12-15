'use client';

/** Abas E-mail (destinatário e teste) e Notificações (eventos, resumo e agrupamento) de `config/notificacoes`. */

import { useState, useTransition } from 'react';
import type { ConfigNotificacoes, EventoEmail } from '@/lib/notificacoes';
import { enviarEmailTeste, salvarNotificacoes } from '../acoesNotificacoes';
import { avisar } from '../Avisos';
import { usePlano } from '../Plano';
import { DN } from '../ui';

const EVENTOS: [EventoEmail, string, string][] = [
  ['resumo', 'Resumo semanal', 'Publicados, alcance, salvamentos, custo e custo por resultado da semana.'],
  ['orcamento', 'Alertas de gasto', 'Quando o gasto passa dos limites de alerta e quando a geração pausa.'],
  ['esperando', 'Itens esperando você', 'Agrupados: o primeiro abre uma janela e o e-mail sai no fim dela, com tudo o que entrou. Nada entre 22h e 7h.'],
  ['erro', 'Erros e falhas', 'Publicação que falhou, token perto de vencer, processador parado.'],
];

/** Para loja e agência: sem falar em custo da IA nem no processador. */
const EVENTOS_CLIENTE: typeof EVENTOS = [
  ['resumo', 'Resumo semanal', 'Publicados, alcance, salvamentos e seguidores da semana.'],
  ['orcamento', 'Limite de uso', 'Quando a criação de posts pausa porque o limite do mês foi atingido.'],
  EVENTOS[2]!,
  ['erro', 'Erros e falhas', 'Publicação que falhou ou Instagram que precisa ser conectado de novo.'],
];

export function ConfigEmail({ inicial, aba }: { inicial: ConfigNotificacoes; aba: 'email' | 'notificacoes' }) {
  const [c, setC] = useState(inicial);
  const [pendente, iniciar] = useTransition();
  const dono = usePlano().tem('custos');
  const salvar = () => iniciar(async () => void avisar(await salvarNotificacoes(c)));

  if (aba === 'email')
    return (
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 640 }}>
        <h2>E-mail</h2>
        <p className="small mu" style={{ margin: 0 }}>
          Para onde vão as notificações por e-mail. Todas continuam no sino do painel, com ou sem e-mail. {dono && 'O envio usa a Resend (plano grátis: 100 por dia); a chave fica no processador.'}
        </p>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Destinatário</span>
          <input type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} placeholder="voce@exemplo.com" autoComplete="email" />
        </label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn" disabled={pendente} onClick={salvar}>
            Salvar
          </button>
          <button type="button" className="btn2" disabled={pendente || !inicial.email} onClick={() => iniciar(async () => void avisar(await enviarEmailTeste()))}>
            Enviar e-mail de teste
          </button>
        </div>
        {!inicial.email && <span className="xs mu">Salve um destinatário para poder testar.</span>}
      </section>
    );

  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 720 }}>
      <h2>O que vai por e-mail</h2>
      {(dono ? EVENTOS : EVENTOS_CLIENTE).map(([k, nome, desc]) => (
        <label key={k} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={c.eventos[k]} onChange={(e) => setC({ ...c, eventos: { ...c.eventos, [k]: e.target.checked } })} style={{ marginTop: 3 }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <b style={{ fontWeight: 600 }}>{nome}</b>
            <span className="small mu">{desc}</span>
          </span>
        </label>
      ))}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Resumo: dia</span>
          <select value={c.resumo.dia} onChange={(e) => setC({ ...c, resumo: { ...c.resumo, dia: Number(e.target.value) } })}>
            {DN.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Hora</span>
          <input type="time" value={c.resumo.hora} onChange={(e) => setC({ ...c, resumo: { ...c.resumo, hora: e.target.value } })} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Janela de agrupamento (min)</span>
          <input type="number" min={15} max={720} step={15} value={c.agrupamento.janelaMin} onChange={(e) => setC({ ...c, agrupamento: { ...c.agrupamento, janelaMin: Number(e.target.value) } })} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>E-mails de &quot;esperando você&quot; por dia</span>
          <input type="number" min={1} max={24} value={c.agrupamento.maxPorDia} onChange={(e) => setC({ ...c, agrupamento: { ...c.agrupamento, maxPorDia: Number(e.target.value) } })} />
        </label>
      </div>
      <div>
        <button type="button" className="btn" disabled={pendente} onClick={salvar}>
          Salvar
        </button>
      </div>
    </section>
  );
}
