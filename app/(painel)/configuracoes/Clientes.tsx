'use client';

/** Partes interativas das Configurações: prévia ao vivo da marca e amostra da voz. */

import { useState } from 'react';
import { LOGO_EM, VOZES, type LogoEm, type Perfil } from '@/lib/tipos';
import { LOGO_TIPOS } from '@/lib/perfil';
import { corLegivel } from '@/lib/visual';
import { removerLogo, salvarMarca } from '../acoes';
import { avisar, toast } from '../Avisos';
import { Icone } from '../ui';

const LUGARES: Record<LogoEm, string> = {
  capa: 'Capa do post',
  laminas: 'Lâminas do carrossel',
  reelTodo: 'Reel inteiro, semitransparente',
  reelFim: 'Tela final do Reel (1,5 s)',
  iaCapa: 'IA desenha a logo na cena (pode deformar; no post, só sem o carimbo na capa)',
  animAbertura: 'Animação na abertura do Reel (precisa da animação enviada)',
  animFim: 'Animação no fim do Reel, no lugar da tela final',
};

export function FormMarca({ perfil, logoUrl, foto }: { perfil: Pick<Perfil, 'corPrincipal' | 'corTexto' | 'corDestaque' | 'logoEm'>; logoUrl: string | null; foto: string | null }) {
  const [cor, setCor] = useState({ corPrincipal: perfil.corPrincipal, corTexto: perfil.corTexto, corDestaque: perfil.corDestaque });
  const [logo, setLogo] = useState(logoUrl);
  const [em, setEm] = useState<readonly LogoEm[]>(perfil.logoEm);
  const destaque = corLegivel(cor.corDestaque, cor.corPrincipal, cor.corTexto);
  return (
    <form action={salvarMarca} className="card pad" style={{ maxWidth: 860, display: 'flex', flexWrap: 'wrap', gap: 22 }}>
      <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2>Marca do perfil</h2>
        <p className="small mu" style={{ margin: '-8px 0 0' }}>
          Vale para roteiro, imagens, lâminas e Reels gerados daqui em diante.
        </p>
        <label style={{ minHeight: 88, borderRadius: 12, border: '1.5px dashed var(--ln)', background: 'var(--sf2)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 13, color: 'var(--mu)', cursor: 'pointer', padding: 10 }}>
          {logo ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- link assinado ou blob local */}
              <img src={logo} alt="Logo" style={{ maxHeight: 64, maxWidth: 160 }} />
              Trocar logo
            </>
          ) : (
            <>
              <Icone n="up" s={20} />
              Enviar logo · PNG transparente, até 1 MB
            </>
          )}
          <input
            name="logo"
            type="file"
            accept={LOGO_TIPOS.join(',')}
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 1_048_576) {
                e.target.value = '';
                return toast('A logo passa de 1 MB.', { bad: true });
              }
              setLogo(URL.createObjectURL(f));
            }}
          />
        </label>
        {logo && (
          <button
            type="button"
            className="btn2"
            style={{ alignSelf: 'flex-start' }}
            onClick={async (e) => {
              const arquivo = e.currentTarget.form!.elements.namedItem('logo') as HTMLInputElement;
              // Sem logo salva, só desfaz a escolha do arquivo.
              if (logoUrl && (!confirm('Remover a logo da marca?') || !avisar(await removerLogo()))) return;
              arquivo.value = '';
              setLogo(null);
            }}
          >
            Remover logo
          </button>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {(
            [
              ['corPrincipal', 'Principal'],
              ['corTexto', 'Texto'],
              ['corDestaque', 'Destaque'],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="f xs">
              {l}
              <input
                type="color"
                name={k}
                value={cor[k]}
                onChange={(e) => setCor({ ...cor, [k]: e.target.value })}
                style={{ width: '100%', height: 40, border: '1px solid var(--ln)', borderRadius: 8, background: 'var(--sf)', padding: 2 }}
              />
            </label>
          ))}
        </div>
        <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }} className="small">
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>Onde a logo aparece</legend>
          {LOGO_EM.map((k) => (
            <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" name="logoEm" value={k} defaultChecked={perfil.logoEm.includes(k)} onChange={(e) => setEm(e.target.checked ? [...em, k] : em.filter((x) => x !== k))} />
              {LUGARES[k]}
            </label>
          ))}
        </fieldset>
        <div>
          <button className="btn">Salvar marca</button>
        </div>
      </div>
      <div style={{ flex: '0 0 170px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* Proporções iguais às do processador (processador/visual.ts, processador/ffmpeg.ts filtroLogo e lib/legendas.ts). */}
        <b className="xs mu">PRÉVIA AO VIVO · POST</b>
        {/* Lâmina "cartão": foto em cima (54%), bloco na cor principal embaixo. */}
        <div style={{ width: 170, aspectRatio: '1080/1350', borderRadius: 10, overflow: 'hidden', background: cor.corPrincipal, color: cor.corTexto, position: 'relative' }}>
          <div style={{ height: '54%', background: 'linear-gradient(160deg,#F7B267,#5B8DB8 60%,#2E5E4E)' }} />
          <span style={{ position: 'absolute', left: '5.56%', top: '4.44%', width: 17, height: 17, borderRadius: '50%', background: cor.corPrincipal, display: 'grid', placeItems: 'center', fontSize: 9, fontWeight: 900 }}>1</span>
          <div style={{ padding: '7px 9px', fontSize: 13, fontWeight: 900, lineHeight: 1.15 }}>
            Durma em <span style={{ color: destaque }}>horário fixo</span>
            <div style={{ fontSize: 7, fontWeight: 500, lineHeight: 1.35, marginTop: 4 }}>Deite e acorde na mesma hora, até no fim de semana.</div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- prévia local */}
          {logo && em.includes('laminas') && <img src={logo} alt="" style={{ position: 'absolute', right: '4.44%', top: '3.56%', width: '18%' }} />}
        </div>
        {destaque !== cor.corDestaque && <span className="xs mu">O destaque tem pouco contraste com a cor principal e sai na cor do texto.</span>}
        <b className="xs mu">REEL</b>
        <div style={{ position: 'relative', width: 170, aspectRatio: '1080/1920', borderRadius: 10, overflow: 'hidden', background: '#0E1024' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada mais recente */}
          {foto && <img src={foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
          <span style={{ position: 'absolute', left: 0, right: 0, bottom: '21.9%', textAlign: 'center', color: '#fff', fontSize: 12, fontWeight: 900, textShadow: '0 0 2px #000,0 0 2px #000,0 0 2px #000' }}>
            escalde o <span style={{ color: cor.corDestaque }}>filtro</span>
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element -- prévia local */}
          {logo && em.includes('reelTodo') && <img src={logo} alt="" style={{ position: 'absolute', right: '4.44%', top: '13.54%', width: '25%', opacity: 0.7 }} />}
        </div>
      </div>
    </form>
  );
}

export function SeletorVoz({ inicial }: { inicial: string }) {
  const [voz, setVoz] = useState(inicial);
  return (
    <span style={{ display: 'flex', gap: 8 }}>
      <select name="voz" value={voz} onChange={(e) => setVoz(e.target.value)}>
        {VOZES.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <button
        type="button"
        className="btn2"
        onClick={() =>
          new Audio(`/vozes/${voz}.wav`).play().catch(() => toast(`A amostra da voz ${voz} ainda não foi gravada.`, { bad: true }))
        }
      >
        <Icone n="play" s={12} />
        Ouvir
      </button>
    </span>
  );
}
