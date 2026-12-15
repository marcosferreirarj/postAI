'use client';

/** Agendador de posts prontos: converte as fotos para JPEG no navegador, manda direto ao Worker e cria o item AGENDADO. */

import { useState, useTransition } from 'react';
import { MAX_LEGENDA, PROPORCAO_MAX, PROPORCAO_MIN, type FormatoAgendador } from '@/lib/agendador';
import { MAX_TEXTO_CAPA } from '@/lib/capa';
import { ESTIMATIVA_CAPA } from '@/lib/orcamento';
import type { Destino } from '@/lib/tipos';
import { MAX_TIKTOK_S } from '@/lib/tiktok';
import { MAX_SHORT_S, MAX_TITULO } from '@/lib/youtube';
import { agendarPost, melhorarLegenda, prepararEnvio } from '../acoes';
import { avisar } from '../Avisos';
import { SoCusto, usePlano } from '../Plano';
import { Icone, PublicarEm, deCampoData, dinheiro } from '../ui';

const NOMES: Record<FormatoAgendador, string> = { imagem: '1 foto', carrossel: 'Carrossel', reel_hibrido: 'Reel' };

type Arquivo = { blob: Blob; mime: string; previa: string; nome: string; duracao?: number; vertical?: boolean };

/** Foto → JPEG até 1440 px de largura (a Meta só aceita JPEG); confere a proporção do feed. */
async function paraJpeg(f: File): Promise<Arquivo> {
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) throw new Error(`${f.name}: o navegador não conseguiu abrir a imagem (use JPEG, PNG ou WebP).`);
  const proporcao = bmp.width / bmp.height;
  if (proporcao < PROPORCAO_MIN - 0.01 || proporcao > PROPORCAO_MAX + 0.01) {
    throw new Error(`${f.name}: proporção ${bmp.width}×${bmp.height} fora do aceito pelo Instagram (de 4:5 em pé a 1,91:1 deitada).`);
  }
  const escala = Math.min(1, 1440 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // PNG transparente não vira fundo preto
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) throw new Error(`${f.name}: falha ao converter para JPEG.`);
  return { blob, mime: 'image/jpeg', previa: URL.createObjectURL(blob), nome: f.name };
}

/** Reel: a Meta aceita de 3 s a 15 min. */
async function conferirVideo(f: File): Promise<Arquivo> {
  const previa = URL.createObjectURL(f);
  const { duracao, vertical } = await new Promise<{ duracao: number; vertical: boolean }>((r) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => r({ duracao: v.duration, vertical: v.videoHeight >= v.videoWidth });
    v.onerror = () => r({ duracao: NaN, vertical: false });
    v.src = previa;
  });
  if (!(duracao >= 3 && duracao <= 900)) throw new Error(`${f.name}: o Reel precisa ter de 3 s a 15 min (este tem ${Number.isFinite(duracao) ? Math.round(duracao) + ' s' : 'duração ilegível'}).`);
  return { blob: f, mime: f.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4', previa, nome: f.name, duracao, vertical };
}

export function AgendarPost() {
  const [formato, setFormato] = useState<FormatoAgendador>('imagem');
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [legenda, setLegenda] = useState('');
  const [anterior, setAnterior] = useState<string | null>(null);
  const [quando, setQuando] = useState('');
  const [feitoComIa, setFeitoComIa] = useState(true);
  const [destinos, setDestinos] = useState<Destino[]>(['instagram']);
  const [tituloYoutube, setTituloYoutube] = useState('');
  const [capaIa, setCapaIa] = useState(false);
  const [tituloCapa, setTituloCapa] = useState('');
  const [aviso, setAviso] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null);
  const { tem } = usePlano();
  const [etapa, setEtapa] = useState('');
  const [pendente, iniciar] = useTransition();
  const video = formato === 'reel_hibrido';
  // Foto só vai ao Instagram; YouTube Shorts e TikTok são só vídeo.
  const alvos: Destino[] = video ? destinos : ['instagram'];
  const noYoutube = alvos.includes('youtube');
  const v = arquivos[0];
  const foraDoDestino = noYoutube && v && video && (!(v.duracao! <= MAX_SHORT_S) || !v.vertical)
    ? `Para o YouTube Shorts o vídeo precisa ser vertical e ter até ${MAX_SHORT_S / 60} min.`
    : alvos.includes('tiktok') && v && video && !(v.duracao! <= MAX_TIKTOK_S)
      ? `Para o TikTok o vídeo precisa ter até ${MAX_TIKTOK_S / 60} min.`
      : null;

  function trocarFormato(f: FormatoAgendador) {
    setFormato(f);
    setArquivos([]);
  }

  async function escolher(lista: FileList | null) {
    setAviso(null);
    if (!lista?.length) return setArquivos([]);
    try {
      setEtapa('Preparando arquivos…');
      setArquivos(await Promise.all([...lista].map((f) => (video ? conferirVideo(f) : paraJpeg(f)))));
    } catch (e) {
      setArquivos([]);
      setAviso({ tipo: 'erro', texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setEtapa('');
    }
  }

  function melhorar() {
    setAviso(null);
    iniciar(async () => {
      setEtapa('A IA está reescrevendo a legenda…');
      const r = await melhorarLegenda(legenda, formato);
      setEtapa('');
      if (!r.ok) return setAviso({ tipo: 'erro', texto: r.erro });
      setAnterior(legenda);
      setLegenda(r.legenda);
    });
  }

  function agendar() {
    setAviso(null);
    iniciar(async () => {
      try {
        const p = await prepararEnvio(formato, arquivos.map((a) => ({ mime: a.mime, tamanho: a.blob.size })));
        if (!p.ok) return setAviso({ tipo: 'erro', texto: p.erro });
        for (const [i, e] of p.envios.entries()) {
          setEtapa(`Enviando ${i + 1} de ${p.envios.length}…`);
          const r = await fetch(e.url, { method: 'PUT', headers: { 'content-type': arquivos[i]!.mime }, body: arquivos[i]!.blob });
          if (r.status !== 201) throw new Error(`Envio de ${arquivos[i]!.nome} falhou (HTTP ${r.status}).`);
        }
        setEtapa('Agendando…');
        const r = await agendarPost({ formato, chaves: p.envios.map((e) => e.chave), legenda, agendadoPara: quando ? (deCampoData(quando) ?? '') : '', feitoComIa, destinos: alvos, tituloYoutube, capaIa: video && capaIa, tituloCapa });
        if (!r.ok) return setAviso({ tipo: 'erro', texto: r.erro });
        setAviso(null);
        avisar({ ok: true, msg: `#${r.codigo} agendado${quando ? ` para ${quando.slice(8, 10)}/${quando.slice(5, 7)} ${quando.slice(11)}` : '; sai em até 1 minuto'}.` });
        setArquivos([]);
        setLegenda('');
        setTituloYoutube('');
        setCapaIa(false);
        setTituloCapa('');
        setAnterior(null);
        setQuando('');
      } catch (e) {
        setAviso({ tipo: 'erro', texto: e instanceof Error ? e.message : String(e) });
      } finally {
        setEtapa('');
      }
    });
  }

  return (
    <form
      id="enviar"
      className="card pad"
      style={{ flex: '1 1 320px', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!arquivos.length) return setAviso({ tipo: 'erro', texto: video ? 'Escolha o vídeo antes de agendar.' : 'Escolha a foto antes de agendar.' });
        if (!legenda.trim()) return setAviso({ tipo: 'erro', texto: 'Escreva a legenda.' });
        agendar();
      }}
    >
      <h2>Enviar post pronto</h2>
      <p className="small mu" style={{ margin: 0 }}>
        Suas fotos ou vídeo, sua legenda e a hora. Não passa pela geração nem pela aprovação.
      </p>
      <div className="seg" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
        {(Object.keys(NOMES) as FormatoAgendador[]).map((f) => (
          <button key={f} type="button" className={formato === f ? 'on' : ''} aria-pressed={formato === f} onClick={() => trocarFormato(f)}>
            {NOMES[f]}
          </button>
        ))}
      </div>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          escolher(e.dataTransfer.files);
        }}
        style={{ minHeight: 120, borderRadius: 12, border: '1.5px dashed var(--ln)', background: 'var(--sf2)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10, fontSize: 13, color: 'var(--mu)', cursor: 'pointer', textAlign: 'center' }}
      >
        {arquivos.length ? (
          <>
            {arquivos.map((a, i) =>
              video ? (
                <video key={a.previa} src={a.previa} muted playsInline style={{ width: 64, height: 80, objectFit: 'cover', borderRadius: 6 }} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- blob local, não passa pelo otimizador
                <img key={a.previa} src={a.previa} alt={`Foto ${i + 1}: ${a.nome}`} style={{ width: 64, height: 80, objectFit: 'cover', borderRadius: 6 }} />
              ),
            )}
            <span className="xs" style={{ width: '100%' }}>
              Clique para trocar
            </span>
          </>
        ) : (
          <>
            <Icone n="up" s={24} />
            <span style={{ width: '100%' }}>
              <b style={{ color: 'var(--tx)' }}>Arraste {formato === 'carrossel' ? 'as fotos (2 a 10)' : formato === 'imagem' ? 'a foto' : 'o vídeo (MP4 ou MOV, até 100 MB)'} aqui</b>
              <br />
              ou clique para escolher
            </span>
          </>
        )}
        <input
          key={formato}
          type="file"
          accept={video ? 'video/mp4,video/quicktime' : 'image/jpeg,image/png,image/webp'}
          multiple={formato === 'carrossel'}
          onChange={(e) => escolher(e.target.files)}
          style={{ display: 'none' }}
        />
      </label>
      {video && <PublicarEm valor={destinos} onChange={setDestinos} />}
      {foraDoDestino && (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 500 }}>
          {foraDoDestino}
        </p>
      )}
      {noYoutube && (
        <label className="f">
          <span style={{ display: 'flex' }}>
            Título no YouTube
            <span className="mu" style={{ marginLeft: 'auto', fontWeight: 400 }}>
              {tituloYoutube.length} / {MAX_TITULO}
            </span>
          </span>
          <input type="text" value={tituloYoutube} onChange={(e) => setTituloYoutube(e.target.value)} maxLength={MAX_TITULO} placeholder="Vazio usa a primeira linha da legenda" />
        </label>
      )}
      {video && (
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" checked={capaIa} onChange={(e) => setCapaIa(e.target.checked)} />
          Capa personalizada com IA<SoCusto> · ≈ {dinheiro(ESTIMATIVA_CAPA)}</SoCusto>
        </label>
      )}
      {video && capaIa && (
        <label className="f">
          <span style={{ display: 'flex' }}>
            Texto da capa
            <span className="mu" style={{ marginLeft: 'auto', fontWeight: 400 }}>
              {tituloCapa.length} / {MAX_TEXTO_CAPA}
            </span>
          </span>
          <input type="text" value={tituloCapa} onChange={(e) => setTituloCapa(e.target.value)} maxLength={MAX_TEXTO_CAPA} placeholder={noYoutube ? 'Vazio usa o título do YouTube' : 'Vazio usa a primeira linha da legenda'} />
          <span className="mu" style={{ fontWeight: 400 }}>
            A IA gera a capa a partir do vídeo e da legenda; ela vale para o Reel{tem('youtube') && ' e para a thumbnail do Short'}.
          </span>
        </label>
      )}
      <label className="f">
        <span style={{ display: 'flex' }}>
          Legenda
          <span className="mu" style={{ marginLeft: 'auto', fontWeight: 400 }}>
            {legenda.length} / {MAX_LEGENDA.toLocaleString('pt-BR')}
          </span>
        </span>
        <textarea value={legenda} onChange={(e) => setLegenda(e.target.value)} rows={4} maxLength={MAX_LEGENDA} placeholder="A legenda pronta ou só uma ideia para a IA melhorar" />
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn2 sm" onClick={melhorar} disabled={pendente || !legenda.trim()} style={{ alignSelf: 'flex-start' }}>
          <Icone n="spark" s={15} />
          Melhorar com IA<SoCusto> · R$ 0,01</SoCusto>
        </button>
        {anterior !== null && (
          <button type="button" className="btn2 sm" onClick={() => (setLegenda(anterior), setAnterior(null))} disabled={pendente}>
            Voltar ao meu texto
          </button>
        )}
      </div>
      <label className="f">
        Publicar em
        <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
        <span className="mu" style={{ fontWeight: 400 }}>
          Vazio publica assim que possível
        </span>
      </label>
      <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input type="checkbox" checked={feitoComIa} onChange={(e) => setFeitoComIa(e.target.checked)} />
        Marcar como feito com IA
      </label>
      <button className="btn" disabled={pendente || !!foraDoDestino || (video && !alvos.length)} style={{ minHeight: 44 }}>
        {pendente && <span className="spin" />}
        Agendar post
      </button>
      {etapa && (
        <span role="status" className="small mu">
          {etapa}
        </span>
      )}
      {aviso && (
        <p role={aviso.tipo === 'erro' ? 'alert' : 'status'} className="small" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, background: aviso.tipo === 'erro' ? 'var(--bads)' : 'var(--oks)', color: aviso.tipo === 'erro' ? 'var(--bad)' : 'var(--ok)' }}>
          {aviso.texto}
        </p>
      )}
    </form>
  );
}
