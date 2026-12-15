/** Prompts e schemas do roteiro e da rubrica. Puro. */

import { orcamentoDePalavras } from '../lib/roteiro.ts';
import { NENHUM } from '../lib/prints.ts';
import { destinosDe, type Formato, type Item, type Lamina, type Perfil, type Print, type Tela, type Titulo, type Visual } from '../lib/tipos.ts';

type Marca = Pick<Perfil, 'paleta' | 'sobreNegocio' | 'corPrincipal' | 'corTexto' | 'corDestaque'>;
type Kit = Marca & Pick<Perfil, 'tom' | 'cta' | 'clichesProibidos'> & Partial<Pick<Perfil, 'estiloGancho' | 'qtdHashtags' | 'estiloVideo' | 'assinatura'>>;
type Base = Pick<Item, 'formato' | 'tema' | 'comentarioRefazer'> & Partial<Pick<Item, 'ideia' | 'briefing' | 'problemasRubrica' | 'duracaoAlvo' | 'roteiro' | 'legenda' | 'capa' | 'laminas' | 'destinos' | 'experimento'>>;

const SEM_TEXTO = 'No text, no subtitles, no logos, no watermarks on screen';
const ehReel = (f: Formato) => f === 'reel_hibrido' || f === 'reel_omni';
/** Item sem Instagram e com YouTube (canal dark): o texto é para Shorts, e a legenda vira a descrição do vídeo. Só TikTok usa o texto do Instagram. */
const soYoutube = (i: Base) => !destinosDe(i).includes('instagram') && destinosDe(i).includes('youtube');

export interface Roteiro {
  roteiro: string;
  legenda: string;
  promptImagem?: string;
  textoAlt?: string;
  capa?: Titulo;
  laminas?: Lamina[];
  promptVideo?: string;
  /** Título do YouTube Shorts (só vídeo). */
  titulo?: string;
  printCapa?: string;
  printsTopicos?: string[];
  telas?: Tela[];
  /** Com duas versões: A e B, no lugar da `legenda`. */
  versoes?: { gancho: string; legenda: string; angulo: string }[];
}

/** Formatos que usam prints do sistema (o Reel só Omni não tem cena parada). */
export const usaPrints = (f: Formato) => f !== 'reel_omni';

const SCHEMA_VERSOES = {
  type: 'array',
  minItems: 2,
  maxItems: 2,
  items: { type: 'object', properties: { gancho: { type: 'string' }, legenda: { type: 'string' }, angulo: { type: 'string' } }, required: ['gancho', 'legenda', 'angulo'] },
};

const texto = { type: 'string' };
const SCHEMA_CAPA = { type: 'object', properties: { titulo: texto, destaque: texto }, required: ['titulo', 'destaque'] };
const SCHEMA_LAMINA = { type: 'object', properties: { titulo: texto, destaque: texto, apoio: texto, foto: texto }, required: ['titulo', 'destaque', 'apoio', 'foto'] };

/** `ids` = prints oferecidos ao roteiro; vazio = schema de sempre. `duas`: versões A e B no lugar da legenda. */
export function schemaRoteiro(formato: Formato, ids: string[] = [], duas = false) {
  const props: Record<string, object> = duas ? { roteiro: { type: 'string' }, versoes: SCHEMA_VERSOES } : { roteiro: { type: 'string' }, legenda: { type: 'string' } };
  const required = ['roteiro', duas ? 'versoes' : 'legenda'];
  if (ehReel(formato)) {
    props.promptVideo = { type: 'string' };
    props.titulo = { type: 'string' };
    required.push('promptVideo', 'titulo');
  } else {
    props.promptImagem = { type: 'string' };
    props.textoAlt = { type: 'string' };
    props.capa = SCHEMA_CAPA;
    required.push('promptImagem', 'textoAlt', 'capa');
  }
  if (formato === 'carrossel') {
    props.laminas = { type: 'array', items: SCHEMA_LAMINA, minItems: 4, maxItems: 4 };
    required.push('laminas');
  }
  if (ids.length && usaPrints(formato)) {
    const id = { type: 'string', enum: [NENHUM, ...ids] };
    if (formato === 'imagem') props.printCapa = id;
    if (formato === 'carrossel') props.printsTopicos = { type: 'array', items: id, minItems: 4, maxItems: 4 };
    if (formato === 'reel_hibrido')
      props.telas = { type: 'array', items: { type: 'object', properties: { print: { type: 'string', enum: ids }, trecho: { type: 'string' } }, required: ['print', 'trecho'] } };
    required.push(Object.keys(props).at(-1)!);
  }
  return { type: 'object', properties: props, required };
}

const cores = (m: Marca) => `principal ${m.corPrincipal}, texto ${m.corTexto}, destaque ${m.corDestaque}`;

const MATIZES: [number, string][] = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [165, 'green'], [195, 'cyan'], [255, 'blue'], [290, 'purple'], [345, 'pink'], [360, 'red']];

/** #RRGGBB → nome em inglês ("bright yellow"). */
function nomeDaCor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 24) return max < 50 ? 'near-black' : max < 130 ? 'dark gray' : max < 225 ? 'light gray' : 'white';
  const h = (60 * (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
  return `${max < 110 ? 'dark' : d < 90 ? 'soft' : max < 190 ? 'deep' : 'bright'} ${MATIZES.find(([ate]) => h <= ate)![1]}`;
}

/** Pedido de imagem ou vídeo nunca leva código de cor: o Omni escreveu "#FFFFFF" na cena (item 11). */
const semHex = (t: string) => t.replace(/#[0-9a-f]{6}\b/gi, nomeDaCor);
/** Cores para os pedidos de imagem e vídeo. Sem a cor do texto: ali não há texto, e citá-la convida o modelo a escrever. */
const coresCena = (m: Marca) => `${m.corPrincipal} and ${m.corDestaque}`;

const kitTexto = (k: Kit) =>
  [
    k.sobreNegocio && `Sobre o negócio: ${k.sobreNegocio}`,
    `Cores da marca: ${cores(k)}`,
    k.tom && `Tom de voz: ${k.tom}`,
    k.cta && `Chamada para ação no fim da legenda: ${k.cta}`,
    k.paleta && `Paleta e estilo visual: ${k.paleta}`,
    k.clichesProibidos && `Nunca use estes clichês: ${k.clichesProibidos}`,
  ]
    .filter(Boolean)
    .join('\n');

const TITULO_CAPA =
  '- capa: o texto escrito sobre a foto. { titulo: até 45 caracteres, específico, que faça parar de rolar o feed (número, pergunta ou promessa concreta; sem emoji e sem hashtag); destaque: 1 a 3 palavras copiadas exatamente do título, as mais fortes }.';

const FORMATO: Record<Formato, (i: Base, k: Kit) => string> = {
  imagem: () =>
    `- roteiro: a ideia central do post em 2 a 4 frases.\n${TITULO_CAPA}\n- promptImagem: descrição em inglês de uma foto/ilustração 4:5 sem nenhum texto na imagem.\n- textoAlt: texto alternativo em português (até 300 caracteres).`,
  carrossel: () =>
    [
      '- roteiro: a ideia central do carrossel.',
      TITULO_CAPA,
      '- laminas: exatamente 4 itens, um ponto por lâmina, na ordem de leitura. Se o título da capa tiver número de itens, ele é 4. Cada uma: titulo (até 40 caracteres, o ponto em si, sem numerar); destaque (1 a 3 palavras copiadas exatamente do título); apoio (uma frase de até 90 caracteres que explica ou prova o ponto, sem repetir o título); foto (descrição em inglês de uma cena concreta que mostra aquele ponto, diferente das outras lâminas, sem nenhum texto na imagem).',
      '- promptImagem: descrição em inglês da capa 4:5 sem nenhum texto na imagem.',
      '- textoAlt: texto alternativo da capa em português (até 300 caracteres).',
    ].join('\n'),
  reel_hibrido: reel,
  reel_omni: reel,
};

/** Molde fixo da narração: todo Reel tem as mesmas batidas, na mesma ordem. */
export const BATIDAS = 'gancho (1 frase que prende nos 2 primeiros segundos) → 3 pontos (1 frase cada, do mais útil ao menos) → fechamento (1 frase)';

/** Regras de cena de todo clipe: o assunto fica acima da legenda queimada, sem pedir área livre (o Omni desenha uma faixa vazia e desfocada). */
const CENA_REEL =
  'uma tomada com tempo marcado para cada frase da narração, mostrando o que é dito naquele momento; o assunto aparece como objeto ou lugar em 3D, com volume, dentro do cenário, na altura do peito ou do rosto, e se transforma a cada tomada. Nunca um painel, cartão, tela ou imagem chapada flutuando, mesmo que o contexto do dono descreva um fundo ou um mapa plano. As mãos e o assunto ficam acima da cintura, e o corpo do personagem e o cenário continuam nítidos até a borda de baixo do quadro: nunca peça área vazia, desfocada ou reservada para legenda; só som ambiente, sem fala, locução nem música com voz; nada escrito em cena (sem números, letras, placas ou indicadores) e nenhum código de cor no prompt';

function reel(i: Base, k: Kit) {
  const s = i.duracaoAlvo ?? 20;
  const clipe = i.formato === 'reel_omni' ? 15 : 6;
  const assinatura = k.assinatura?.trim();
  return [
    `- roteiro: a narração falada, em português, com no máximo ${orcamentoDePalavras(s)} palavras (cerca de ${s} segundos). Siga sempre estas batidas, nesta ordem: ${BATIDAS}. Frases curtas.${assinatura ? ` O fechamento termina exatamente com: "${assinatura}" (conta no limite de palavras).` : ''}`,
    k.estiloVideo?.trim()
      ? `- promptVideo: prompt em inglês para um clipe vertical de ${clipe} segundos: o personagem fixo da marca em cena em todas as tomadas, no cenário fixo, de boca fechada, mostrando o assunto com as mãos (toca, gira, abre, aproxima, e o objeto reage); ${CENA_REEL}. NÃO descreva a aparência do personagem nem do lugar: eles são fixos e vêm do molde da marca. Termine com "${SEM_TEXTO}".`
      : `- promptVideo: prompt em inglês para um clipe vertical de ${clipe} segundos: personagem descrito sempre igual; ${CENA_REEL}. Termine com "${SEM_TEXTO}".`,
    '- titulo: título do vídeo no YouTube Shorts, em português, até 90 caracteres, sem hashtags, que dê vontade de assistir.',
  ].join('\n');
}

const CAMPO_PRINT: Partial<Record<Formato, string>> = {
  imagem: `- printCapa: id da captura que aparece na tela de um notebook ou celular da imagem, ou "${NENHUM}".`,
  carrossel: `- printsTopicos: 4 itens, um por lâmina, na mesma ordem: id da captura que ilustra aquela lâmina, ou "${NENHUM}". A lâmina com captura fala daquela tela.`,
  reel_hibrido:
    '- telas: uma entrada por captura usada: { print: id, trecho: 3 a 5 palavras copiadas exatamente da narração no momento em que a tela aparece }. Mencione cada tela numa frase própria, depois dos primeiros 6 segundos.',
};

/** Galeria oferecida ao roteiro: marcados (obrigatórios) ou a galeria inteira (escolha livre, até 3). */
export type OfertaPrints = { galeria: Pick<Print, 'id' | 'rotulo' | 'descricao'>[]; obrigatorios: boolean };

function textoPrints(formato: Formato, o?: OfertaPrints): string {
  if (!o?.galeria.length || !usaPrints(formato)) return '';
  const lista = o.galeria.map((p) => `- ${p.id}: ${p.rotulo}${p.descricao ? ` — ${p.descricao}` : ''}`).join('\n');
  return o.obrigatorios
    ? `Capturas de tela do sistema que DEVEM aparecer neste post (use todas, e o texto fala de cada tela):\n${lista}`
    : `Capturas de tela do sistema disponíveis (id: rótulo — descrição). Use no máximo 3, só quando o assunto falar daquela tela; senão não use nenhuma:\n${lista}`;
}

/** O papel da legenda em cada formato: complementar a mídia. `cta` só vale quando a marca não definiu a chamada dela. */
const LEGENDA: Record<Formato, { papel: string; cta: string; max: string }> = {
  imagem: { papel: 'conte o que a foto não mostra: o porquê, o contexto, a consequência', cta: 'termine com uma pergunta sobre o assunto', max: '2.000' },
  carrossel: { papel: 'aprofunde o assunto sem repetir as lâminas, nem listá-las de novo', cta: 'no fim, convide a salvar o post', max: '2.000' },
  reel_hibrido: { papel: 'seja curta e traga um dado ou detalhe que não está na narração', cta: 'termine com uma pergunta que puxe comentário', max: '600' },
  reel_omni: { papel: 'seja curta e traga um dado ou detalhe que não está na narração', cta: 'termine com uma pergunta que puxe comentário', max: '600' },
};
const papelDaLegenda = (f: Formato, k: Kit) =>
  `A legenda fala da ideia deste post e complementa a mídia em vez de recontá-la: ${LEGENDA[f].papel}. Use só fatos de que você tem certeza. A primeira linha prende sozinha, porque é o que aparece antes do "mais". Parágrafos de 1 ou 2 frases, separados por linha em branco.${k.cta ? '' : ` Chamada para ação: ${LEGENDA[f].cta}.`}`;

const VERSOES = (f: Formato, yt: boolean) =>
  [
    `- versoes: exatamente 2 versões do texto, A e B, com ângulos DIFERENTES (por exemplo pergunta × número × história × erro comum). Cada uma: gancho (a primeira frase, a que prende), legenda (${yt ? 'descrição do vídeo no YouTube, até 2.000 caracteres, no máximo 3 hashtags no fim' : `legenda completa do post, até ${LEGENDA[f].max} caracteres, no máximo 5 hashtags no fim`}, começando pelo gancho) e angulo (rótulo curto do ângulo, 1 a 3 palavras).`,
    ehReel(f) ? '- O roteiro começa DEPOIS da frase de abertura: o gancho de cada versão é falado antes dele, então o roteiro serve às duas e começa pelos 3 pontos das batidas. O gancho conta no limite de palavras.' : '',
  ]
    .filter(Boolean)
    .join('\n');

/** Experimento (gancho, CTA, hashtags) e vencedores já aplicados no perfil: o que muda no texto. */
export function ajustesDeTexto(item: Base, kit: Kit): { kit: Kit; gancho: string; hashtags: number | null } {
  const x = item.experimento;
  return {
    kit: x?.variavel === 'cta' ? { ...kit, cta: x.valor } : kit,
    gancho: x?.variavel === 'gancho' ? x.valor : (kit.estiloGancho ?? ''),
    hashtags: x?.variavel === 'hashtags' ? Number(x.valor) : (kit.qtdHashtags ?? null),
  };
}

/** `jaSaiu`: o que o tema já produziu (lib/pauta.ts `historicoDoTema`), para não repetir. */
export function promptRoteiro(item: Base, kitBase: Kit, insights: string[], prints?: OfertaPrints, duas = false, jaSaiu: string[] = []): string {
  const comPrints = textoPrints(item.formato, prints);
  const { kit, gancho, hashtags } = ajustesDeTexto(item, kitBase);
  return [
    soYoutube(item)
      ? 'Você escreve conteúdo para um canal de YouTube Shorts, em português do Brasil.'
      : 'Você escreve conteúdo para um perfil profissional do Instagram, em português do Brasil.',
    `Formato: ${item.formato}. Tema: ${item.tema || 'livre, útil para o público do perfil'}.${item.ideia ? ` Assunto deste post: ${item.ideia}.` : ''}`,
    item.briefing ? `Contexto do dono para este post (siga à risca):\n${item.briefing}` : '',
    jaSaiu.length ? `Já publicado neste tema, não repita o assunto nem o ângulo:\n${jaSaiu.map((l) => `- ${l}`).join('\n')}` : '',
    comPrints,
    kitTexto(kit),
    insights.length ? `O que mais funcionou no perfil até agora:\n${insights.map((l) => `- ${l}`).join('\n')}` : '',
    item.comentarioRefazer ? `O dono pediu para refazer: ${item.comentarioRefazer}` : '',
    item.problemasRubrica?.length ? `A revisão anterior apontou: ${item.problemasRubrica.join('; ')}. Corrija.` : '',
    gancho ? `Estilo de gancho obrigatório (primeira linha/primeiros segundos${ehReel(item.formato) ? '' : ' e título da capa'}): ${gancho}.` : '',
    hashtags !== null ? `Use exatamente ${hashtags} hashtag(s) no fim da legenda${hashtags ? '' : ' (nenhuma)'}.` : '',
    'Devolva JSON com:',
    FORMATO[item.formato](item, kit),
    comPrints ? CAMPO_PRINT[item.formato] : '',
    duas
      ? VERSOES(item.formato, soYoutube(item))
      : soYoutube(item)
        ? '- legenda: descrição do vídeo no YouTube (até 2.000 caracteres, no máximo 3 hashtags no fim).'
        : `- legenda: legenda do post (até ${LEGENDA[item.formato].max} caracteres, no máximo 5 hashtags no fim).`,
    soYoutube(item) ? '' : papelDaLegenda(item.formato, kit),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const SCHEMA_LEGENDA = { type: 'object', properties: { legenda: { type: 'string' } }, required: ['legenda'] };

/** "Melhorar com IA" no agendador: reescreve a legenda (ou um texto solto) no tom da marca, sem inventar fatos. `item`: o post da legenda. */
export function promptMelhorarLegenda(texto: string, formato: Formato, kit: Kit, item?: Base): string {
  // Post avulso do agendador não tem roteiro: segue só com o texto do dono.
  const post = item?.roteiro
    ? [
        'Esta é a legenda deste post:',
        `Tema: ${item.tema}`,
        item.ideia && `Ideia: ${item.ideia}`,
        item.briefing && `Contexto do dono (siga à risca):\n${item.briefing}`,
        `${ehReel(formato) ? 'Narração' : 'Roteiro'}: ${item.roteiro}`,
        item.capa && `Título escrito na capa: ${item.capa.titulo}`,
        item.laminas?.length && `Lâminas:\n${item.laminas.map((l) => `${l.titulo} — ${l.apoio}`).join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  const comPapel = !!item && !!post && !soYoutube(item);
  return [
    'Você melhora legendas de um perfil profissional do Instagram, em português do Brasil.',
    `Formato do post: ${formato}.`,
    kitTexto(kit),
    post,
    'Texto do dono (pode ser uma legenda pronta ou só uma ideia solta):',
    texto,
    `Reescreva como legenda: primeira linha que prende a atenção, frases curtas, chamada para ação no fim, até ${comPapel ? LEGENDA[formato].max : '2.000'} caracteres e no máximo 5 hashtags no fim.`,
    comPapel ? papelDaLegenda(formato, kit) : '',
    `Mantenha todos os fatos, nomes, preços, datas e links do texto do dono. ${comPapel ? 'Nunca invente preço, data, promoção ou informação do negócio.' : 'Não invente nada que não esteja nele ou no contexto da marca.'}`,
    'Devolva JSON { legenda }.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const SCHEMA_IDEIAS = {
  type: 'object',
  properties: {
    ideias: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        properties: {
          titulo: { type: 'string' },
          formato: { type: 'string', enum: ['imagem', 'carrossel', 'reel_hibrido', 'reel_omni'] },
          etiqueta: { type: 'string' },
          descricao: { type: 'string' },
        },
        required: ['titulo', 'formato', 'etiqueta', 'descricao'],
      },
    },
  },
  required: ['ideias'],
};

/** "Gerar 5 ideias": pauta para o perfil, a partir do pedido do dono e do que ele marcou para considerar. */
export function promptIdeias(o: { pedido: string; hoje: string; kit: Kit | null; insights: string[]; datas: boolean; referencia?: 'imagem' | 'video' }): string {
  return [
    'Você sugere pautas para um perfil profissional do Instagram, em português do Brasil.',
    o.referencia ? `O dono anexou ${o.referencia === 'video' ? 'um vídeo' : 'uma imagem'} de referência: a referência anexada é o ponto de partida das 5 ideias. ${NAO_COPIAR}` : '',
    o.kit ? kitTexto(o.kit) : '',
    o.insights.length ? `O que mais funcionou no perfil até agora:\n${o.insights.map((l) => `- ${l}`).join('\n')}` : '',
    o.datas ? `Hoje é ${o.hoje}. Aproveite datas comemorativas do Brasil nos próximos 30 dias que combinem com o negócio.` : '',
    o.pedido ? `Pedido do dono: ${o.pedido}` : 'O dono não pediu assunto: escolha pelo negócio e pelo que funcionou.',
    'Sugira 5 ideias diferentes entre si. Para cada uma: titulo (até 70 caracteres, como o gancho do post); formato (imagem, carrossel, reel_hibrido ou reel_omni; prefira carrossel para listas e reel_hibrido para todo vídeo, que é o formato padrão da casa; reel_omni só se o pedido do dono falar em vídeo cinematográfico); etiqueta curta que explique a origem ("Pedido seu", "Por métricas", "Série", ou a data no formato "Natal · 24/12"); descricao em 1 ou 2 frases com o ângulo e o gancho.',
    'Devolva JSON { ideias }.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

// O dono anexa "um vídeo desse assunto": o assunto vem da referência (decisão do dono, 11/12/2026).
const NAO_COPIAR =
  'Mantenha o assunto da referência e reaproveite o padrão dela (gancho, estrutura, enquadramento, paleta, tom); o negócio do perfil entra só no ângulo e na chamada para ação. Não copie: nunca transcreva texto, marca, nome, bordão ou frase da referência.';

export const SCHEMA_ANALISE = {
  type: 'object',
  properties: {
    tema: { type: 'string' },
    briefing: { type: 'string' },
    formato: { type: 'string', enum: ['imagem', 'carrossel', 'reel_hibrido', 'reel_omni'] },
  },
  required: ['tema', 'briefing', 'formato'],
};

/** "Analisar referência" no Novo tema: a imagem ou o vídeo anexado vira tema + briefing + formato. */
export function promptAnalise(o: { kit: Kit; video: boolean }): string {
  const aspectos = ['assunto', 'gancho (o que prende nos primeiros segundos ou na primeira linha)', 'estrutura', ...(o.video ? ['ritmo e cortes', 'narração'] : []), 'enquadramento', 'paleta', 'tom'];
  return [
    `Você analisa ${o.video ? 'um vídeo' : 'uma imagem'} de referência para um perfil profissional do Instagram, em português do Brasil, e transforma em um tema de conteúdo do perfil.`,
    kitTexto(o.kit),
    NAO_COPIAR,
    `Devolva: tema (até 200 caracteres, o assunto da referência); briefing (até 1500 caracteres, instruções para quem vai criar os posts do tema, cobrindo ${aspectos.join(', ')}); formato (imagem, carrossel, reel_hibrido ou reel_omni; ${o.video ? 'reel_hibrido para vídeo' : 'carrossel se a referência for lista ou passo a passo, senão imagem'}; nunca reel_omni).`,
    'Devolva JSON { tema, briefing, formato }.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const SCHEMA_PAUTA = {
  type: 'object',
  properties: {
    ideias: {
      type: 'array',
      minItems: 10,
      maxItems: 10,
      items: { type: 'object', properties: { titulo: { type: 'string' }, descricao: { type: 'string' } }, required: ['titulo', 'descricao'] },
    },
  },
  required: ['ideias'],
};

const REEL_PAUTA = (s: number) =>
  `Reel: vídeo vertical de cerca de ${s} segundos com narração falada (gancho, 3 pontos de uma frase, fechamento). Só serve assunto que ganha com movimento ou com alguém contando, e que cabe nesse tempo. descricao: a frase do gancho falado; os 3 pontos, curtos; e o que se vê em cena: um objeto ou lugar em 3D que o apresentador toca e que muda a cada ponto (sem fundo chapado, sem texto em cena, sem códigos de cor).`;

/** O que cabe em cada formato: a descrição da ideia segue para o roteiro como contexto obrigatório, então já nasce no molde. */
const MOLDE_PAUTA: Record<Formato, string> = {
  imagem:
    'Imagem: uma única foto com um título curto escrito nela; a legenda só complementa. Só serve um fato, número, pergunta ou contraste que se entende de relance, em uma cena. Não serve lista, passo a passo, comparação de vários itens nem história em etapas. descricao: o fato único e a cena concreta que a foto mostra.',
  carrossel:
    'Carrossel: capa + 4 lâminas para deslizar, cada uma com um título e uma frase curta. Só serve assunto que se divide em exatamente 4 pontos (lista, passos, mitos, comparação, linha do tempo). Se o título tiver número de itens, ele é 4; no máximo 3 dos 10 títulos começam com número, os outros variam (pergunta, afirmação, contraste). descricao: o ângulo em uma frase e os 4 pontos, no formato "1) … 2) … 3) … 4) …", cada um concreto e diferente dos outros.',
  reel_hibrido: REEL_PAUTA(20),
  reel_omni: REEL_PAUTA(15),
};

/** "Gerar pauta": 10 ideias em ordem para um tema, sem repetir o que já saiu nem o que já está na pauta. */
export function promptPauta(o: { tema: string; briefing: string; formato: Formato; kit: Kit; jaSaiu: string[]; pauta: string[] }): string {
  return [
    'Você monta a pauta de um tema para um perfil profissional do Instagram, em português do Brasil.',
    `Tema: ${o.tema}.`,
    `Todas as ideias saem neste formato, e só nele:\n${MOLDE_PAUTA[o.formato]}`,
    o.briefing ? `Contexto do dono para o tema (siga à risca):\n${o.briefing}` : '',
    kitTexto(o.kit),
    o.jaSaiu.length ? `Já publicado neste tema:\n${o.jaSaiu.map((l) => `- ${l}`).join('\n')}` : '',
    o.pauta.length ? `Já está na pauta:\n${o.pauta.map((l) => `- ${l}`).join('\n')}` : '',
    'Sugira 10 ideias novas, diferentes entre si e diferentes de tudo o que já saiu ou já está na pauta (nem o mesmo assunto, nem o mesmo ângulo), numa ordem que faça sentido publicar. Para cada uma: titulo (até 70 caracteres, como o gancho do post) e descricao (até 500 caracteres, no molde do formato acima). Descarte a ideia que funcionaria melhor em outro formato e ponha outra no lugar.',
    'Devolva JSON { ideias }.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Prompt da imagem 4:5. Anexos na ordem: logo (se houver), depois o print do sistema (se houver). */
export function promptImagem(base: string, m: Marca, comLogo: boolean, comPrint = false): string {
  return semHex(
    [
      base,
      m.sobreNegocio && `Business context (in Portuguese): ${m.sobreNegocio}`,
      `Visual style: ${m.paleta || 'clean, natural light'}. Brand colors: ${coresCena(m)}. Vertical 4:5.`,
      'Keep the main subject in the upper half and leave the lower third calm and uncluttered: a title goes there later.',
      comLogo
        ? 'Include the attached logo exactly as given, once, naturally in the scene (on a product, sign, packaging or uniform). Do not alter its shape, letters or colors. No other text, no letters, no watermarks.'
        : 'No text, no letters, no logos, no watermarks.',
      comPrint &&
        `The ${comLogo ? 'second attached image' : 'attached image'} is a screenshot of the business's software. Show it on the screen of a laptop or phone in the scene, as is: do not redraw, translate or invent its text. The screenshot on the device is the only exception to the no-text rule.`,
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

/** Foto de uma lâmina do carrossel, no mesmo estilo da capa (`estiloCapa` = o prompt dela). */
export function promptFoto(l: Lamina, estiloCapa: string, visual: Visual, m: Marca): string {
  return semHex(
    [
      l.foto || `A scene that illustrates this idea (in Portuguese): ${l.titulo}`,
      estiloCapa && `It belongs to the same series as this cover: same photographic style, light and color grade, but a different scene. Cover: ${estiloCapa}`,
      m.sobreNegocio && `Business context (in Portuguese): ${m.sobreNegocio}`,
      `Visual style: ${m.paleta || 'clean, natural light'}. Brand colors: ${coresCena(m)}. Vertical 4:5.`,
      visual === 'cheia'
        ? 'Keep the main subject in the upper half and leave the lower half calm and uncluttered: text goes there later.'
        : 'Keep the main subject centered in the upper half: the lower half is cropped out.',
      'No text, no letters, no logos, no watermarks.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

/** Contexto da marca antes do prompt do clipe; o prompt original fica no fim (termina com SEM_TEXTO). */
/** Capa 9:16 do Reel / thumbnail do Short. Sem texto: o título entra depois, pelo FFmpeg. Anexos: logo (se houver) e os quadros. */
export function promptCapa(contexto: string, m: Marca, quadros: number, comLogo: boolean): string {
  return semHex(
    [
      'Create a vertical 9:16 cover image (thumbnail) for a short video. It must make people want to watch and clearly match what the video is about.',
      `What the video is about (in Portuguese):\n${contexto}`,
      m.sobreNegocio && `Business context (in Portuguese): ${m.sobreNegocio}`,
      quadros > 0 &&
        `${comLogo ? `The ${quadros} attached images after the logo` : `The ${quadros} attached images`} are frames from the video: keep the same people, place, objects and look, in one striking composed shot (not a collage, not a split screen).`,
      `Visual style: ${m.paleta || 'clean, natural light'}. Brand colors: ${coresCena(m)}.`,
      'Keep the main subject in the upper and middle part of the frame and leave the lower third calm and uncluttered: a title goes there later.',
      comLogo ? 'Include the first attached image (the logo) exactly as given, once, small and natural in the scene. Do not alter its shape, letters or colors.' : '',
      'No text, no letters, no captions, no watermarks.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

/** `refs`: imagens de referência anexadas antes do texto (personagem e cenário fixos da marca). */
export function promptOmni(promptVideo: string, m: Marca & Partial<Pick<Perfil, 'estiloVideo'>>, refs = 0): string {
  return semHex(
    [
      m.sobreNegocio && `Business context (in Portuguese): ${m.sobreNegocio}`,
      refs > 0 &&
        `The ${refs} attached image${refs > 1 ? 's show' : ' shows'} the brand's recurring character and set. Keep the same person (face, hair, body, wardrobe), the same place and the same lighting and color grade in every shot. Do not show the images themselves. This character is on screen in every shot, presenting the topic to the camera with gestures and expressions only, in that set; anything else described below appears around or behind him, never replacing him.`,
      m.estiloVideo?.trim() && `Fixed look of every video of this brand (character, set, light, camera; may be in Portuguese): ${m.estiloVideo.trim()}`,
      `Use the brand colors in wardrobe, props and set: ${coresCena(m)}.`,
      'Any globe, map, place or object that illustrates the topic is a real three-dimensional element inside the scene, with volume, lit by the same light, at chest or face height. It reacts to the hands of whoever is on screen and keeps moving and transforming during the whole clip. Never a flat floating panel, card, screen, picture-in-picture or still image.',
      'Full-bleed framing: whoever is on screen is seen from the thighs up, hands and objects stay above the waist, and the body, clothes and set continue, sharp and detailed, all the way down to the bottom edge of the frame. Never an empty strip, blurred band, bar or split. No labels, numbers or codes anywhere.',
      // O áudio do clipe não entra no Reel (argsReel); aqui é para a boca não se mexer fora da narração.
      'Audio: ambient sound only. Nobody speaks, whispers or sings at any moment, including the last seconds: mouths stay closed, no dialogue, no voice-over, no vocals. The narration is added later in editing.',
      promptVideo,
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

export const SCHEMA_RUBRICA = {
  type: 'object',
  properties: { nota: { type: 'number', minimum: 0, maximum: 10 }, problemas: { type: 'array', items: { type: 'string' } } },
  required: ['nota', 'problemas'],
};

export const SCHEMA_RUBRICA_AB = {
  type: 'object',
  properties: {
    versoes: {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      items: { type: 'object', properties: { letra: { type: 'string', enum: ['A', 'B'] }, nota: { type: 'number', minimum: 0, maximum: 10 }, problemas: { type: 'array', items: { type: 'string' } } }, required: ['letra', 'nota', 'problemas'] },
    },
  },
  required: ['versoes'],
};

/** `versoes`: avalia A e B na mesma chamada (o roteiro e as lâminas são comuns). */
export function promptRubrica(item: Base, kitBase: Kit, insights: string[] = [], versoes?: { letra: string; gancho: string; legenda: string; angulo: string }[]): string {
  const { kit, gancho } = ajustesDeTexto(item, kitBase);
  return [
    `Avalie este conteúdo de ${soYoutube(item) ? 'YouTube Shorts' : 'Instagram'} de 0 a 10, com rigor.`,
    'Critérios: gancho nos primeiros segundos/linha; clareza e utilidade; adequação ao tom; legenda com chamada para ação; nada de clichês proibidos; nada de promessas exageradas ou informação duvidosa.',
    kitTexto(kit),
    insights.length ? `Referência do que já funcionou no perfil:\n${insights.map((l) => `- ${l}`).join('\n')}` : '',
    `Formato: ${item.formato}. Tema: ${item.tema}.`,
    ehReel(item.formato)
      ? `A narração precisa seguir as batidas ${BATIDAS}${kit.assinatura?.trim() ? ` e terminar com "${kit.assinatura.trim()}" (essa frase sozinha já vale como fechamento)` : ''}; se não seguir, aponte como problema e tire pelo menos 2 pontos.${versoes?.length ? ' O gancho de cada versão é falado antes do roteiro: o roteiro em si começa pelos 3 pontos.' : ''}`
      : '',
    gancho ? `O gancho precisa seguir o estilo "${gancho}"; se não seguir, aponte como problema e tire pelo menos 2 pontos.` : '',
    item.briefing ? `Contexto do dono, que o conteúdo deve respeitar:\n${item.briefing}` : '',
    `Roteiro:\n${item.roteiro ?? ''}`,
    item.capa ? `Título escrito na capa: ${item.capa.titulo}` : '',
    item.laminas?.length ? `Lâminas:\n${item.laminas.map((l) => `${l.titulo} — ${l.apoio}`).join('\n')}` : '',
    versoes?.length
      ? versoes.map((v) => `Versão ${v.letra} (ângulo: ${v.angulo})\nGancho: ${v.gancho}\nLegenda:\n${v.legenda}`).join('\n\n')
      : `Legenda:\n${item.legenda ?? ''}`,
    versoes?.length
      ? 'Dê uma nota para cada versão (o roteiro vale para as duas). Devolva JSON { versoes: [{ letra, nota, problemas }] } — problemas: frases curtas e acionáveis (vazio se nota ≥ 9).'
      : 'Devolva JSON { nota, problemas } — problemas: frases curtas e acionáveis (vazio se nota ≥ 9).',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export interface SnapshotInsight {
  item: string;
  coletadoEm: string;
  legenda?: string;
  formato?: string;
  views?: number;
  saved?: number;
  shares?: number;
}

/** As 3 publicações que mais salvaram + compartilharam (snapshot mais recente de cada item), em uma linha cada. */
export function resumoInsights(docs: SnapshotInsight[]): string[] {
  const ultimo = new Map<string, SnapshotInsight>();
  for (const d of docs) if ((ultimo.get(d.item)?.coletadoEm ?? '') < d.coletadoEm) ultimo.set(d.item, d);
  const valor = (d: SnapshotInsight) => (d.saved ?? 0) + (d.shares ?? 0);
  return [...ultimo.values()]
    .sort((a, b) => valor(b) - valor(a))
    .slice(0, 3)
    .map((d) => `"${String(d.legenda ?? '').slice(0, 80)}" (${d.formato ?? '?'}): ${d.views ?? 0} views, ${d.saved ?? 0} salvamentos, ${d.shares ?? 0} compartilhamentos`);
}

/* ---------- Comentários ---------- */

export const CATEGORIAS_COMENTARIO = ['elogio', 'pergunta', 'preco', 'reclamacao', 'sensivel', 'spam'] as const;

export const SCHEMA_CLASSIFICAR = {
  type: 'object',
  properties: {
    comentarios: {
      type: 'array',
      items: { type: 'object', properties: { id: { type: 'string' }, categoria: { type: 'string', enum: [...CATEGORIAS_COMENTARIO] }, confianca: { type: 'number', minimum: 0, maximum: 1 } }, required: ['id', 'categoria', 'confianca'] },
    },
  },
  required: ['comentarios'],
};

/** Classifica vários comentários numa chamada só. */
export function promptClassificar(cs: { id: string; texto: string; legendaPost: string }[]): string {
  return [
    'Classifique cada comentário de um perfil profissional do Instagram numa categoria:',
    '- elogio: agradecimento, elogio, emoji de apoio;',
    '- pergunta: dúvida simples sobre o conteúdo, que dá para responder sem preço, prazo ou promessa;',
    '- preco: preço, compra, orçamento, onde comprar, desconto, contato comercial;',
    '- reclamacao: insatisfação, crítica, problema com produto ou atendimento;',
    '- sensivel: saúde, política, religião, menores, dados pessoais, ameaça, assunto jurídico;',
    '- spam: propaganda, golpe, link suspeito, ofensa ou xingamento.',
    'confianca: de 0 a 1, quão certa é a categoria. Na dúvida entre duas, a mais cuidadosa (preco, reclamacao ou sensivel) e confiança baixa.',
    'Comentários (id | texto | legenda do post, resumida):',
    ...cs.map((c) => `${c.id} | ${c.texto.replace(/\s+/g, ' ').slice(0, 500)} | ${c.legendaPost.replace(/\s+/g, ' ').slice(0, 200)}`),
    'Devolva JSON { comentarios: [{ id, categoria, confianca }] }, um por comentário.',
  ].join('\n');
}

export const SCHEMA_RESPOSTA = { type: 'object', properties: { resposta: { type: 'string' } }, required: ['resposta'] };

/** Resposta pública a um comentário, no tom da marca. */
export function promptResposta(o: { comentario: string; autor: string; legendaPost: string; maxCaracteres: number; proibidas: string[] }, kit: Kit): string {
  return [
    'Você responde comentários de um perfil profissional do Instagram, em português do Brasil, em nome do dono.',
    kitTexto(kit),
    `Post comentado (legenda):\n${o.legendaPost.slice(0, 1500)}`,
    `Comentário de @${o.autor}:\n${o.comentario.slice(0, 1000)}`,
    `Regras: no máximo ${o.maxCaracteres} caracteres; tom próximo e educado; no máximo 1 emoji; responda só ao que foi dito; não invente preço, prazo, garantia ou promessa; não fale de saúde nem dê diagnóstico; sem hashtags; sem link.`,
    o.proibidas.length ? `Nunca use estas palavras: ${o.proibidas.join(', ')}.` : '',
    'Devolva JSON { resposta }.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Referências da casa (geradas uma vez no painel): o personagem e, com ele anexado, o personagem no cenário. */
export function promptReferencia(m: Marca & Pick<Perfil, 'estiloVideo'>, tipo: 'personagem' | 'cena'): string {
  return semHex(
    [
      tipo === 'personagem'
        ? "Create a vertical 9:16 photo of the recurring character of this brand's short videos: waist up, facing the camera, natural expression, soft even light, simple background. This picture will be the visual reference for every future video, so show the face, hair and wardrobe clearly."
        : 'The attached image is the recurring character of this brand. Create a vertical 9:16 photo of this same person (same face, hair, body and wardrobe), full body, in the recurring set of the videos, in a natural pose, with the lighting and camera look described below.',
      `Fixed look (in Portuguese): ${m.estiloVideo?.trim() ?? ''}`,
      m.sobreNegocio && `Business context (in Portuguese): ${m.sobreNegocio}`,
      `Visual style: ${m.paleta || 'clean, natural light'}. Brand colors in wardrobe and set: ${coresCena(m)}.`,
      'A fictional person, not a real or famous one. Photorealistic. No text, no letters, no logos, no watermarks.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
}
