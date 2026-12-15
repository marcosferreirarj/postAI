/** Link do WhatsApp da marca para a bio do Instagram, com os cliques dos últimos 30 dias. */

import { lerLink } from '@/lib/contaPainel';
import type { Contexto } from '@/lib/contexto';
import { MAX_MENSAGEM_LINK } from '@/lib/linkWhatsapp';
import { salvarLinkWhatsapp } from '../acoesConta';
import { Copiar } from '../ajuda/Copiar';

export async function LinkWhatsapp({ c, numero }: { c: Contexto; numero: string }) {
  const { link, url, cliques } = await lerLink(c);
  const total = cliques.reduce((n, d) => n + d.total, 0);
  return (
    <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2>Link do WhatsApp para a bio</h2>
        {link && (
          <span className="chip c-brand" style={{ marginLeft: 'auto' }}>
            {total} {total === 1 ? 'clique' : 'cliques'} nos últimos 30 dias
          </span>
        )}
      </div>
      <p className="small mu" style={{ margin: 0 }}>
        Quem clica no link da sua bio já abre a conversa com você, com a mensagem pronta. Aqui você vê quantas pessoas clicaram.
      </p>
      {url && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 12, borderRadius: 10, background: 'var(--sf2)' }}>
          <code style={{ flex: '1 1 240px', overflowWrap: 'anywhere' }}>{url}</code>
          <Copiar texto={url} />
        </div>
      )}
      <form action={salvarLinkWhatsapp} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12 }}>
        <label className="f">
          Endereço do link
          <input type="text" name="slug" required pattern="[a-zA-Z0-9\-]{3,40}" maxLength={40} defaultValue={link?.slug ?? c.marca.id.replace(/-[a-z0-9]{6}$/, '')} />
          <span className="xs mu">Letras sem acento, números e hífen. {link && 'Se mudar, troque também na bio.'}</span>
        </label>
        <label className="f">
          WhatsApp que recebe os clientes
          <input type="tel" name="telefone" required inputMode="numeric" defaultValue={link?.telefone ?? numero} placeholder="5521999998888" />
        </label>
        <label className="f" style={{ gridColumn: '1/-1' }}>
          Mensagem pronta
          <input type="text" name="mensagem" maxLength={MAX_MENSAGEM_LINK} defaultValue={link?.mensagem ?? 'Oi! Vim pelo Instagram.'} />
        </label>
        <div>
          <button className="btn">{link ? 'Salvar' : 'Criar o link'}</button>
        </div>
      </form>
    </section>
  );
}
