/** Tipos e listas fechadas do domínio — sem dependência nenhuma, para o painel e o Worker. */

export const FILAS = ['post', 'video'] as const;
export type Fila = (typeof FILAS)[number];

export const FORMATOS = ['imagem', 'carrossel', 'reel_hibrido', 'reel_omni'] as const;
export type Formato = (typeof FORMATOS)[number];

export const FORMATOS_DA_FILA: Record<Fila, readonly Formato[]> = {
  post: ['imagem', 'carrossel'],
  video: ['reel_hibrido', 'reel_omni'],
};

/** Onde o item sai. Ausente = só Instagram (itens anteriores ao YouTube). YouTube e TikTok só para vídeo. */
export const DESTINOS = ['instagram', 'youtube', 'tiktok'] as const;
export type Destino = (typeof DESTINOS)[number];
export const destinosDe = (x: { destinos?: Destino[] }): Destino[] => (x.destinos?.length ? x.destinos : ['instagram']);

/** Envio ao YouTube: `pendente` (aprovado, falta enviar) → `enviando` (com trava) → `enviado`; `erro` após 3 falhas. */
export type EstadoYoutube = 'pendente' | 'enviando' | 'enviado' | 'erro';

/**
 * Rascunho no TikTok: `pendente` (aprovado; sai na hora de publicar) → `enviando` (com trava) → `processando`
 * (bytes entregues, o TikTok processa) → `entregue` (rascunho na caixa do app); `erro` após 3 falhas.
 */
export type EstadoTiktok = 'pendente' | 'enviando' | 'processando' | 'entregue' | 'erro';

/** Capa da IA do post pronto: `pendente` → `gerando` (com trava) → `pronta` | `erro`. No pipeline, só `pronta`/`erro`. */
export type EstadoCapa = 'pendente' | 'gerando' | 'pronta' | 'erro';

export const STATUS = [
  'AGENDADO',
  'RASCUNHO',
  'GERANDO',
  'PENDENTE_APROVACAO',
  'APROVADO',
  'PUBLICANDO',
  'PUBLICADO',
  'REFAZER',
  'ERRO',
  /** Férias (modo B): não passou da nota mínima depois das reescritas. A reserva volta. */
  'DESCARTADO',
] as const;
export type Status = (typeof STATUS)[number];

/** Experimento no item: o prompt e o despacho leem daqui. `variante` null = horário (vem da hora em que publicou). */
export interface NoItem {
  id: string;
  variavel: 'horario' | 'formato' | 'gancho' | 'cta' | 'hashtags';
  variante: 'A' | 'B' | null;
  valor: string;
}

export interface Tema {
  id: string;
  tema: string;
  /** Contexto livre do dono, entra no prompt do roteiro toda vez que o tema é usado. */
  briefing?: string;
  fila: Fila;
  formatoPadrao: Formato;
  destinos?: Destino[];
  /** Prints do sistema marcados no tema (ids da coleção `prints`): obrigatórios nos itens do tema. */
  prints?: string[];
  prioridade: number;
  ativo: boolean;
  /** Pauta: as próximas ideias, em ordem; a agenda e o "Gerar agora" tiram a primeira. */
  pauta?: IdeiaPauta[];
  /** Início da geração da pauta em andamento ('' = nenhuma); vence sozinha, ver `pautaGerando`. */
  pautaGerandoEm?: string;
  usadoEm?: string;
  /** Nome da série no selo dos Reels ("Dica rápida" → "Dica rápida #12"); vazio = sem selo. */
  serie?: string;
  /** Último número de episódio usado (o render soma 1 numa transação). */
  serieEp?: number;
}

/** Ideia da pauta de um tema (o formato é sempre o `formatoPadrao` do tema). */
export interface IdeiaPauta {
  titulo: string;
  descricao: string;
}

export interface Agenda {
  id: string;
  fila: Fila;
  /** 0 = domingo … 6 = sábado. */
  dias: number[];
  /** "HH:MM", fuso America/Sao_Paulo. */
  horarios: string[];
  ativo: boolean;
}

/** Captura de tela do sistema (coleção `prints`; JPEG em `prints/<uuid>.jpg` no R2). */
export interface Print {
  id: string;
  /** "PDV", "Relatórios"… */
  rotulo: string;
  /** Ajuda a IA a reconhecer a tela quando o assunto não usa o rótulo. */
  descricao: string;
  chave: string;
  largura: number;
  altura: number;
  criadoEm: string;
}

export interface Tela {
  print: string;
  /** Palavras exatas da narração no momento em que o print aparece. */
  trecho: string;
}

export interface Arquivo {
  /** Chave no R2 (bucket kinamidia-midia). */
  chave: string;
  mime: string;
  tipo: 'imagem' | 'video' | 'audio';
}

export type Letra = 'A' | 'B';

/** Uma das duas versões de texto (ver lib/versoes.ts). */
export interface Versao {
  letra: Letra;
  /** Primeira frase. No Reel é falada antes do roteiro. */
  gancho: string;
  legenda: string;
  /** Rótulo curto do ângulo (pergunta, número, história…), para o aprendizado. */
  angulo: string;
  nota: number | null;
}

/** Título curto de uma imagem e o trecho dele que sai na cor de destaque. */
export interface Titulo {
  titulo: string;
  destaque: string;
}

/** Uma lâmina do carrossel. `foto`: descrição em inglês da cena. */
export interface Lamina extends Titulo {
  apoio: string;
  foto: string;
}

/** Visual das lâminas: foto na tela toda, ou foto em cima e bloco na cor da marca embaixo. */
export type Visual = 'cheia' | 'cartao';

export interface Item {
  id: string;
  /** Código curto do WhatsApp (`A 123`). É também o id do documento. */
  codigo: number;
  fila: Fila;
  formato: Formato;
  status: Status;
  etapa: string | null;
  legenda: string;
  roteiro: string;
  origem: 'manual' | 'agenda';
  criadoEm: string;
  atualizadoEm: string;
  temaId: string | null;
  tema: string;
  /** Título da ideia da pauta que virou este item (histórico e "não repita"). */
  ideia?: string;
  /** Briefing do tema + contexto só desta geração. */
  briefing?: string;
  comentarioRefazer: string;
  /** Refações já pedidas (só nos clientes com limite do plano). */
  refacoes?: number;
  /** Mês (`AAAA-MM`) em que o item ocupou vaga do plano; `null` = vaga devolvida. */
  vagaMes?: string | null;
  reescritas: number;
  nota: number | null;
  arquivos: Arquivo[];
  omniId: string | null;
  /** Quanto da reserva de orçamento ainda não virou custo real (R$). */
  reservaRestante: number;
  tentativas: number;
  erro: string | null;
  igContainerId: string | null;
  /** Quando o container foi criado: a Meta tem até 30 min para processar antes de contar como falha. */
  igContainerEm?: string;
  /** Soma dos custos reais do item (R$), gravada junto com cada custo; refações somam no mesmo item. */
  custoTotal?: number;
  custoPorEtapa?: Record<string, number>;
  /** Duas versões do texto (A/B), com a nota da rubrica de cada uma. */
  versoes?: Versao[];
  /** Quem escolheu a versão em uso; sem ela (modo "eu escolho") o item não pode ser aprovado. */
  versaoEscolhida?: { letra: Letra; por: 'usuario' | 'ia'; em: string } | null;
  /** Versão cujo gancho está na narração do Reel; escolher a outra renarra (sem novo clipe do Omni). */
  versaoNarrada?: Letra | null;
  /** Renarração em curso: tts → render, pulando o Omni e a capa. */
  renarrar?: boolean;
  /** Aprovado pela regra do piloto automático (selo no painel). */
  aprovadoPor?: { regra: string; nota: number; versaoConfig: number; acaoAutoId: string } | null;
  igMediaId: string | null;
  publicadoEm: string | null;
  travaPublicacaoAte: string | null;
  duracaoAlvo: number | null;
  /** Saída da etapa roteiro (o que cada formato usa). */
  promptImagem?: string;
  textoAlt?: string;
  /** Só em itens escritos antes do visual novo; hoje é `laminas`. */
  topicos?: string[];
  /** Título escrito na capa do carrossel e na imagem única. */
  capa?: Titulo;
  laminas?: Lamina[];
  /** Chave no R2 da foto de cada lâmina já gerada ('' = falta): a repetição não paga de novo. */
  fotos?: string[];
  visual?: Visual;
  promptVideo?: string;
  /** Quando o clipe do Omni foi pedido (para desistir de espera longa). */
  omniDesde?: string;
  /** Clipes pagos já pedidos ao Omni para o item (limite MAX_TENTATIVAS). */
  omniPedidos?: number;
  /** Prints marcados na geração ou herdados do tema: obrigatórios. Vazio = o roteiro escolhe da galeria. */
  prints?: string[];
  /** Saída do roteiro: print da capa (formato imagem). */
  printCapa?: string;
  /** Saída do roteiro: um id ou '' por lâmina do carrossel. */
  printsTopicos?: string[];
  /** Saída do roteiro: prints do Reel híbrido e o trecho da narração em que cada um aparece. */
  telas?: Tela[];
  /** Problemas apontados pela rubrica, para a reescrita. */
  problemasRubrica?: string[];
  /** Últimas métricas do Instagram (views, reach, saved, total_interactions…), copiadas pela tarefa `insights`. */
  metricas?: Record<string, number>;
  /** Post pronto enviado pelo painel: quando publicar (ISO). Só preenchido enquanto AGENDADO. */
  agendadoPara?: string | null;
  /** `false` = arquivo enviado sem IA; não marca `is_ai_generated` na Meta. Ausente = gerado pela IA. */
  feitoComIa?: boolean;
  /** Vaga de agenda que gerou o item (`<agendaId>_<data>_<hora>`). */
  chaveIdempotencia?: string;
  destinos?: Destino[];
  /** Título do Short (≤ 100); vazio = primeira linha da legenda. */
  tituloYoutube?: string;
  /** Ausente enquanto não aprovado (ou sem YouTube nos destinos). */
  ytEstado?: EstadoYoutube;
  /** URI da sessão de envio retomável: retomar sem enviar o vídeo duas vezes. */
  ytSessao?: string | null;
  ytVideoId?: string | null;
  ytTravaAte?: string | null;
  ytTentativas?: number;
  ytErro?: string | null;
  /** Ausente enquanto não aprovado (ou sem TikTok nos destinos). */
  tkEstado?: EstadoTiktok | null;
  tkPublishId?: string | null;
  /** Trava do envio e espera depois do limite de rascunhos pendentes. */
  tkTravaAte?: string | null;
  tkTentativas?: number;
  tkErro?: string | null;
  /** Capa do Reel / thumbnail do Short gerada pela IA (marcada no "Gerar agora" ou no "Enviar post pronto"). */
  capaIa?: boolean;
  /** Texto escrito na capa; vazio = título do YouTube ou primeira linha da legenda. */
  tituloCapa?: string;
  capaEstado?: EstadoCapa | null;
  capaTravaAte?: string | null;
  capaTentativas?: number;
  /** Thumbnail no YouTube: `pendente` (vídeo enviado com capa da IA) → `definida` | `erro`. */
  ytCapaEstado?: 'pendente' | 'definida' | 'erro' | null;
  /** Consultas ao YouTube sem conseguir definir (processando ou falha); desiste em MAX_VERIFICACOES_THUMB. */
  ytCapaTentativas?: number;
  /** Remix: id do original (some a ligação se o original for apagado) e a legenda dele, proibida no texto novo. */
  remixDe?: string | null;
  remixBase?: string;
  /** Experimento A/B de que o item faz parte (fica fora do remix enquanto o experimento roda). */
  experimento?: NoItem | null;
  /** Modo férias: id das férias e a hora da vaga (aprovado, publica nela). */
  ferias?: string | null;
  feriasQuando?: string | null;
  /** Métricas na janela de 72 h depois da publicação (capturadas entre 72 e 120 h): comparação justa entre posts. */
  metricas72h?: Record<string, number>;
  metricas72hEm?: string;
  /** Modo econômico: a imagem vai pelo lote noturno até `lotePrazo`; depois disso, modo normal. */
  lotePrazo?: string | null;
  /** `esperando` (na fila do próximo job) → `enviado` (num job) → `pronto` (imagem gravada); `cancelado` = caiu no modo normal. */
  loteEstado?: 'esperando' | 'enviado' | 'pronto' | 'cancelado' | null;
  loteJob?: string | null;
  /** Selo da série gravado no 1º render ("Dica rápida #12"); a repetição e a renarração mantêm o número. */
  selo?: string;
}

/** Item com os campos do pipeline zerados. */
export function itemNovo(b: {
  codigo: number;
  fila: Fila;
  formato: Formato;
  status: Status;
  origem: Item['origem'];
  instante: string;
  legenda?: string;
  temaId?: string | null;
  tema?: string;
  ideia?: string;
  briefing?: string;
  destinos?: Destino[];
  prints?: string[];
}): Omit<Item, 'id'> {
  return {
    codigo: b.codigo, fila: b.fila, formato: b.formato, status: b.status, etapa: null,
    legenda: b.legenda ?? '', roteiro: '', origem: b.origem, criadoEm: b.instante, atualizadoEm: b.instante,
    temaId: b.temaId ?? null, tema: b.tema ?? '', ...(b.ideia ? { ideia: b.ideia } : {}), briefing: b.briefing ?? '', comentarioRefazer: '', reescritas: 0, nota: null, arquivos: [],
    omniId: null, reservaRestante: 0, tentativas: 0, erro: null, igContainerId: null, igMediaId: null,
    publicadoEm: null, travaPublicacaoAte: null, duracaoAlvo: null, destinos: b.destinos ?? ['instagram'], prints: b.prints ?? [],
  };
}

export const VOZES = ['Kore', 'Puck', 'Aoede', 'Charon'] as const;
export type Voz = (typeof VOZES)[number];

/** Ideia sugerida pela IA (coleção `ideias`): vira item ("Gerar agora") ou tema, ou é descartada. */
export interface Ideia {
  id: string;
  titulo: string;
  formato: Formato;
  /** "Por métricas", "Natal · 24/12", "Pedido seu", "Série"… */
  etiqueta: string;
  descricao: string;
  criadaEm: string;
}

/** Onde a logo entra: carimbo na capa, nas lâminas, no Reel todo, na tela final, como referência da IA na capa, e a animação (vídeo) na abertura/no fim do Reel. */
export const LOGO_EM = ['capa', 'laminas', 'reelTodo', 'reelFim', 'iaCapa', 'animAbertura', 'animFim'] as const;
export type LogoEm = (typeof LOGO_EM)[number];

/** Documento `config/perfil`. */
export interface Perfil {
  username: string;
  igUserId: string;
  /** Só dígitos, com DDI (ex.: 5521999998888). Único número que pode aprovar pelo WhatsApp. */
  numeroWhatsapp: string;
  voz: Voz;
  tom: string;
  cta: string;
  paleta: string;
  clichesProibidos: string;
  sobreNegocio: string;
  /** #RRGGBB: fundo das lâminas e da tela final; texto das lâminas; palavra falada na legenda do Reel. */
  corPrincipal: string;
  corTexto: string;
  corDestaque: string;
  /** Mime da logo em `marca/logo` no R2; '' = sem logo. */
  logoMime: string;
  logoEm: LogoEm[];
  /** Animação da logo (MP4/MOV/WebM) no R2, enviada pelo painel em `envios/`; '' = sem animação. */
  animacaoChave: string;
  /** Token da Meta cifrado com POSTAI_CHAVE_CRIPTO (lib/cripto.ts). Nunca volta para a tela. */
  tokenCifrado: string;
  tokenExpiraEm: string | null;
  tokenRenovadoEm: string | null;
  /** Refresh token do Google (OAuth do YouTube), cifrado como o da Meta. */
  ytRefreshCifrado: string;
  ytCanalId: string;
  ytCanal: string;
  /** Refresh token do TikTok, cifrado. Muda a cada renovação: só o processador renova e grava. */
  tkRefreshCifrado: string;
  tkRefreshVenceEm: string | null;
  tkUsuario: string;
  filasPausadas: Fila[];
  /** Vencedores aplicados dos experimentos: estilo de gancho e número de hashtags (null = livre, até 5). */
  estiloGancho?: string;
  qtdHashtags?: number | null;
  /** Molde do vídeo: personagem, cenário, luz e câmera fixos (vão em todo pedido ao Omni). */
  estiloVideo?: string;
  /** Frase fixa que fecha toda narração de Reel. */
  assinatura?: string;
  /** Imagens de referência do personagem/cenário da casa (`marca/ref-N.jpg`); só vão ao Omni depois de aprovadas. */
  referencias?: Arquivo[];
  refsAprovadas?: boolean;
}
