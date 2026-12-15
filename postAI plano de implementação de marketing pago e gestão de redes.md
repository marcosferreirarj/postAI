# postAI: plano de implementação de marketing pago e gestão de redes

> Substituído em 13/12/2026 por `docs/plano-saas.md`. Fica como lista de ideias; o destino de cada item está na seção 10 do plano novo.

Dec 12, 2026 · @Someone

## Visão geral

O postAI passa de gerador de posts para uma plataforma completa de marketing: conteúdo orgânico, anúncios pagos, atendimento e inteligência de mercado, em várias redes e várias contas. O plano tem 7 fases e cerca de 84 semanas de desenvolvimento para uma pessoa em tempo integral; com três pessoas em paralelo, cai para 36 a 40 semanas.

**Princípios que valem para tudo o que vem a seguir**

- **Dinheiro sob controle:** toda ação que gasta (IA, mídia, mensagens) passa por reserva prévia, teto e alerta. Verba de anúncio nunca se mistura com custo de IA.
- **Autonomia graduada:** cada módulo novo tem os três níveis (Conferir tudo, Equilibrado, Piloto automático), com limites próprios. Anúncios começam sempre em Conferir tudo.
- **Aprovação onde você estiver:** tudo o que pede decisão funciona no painel e no WhatsApp.
- **Medir antes de escalar:** rastreamento e atribuição vêm antes da otimização automática. Sem medição confiável, a IA otimiza no escuro.
- **Processador faz o pesado:** o painel continua só com telas e ações; integrações, filas e IA rodam no processador.
- **Multiconta desde a base:** todo dado novo nasce ligado a uma organização e a uma marca, mesmo que hoje exista só uma.

**Como cada funcionalidade está descrita**

Para cada item: objetivo, o que entra, integrações, dados novos, autonomia e limites, critério de pronto e estimativa. As estimativas são em semanas de uma pessoa e incluem testes; não incluem o tempo de análise das plataformas (Meta, Google, TikTok), que corre em paralelo.

## Fase 0: pendências atuais e base técnica

A Fase 0 fecha o que está aberto hoje e prepara a arquitetura para crescer. Estimativa: 3 a 4 semanas.

### 0.1 Fechar as pendências do SPRINT.md

- [ ] Fazer commit e deploy das mudanças do painel que estão só no computador.
- [ ] Gerar e salvar o token do Instagram; validar publicação, métricas e leitura de comentários em produção.
- [ ] Enviar o formulário de auditoria do Google para o YouTube.
- [ ] Criar o app do TikTok e conectar a conta.
- [ ] Criar a chave da Resend e ligar o e-mail.

### 0.2 Reorganizar o app da Meta

Um único app da Meta vai atender orgânico, anúncios, mensagens e catálogo. Ao pedir as permissões do Instagram, já incluir as de anúncios, mensagens, páginas e negócios, para que a análise da Meta aconteça uma vez só. Também é preciso verificar a empresa no Business Manager, porque o acesso avançado depende disso.

### 0.3 Fila de tarefas robusta

Hoje o processador faz tudo; com anúncios, mensagens e monitoramento, o volume de tarefas cresce muito.

- Fila persistente com prioridade, novas tentativas com espera crescente e fila de falhas (por exemplo, BullMQ com Redis na VM).
- Tarefas separadas por tipo: geração, publicação, coleta de métricas, sincronização de anúncios, mensagens e monitoramento.
- Controle de limite de chamadas por plataforma e por conta, para não ser bloqueado pelas APIs.
- Webhooks entrando pelo Cloudflare Worker, que valida a assinatura e joga na fila.

### 0.4 Modelo de dados pronto para multiconta

- Toda coleção nova no Firebase nasce sob `orgs/{orgId}/brands/{brandId}/…`.
- Migração dos dados atuais para uma organização e uma marca padrão.
- Regras de segurança do Firestore por organização e papel, não mais só por lista de e-mails.

### 0.5 Banco analítico

Métricas de anúncios, mensagens e monitoramento geram muitos registros por dia. O Firestore continua para dados operacionais; as séries de métricas vão para um banco analítico (Postgres com TimescaleDB na VM, ou BigQuery). Isso barateia consultas e permite relatórios e comparações.

### 0.6 Segredos e observabilidade

- Tokens de todas as plataformas criptografados, com renovação automática e alerta antes de expirar.
- Registro de auditoria de toda ação que gasta dinheiro ou publica algo.
- Logs centralizados e alertas de falha (por exemplo, Sentry no painel e no processador).

**Pronto quando:** o Instagram publica e coleta métricas em produção, a fila processa tarefas com novas tentativas, e os dados atuais estão migrados para a estrutura de organização e marca.

## Fundação (Fase 1)

A Fundação cria o que todos os módulos novos usam: organizações e equipe, conexões com cada plataforma, rastreamento de conversões e as carteiras de gasto. Estimativa: 6 a 8 semanas.

### 1.1 Organizações, marcas e multiconta

**Objetivo:** atender vários perfis e clientes sem misturar dados, marcas ou gastos.

- Organização (agência ou empresa) → marcas → contas sociais e de anúncio de cada marca.
- Cada marca tem sua identidade (logo, cores, tom, voz), seus temas, seu teto de IA, sua verba de mídia e seus aprovadores.
- Seletor de marca no topo do painel; tudo o que aparece fica filtrado pela marca escolhida.
- Visão de organização com todas as marcas: posts pendentes, gasto do mês e alertas.
- No WhatsApp, os comandos ganham prefixo de marca quando a pessoa aprova mais de uma (por exemplo, `A loja 12`).

**Pronto quando:** duas marcas convivem no mesmo painel com dados, tetos e aprovadores separados.

### 1.2 Equipe, papéis e aprovação externa

| Papel | O que pode fazer |
| --- | --- |
| Dono | Tudo, incluindo cobrança, verbas e exclusão de marcas |
| Gestor | Configura marcas, autonomia, verbas e conexões |
| Editor | Cria e edita conteúdo e campanhas, sem aprovar gasto |
| Atendente | Responde mensagens e comentários |
| Cliente aprovador | Só aprova ou pede ajuste, por link sem login |
| Leitor | Só vê relatórios |

- Convite por e-mail; login pelo Firebase continua, com papéis guardados por organização.
- Link de aprovação assinado e com validade, para o cliente aprovar post, campanha ou relatório sem criar conta.
- Fluxo de aprovação em etapas configurável: editor → gestor → cliente.
- Registro de quem aprovou o quê e quando.

### 1.3 Central de conexões

Uma tela única mostra o estado de cada conexão, quando o token expira e quais permissões faltam.

| Plataforma | Para quê | Exigência principal |
| --- | --- | --- |
| Meta (Instagram, Facebook, Anúncios, Mensagens) | Orgânico, anúncios, DMs, catálogo | Análise do app e verificação da empresa |
| Google Ads | Anúncios no YouTube e na Pesquisa | Nível de acesso aprovado no projeto do Google Cloud |
| YouTube Data API | Shorts e comentários | Auditoria do Google (pendente) |
| TikTok API for Business | Anúncios, contas e mensagens | App aprovado no portal de anúncios do TikTok |
| TikTok for Developers | Publicação de conteúdo | App aprovado (pendente) |
| LinkedIn | Páginas e anúncios | Aprovação no programa de parceiros |
| WhatsApp Cloud API | Aprovações e funis de venda | Número verificado e modelos de mensagem aprovados |

No Google Ads, o acesso agora fica ligado ao projeto do Google Cloud: os tokens de desenvolvedor foram descontinuados em 9 de setembro de 2026 ([fonte](https://developers.google.com/google-ads/api/docs/first-call/dev-token)). O nível Explorer permite 2.880 operações por dia e bloqueia alguns recursos; para criar contas e usar planejamento de palavras-chave, é preciso pedir o nível Basic ([fonte](https://developers.google.com/ads/blog/posts/2025/10/explorer-access-is-now-available-for?m=0)). No TikTok, anúncios ficam numa API separada da de publicação, a TikTok API for Business ([fonte](https://ads.tiktok.com/help/article/marketing-api)).

### 1.4 Rastreamento e atribuição

**Objetivo:** saber quais posts, anúncios e conversas geram leads e vendas.

- **UTMs automáticas** em todo link publicado, anunciado ou enviado por DM, com padrão por marca.
- **Links curtos próprios** pelo Cloudflare Worker (por exemplo, `go.suamarca.com/x7`), que registram o clique antes de redirecionar.
- **Pixel e API de Conversões da Meta**, Events API do TikTok e conversões offline do Google Ads, enviados pelo servidor, com eliminação de eventos duplicados.
- **Recepção de vendas:** webhooks de checkout (Hotmart, Kiwify, Shopify, Nuvemshop, Mercado Pago) e cadastro manual de venda.
- **Modelos de atribuição:** último clique, primeiro clique e linear; padrão em último clique.
- **Consentimento:** banner nas landing pages e registro de consentimento, conforme a LGPD.

**Pronto quando:** uma venda de teste aparece ligada ao post ou anúncio de origem, com custo e receita.

### 1.5 Carteiras de gasto

O controle de custo atual vira um sistema de carteiras por marca.

- **Carteira de IA:** o teto atual de geração (padrão R$ 59,80/mês).
- **Carteira de mídia:** verba de anúncios por plataforma, com teto mensal, diário e por campanha.
- **Carteira de mensagens:** custo de conversas no WhatsApp e de ferramentas pagas de monitoramento.
- Todas com reserva antes de gastar, pausa em 95% do teto, alertas em 50%, 80% e 95%, e conciliação diária com o valor que a plataforma realmente cobrou.

## Marketing pago

O módulo de marketing pago cria, executa e otimiza anúncios na Meta, no TikTok, no Google e no LinkedIn, com a IA planejando e você definindo quanto ela pode gastar sozinha. A Meta vem primeiro (Fase 2); as outras redes entram na Fase 5. Estimativa total: cerca de 35 semanas.

### 2.1 Gestor de campanhas da Meta

**Objetivo:** criar e acompanhar campanhas de Instagram e Facebook sem abrir o Gerenciador de Anúncios.

- Estrutura completa: campanha (objetivo e verba), conjunto (público, posicionamentos, agenda, lance) e anúncio (criativo, texto, chamada para ação, link com UTM).
- Objetivos: reconhecimento, tráfego, engajamento, mensagens (Direct e WhatsApp), cadastros e vendas.
- Campanhas Advantage+ e configuração manual, lado a lado.
- Importação das campanhas que já existem na conta, para tudo ficar num lugar só.
- Edição em massa: pausar, duplicar, mudar verba de várias campanhas de uma vez.
- Sincronização de métricas a cada hora para campanhas ativas e diária para o histórico.
- Estado de revisão de cada anúncio (em análise, aprovado, reprovado com o motivo).

**Pronto quando:** uma campanha de vendas criada no postAI roda na conta real, com métricas e conversões visíveis no painel. **Estimativa:** 5 semanas.

### 2.2 Impulsionar em um toque

**Objetivo:** transformar posts orgânicos bons em anúncios em segundos.

- A IA marca posts com desempenho acima da média da marca (alcance, salvamentos, custo por seguidor orgânico) como candidatos.
- Sugestão pronta: objetivo, público, verba, duração e resultado esperado, com faixa de estimativa.
- Aprovação no painel ou no WhatsApp: `B 12 50 7` impulsiona o post 12 com R$ 50 por 7 dias; `B 12` aceita a sugestão como está.
- Uso do post original como anúncio, mantendo curtidas e comentários.

**Estimativa:** 1,5 semana.

### 2.3 IA estrategista de mídia

**Objetivo:** partir de uma meta de negócio e chegar a um plano de mídia executável.

- Entrada: meta ("50 leads por mês", "R$ 20 mil em vendas"), verba máxima, produto ou oferta, margem, região e prazo.
- Saída: estrutura de campanhas, divisão da verba entre redes e objetivos, públicos, quantidade de criativos e calendário.
- Previsão com faixa (pessimista, provável e otimista), baseada no histórico da própria conta e em referências do setor quando ainda não há histórico.
- Plano vira rascunho de campanhas com um clique, para revisão.
- Revisão semanal automática: compara o planejado com o real e propõe ajustes.

**Estimativa:** 3 semanas.

### 2.4 Fábrica de criativos de anúncio

**Objetivo:** produzir variedade suficiente para a otimização ter o que testar.

- A partir de um post, oferta ou produto: 5 a 20 variações de gancho, imagem, vídeo curto, texto principal, título e chamada para ação.
- Formatos automáticos: 9:16 (Stories e Reels), 4:5 (Feed), 1:1 e 16:9, com áreas seguras de cada posicionamento.
- Modelos de anúncio: depoimento, antes e depois, demonstração, oferta com prazo, carrossel de produtos, vídeo no estilo de criador (UGC).
- Ângulos de mensagem: dor, desejo, prova social, objeção, urgência; a IA explica qual ângulo cada variação testa.
- Nota de qualidade (como já existe para posts) e checagem de políticas antes de enviar (2.12).
- Custo de geração lançado na carteira de IA, separado da verba de mídia.

**Estimativa:** 3 semanas.

### 2.5 Testes e otimização contínua

**Objetivo:** gastar mais no que funciona e parar rápido o que não funciona.

- **Regras configuráveis:** "se o custo por lead passar de R$ X depois de R$ Y gastos, pausar"; "se o ROAS ficar acima de Z por 3 dias, subir a verba 20%".
- **Otimizador por IA:** analisa diariamente cada conta e sugere ou aplica mudanças de verba, públicos e criativos, sempre explicando o motivo.
- **Detecção de fadiga:** frequência alta e taxa de clique caindo disparam a geração de criativos novos.
- **Testes A/B estruturados:** criativo, público, oferta e página de destino, com critério estatístico de vencedor.
- **Respeito ao aprendizado:** o otimizador evita mexer em campanhas que ainda estão na fase de aprendizado da plataforma.
- **Histórico de decisões:** toda alteração feita pela IA fica registrada e pode ser desfeita.

**Estimativa:** 3 semanas.

### 2.6 Públicos

- Públicos personalizados: quem engajou no perfil, assistiu a 50% ou mais dos Reels, visitou o site, mandou DM ou virou lead.
- Listas de clientes enviadas com criptografia (hash) a partir do CRM.
- Públicos semelhantes gerados automaticamente a partir dos melhores clientes.
- Exclusões automáticas: clientes atuais fora de campanhas de aquisição.
- Biblioteca de públicos salvos por marca, com tamanho estimado e desempenho histórico.

**Estimativa:** 1,5 semana.

### 2.7 Captura de leads e CRM leve

- **Formulários instantâneos** da Meta e do TikTok, com os leads chegando em tempo real.
- **Landing pages geradas pela IA** com a identidade da marca, publicadas no Cloudflare (domínio próprio), com formulário, pixel e consentimento.
- **CRM leve:** contatos, origem (post, anúncio, DM, landing page), etapas do funil, tarefas e histórico de conversas.
- **Distribuição:** lead novo vai para o WhatsApp do vendedor, por e-mail ou para um CRM externo (RD Station, HubSpot, Pipedrive) por webhook.
- **Qualificação por IA:** nota de intenção com base nas respostas e na conversa.
- **Retorno de qualidade:** leads marcados como vendidos voltam para a Meta e o Google como conversão, melhorando a otimização.

**Estimativa:** 4 semanas.

### 2.8 Remarketing e funis prontos

- Modelos de funil: descoberta (vídeo) → consideração (quem assistiu) → conversão (quem visitou ou mandou DM).
- A IA monta as três camadas, com públicos, criativos e verba proporcional.
- Sequência de mensagens por etapa, coerente entre anúncio, DM e landing page.

**Estimativa:** 1,5 semana.

### 2.9 TikTok Ads

- Campanhas, grupos e anúncios pela API for Business, com os mesmos objetivos principais.
- **Spark Ads:** impulsionar vídeos orgânicos da marca ou de criadores com autorização.
- Formulários de lead nativos e Events API para conversões.
- Criativos 9:16 da fábrica, com ajustes de estilo para o TikTok (texto na tela, ritmo, som).

**Estimativa:** 3 semanas.

### 2.10 Google Ads (YouTube e Pesquisa)

- **YouTube:** campanhas de vídeo e Shorts usando os vídeos já gerados.
- **Pesquisa:** palavras-chave sugeridas, anúncios responsivos escritos pela IA e palavras negativas.
- **Performance Max:** grupos de recursos montados a partir da biblioteca de mídias.
- Conversões offline e importação de leads do CRM.

**Estimativa:** 4 semanas.

### 2.11 LinkedIn Ads (opcional, para marcas B2B)

- Conteúdo patrocinado e formulários de lead nativos, com segmentação por cargo, setor e tamanho de empresa.
- Só vale construir se houver clientes B2B, porque o acesso à API depende de aprovação no programa de parceiros.

**Estimativa:** 2 semanas.

### 2.12 Segurança de gasto e conformidade

**Autonomia por nível:**

| Nível | O que a IA faz sozinha | O que pede aprovação |
| --- | --- | --- |
| Conferir tudo | Sugere e prepara rascunhos | Qualquer criação, mudança de verba ou ativação |
| Equilibrado | Pausa o que piora; troca criativos; ajusta verba em até 20% | Campanhas novas e aumentos acima de 20% |
| Piloto automático | Cria, escala e pausa dentro dos tetos | Só o que passar do teto ou de um limite de custo por resultado |

- **Travas físicas:** verba máxima por dia, por campanha e por mês, configurada também na própria plataforma (limite de gastos da conta), para valer mesmo se o postAI cair.
- **Botão de pânico:** `PARAR` no WhatsApp ou um botão no painel pausa todas as campanhas da marca.
- **Pré-checagem de políticas:** a IA revisa texto e imagem contra as regras de anúncio (saúde, finanças, promessas de resultado, antes e depois) e aponta o risco antes de enviar.
- **Categorias especiais:** marca de crédito, emprego, moradia ou política tem os campos de segmentação restringidos automaticamente.
- **Rotulagem de IA:** rótulo nos anúncios conforme as regras de cada plataforma.
- **Alertas de anomalia:** gasto ou custo por resultado fora do padrão geram aviso imediato.

**Estimativa:** 2 semanas.

### 2.13 ROI e relatórios de mídia

- Painel por marca com investimento, resultados, custo por resultado, ROAS e receita atribuída, por rede, campanha e criativo.
- Orgânico e pago lado a lado, com o custo total por seguidor, lead e venda (IA + mídia + mensagens).
- Ranking de criativos e ângulos vencedores, que realimenta a fábrica (2.4) e a geração orgânica.
- Resumo diário no WhatsApp (gasto, resultados, alertas) e relatório semanal por e-mail.

**Estimativa:** 2 semanas.

## Gestão de redes

O módulo de gestão de redes cobre tudo o que acontece depois da publicação: conversas, publicação em várias redes, monitoramento, concorrentes, criadores, vendas no app e relatórios. Estimativa total: cerca de 31 semanas.

### 3.1 Caixa de entrada única

**Objetivo:** responder tudo num só lugar, rápido e sem perder venda.

- Entram: DMs do Instagram e do Messenger, comentários de Instagram, Facebook, YouTube e TikTok, respostas a Stories, menções e mensagens do WhatsApp.
- A classificação atual de comentários vira triagem de tudo: dúvida, interesse de compra, reclamação, elogio, spam.
- Prioridade automática: interesse de compra e reclamação sobem para o topo.
- Resposta sugerida pela IA com o tom da marca, editada ou enviada com um clique.
- Atribuição a pessoas da equipe, notas internas, etiquetas e status (aberta, aguardando, resolvida).
- Ficha do contato ao lado da conversa, ligada ao CRM (2.7): origem, compras, conversas anteriores.
- Contador do prazo de resposta: no Instagram, a empresa tem 24 horas para responder; com a etiqueta de atendente humano, o prazo vai a 7 dias ([fonte](https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy.md)).
- Respostas salvas, atalhos e SLA por marca, com alerta de conversa parada.

**Pronto quando:** DMs e comentários do Instagram e do WhatsApp chegam em tempo real e são respondidos pelo painel. **Estimativa:** 5 semanas.

### 3.2 Automações de conversa

- **Comentário vira DM:** "comente QUERO" envia uma mensagem privada com o link ou material prometido.
- **Resposta a Story e menção:** agradecimento ou oferta automática.
- **Fluxos visuais:** perguntas, botões e ramificações para qualificar o lead antes de passar ao vendedor.
- **Atendente de IA:** responde dúvidas com base numa base de conhecimento da marca (preços, prazos, políticas, FAQ), com limite de confiança.
- **Passagem para humano** sempre disponível: a Meta exige que apps de mensagens no Instagram tenham esse caminho ([fonte](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/overview)).
- **Funis no WhatsApp:** sequência de mensagens com modelos aprovados, para nutrir leads que não compraram.
- Autonomia em três níveis: sugerir, responder só dúvidas simples, ou responder tudo com escalonamento por confiança.

**Estimativa:** 4 semanas.

### 3.3 Calendário e publicação multirrede

- Redes: Feed, Reels e Stories do Instagram; Facebook; YouTube Shorts; TikTok; LinkedIn; Threads; Pinterest.
- Um conteúdo base vira versões por rede: legenda, hashtags, formato, duração, capa e chamada para ação próprios.
- Calendário único com filtro por rede, marca e status, mantendo o arrastar para reagendar.
- Melhores horários por rede, aprendidos com os resultados da própria marca.
- Primeiro comentário automático, posts em colaboração e marcação de pessoas e locais.
- Fila de conteúdo perene que preenche buracos no calendário.
- Datas comemorativas e sazonais do Brasil sugeridas na pauta.

**Estimativa:** 4 semanas.

### 3.4 Stories

- Geração de sequências de Stories (3 a 7 telas) a partir de um post, uma oferta ou um bastidor.
- Agendamento e publicação pela API.
- Para recursos que a API não publica (como enquetes e caixas de perguntas), lembrete no WhatsApp com a arte pronta para postar pelo celular.
- Métricas de saída, avanço e respostas por tela.

**Estimativa:** 2 semanas.

### 3.5 Monitoramento (social listening)

- Menções à marca, marcações e hashtags da marca e do nicho.
- Análise de sentimento e de temas recorrentes nas conversas.
- **Alerta de crise:** pico de menções negativas avisa no WhatsApp com resumo e sugestão de resposta.
- **Radar de tendências:** formatos, áudios e assuntos em alta no nicho viram ideias na pauta.
- As APIs oficiais limitam a busca por hashtag e por menções fora do perfil; para cobertura ampla, será preciso um fornecedor pago de monitoramento, com custo na carteira de mensagens.

**Estimativa:** 3 semanas.

### 3.6 Inteligência competitiva

- Cadastro de concorrentes por marca.
- Métricas públicas dos perfis profissionais concorrentes: seguidores, frequência, formatos, engajamento por post.
- Posts de melhor desempenho dos concorrentes analisados pela IA: gancho, formato, tema, chamada para ação.
- Comparativo mensal: sua marca contra os concorrentes, com recomendações.
- **Anúncios dos concorrentes:** no Brasil, a API da Biblioteca de Anúncios só entrega anúncios políticos e sociais ([fonte](https://transparency.meta.com/en-us/researchtools/ad-library-tools)). Para anúncios comerciais, o caminho é registrar manualmente links da Biblioteca, com a IA analisando os criativos salvos.

**Estimativa:** 3 semanas.

### 3.7 Influenciadores e UGC

- **Busca de criadores** por nicho, região e tamanho, com dados públicos de engajamento e sinais de seguidores falsos.
- **CRM de criadores:** contato, negociação, valores, entregáveis, prazos e status.
- **Briefing gerado pela IA** com a identidade da marca e pontos obrigatórios.
- **Aprovação do conteúdo** do criador pelo mesmo fluxo de aprovação.
- **Rastreamento:** link e cupom exclusivos por criador, com vendas atribuídas.
- **Uso como anúncio:** anúncios de parceria na Meta e Spark Ads no TikTok, com autorização do criador.
- **Biblioteca de UGC:** conteúdo de clientes com pedido de direito de uso registrado.

**Estimativa:** 4 semanas.

### 3.8 Social commerce

- Sincronização de catálogo com a loja (Shopify, Nuvemshop, WooCommerce) e com o catálogo da Meta.
- Marcação de produtos em posts e Reels.
- Geração de posts e anúncios a partir de um produto: foto, preço, benefícios.
- Anúncios de catálogo dinâmicos para remarketing de quem viu o produto.
- Pedidos no WhatsApp com catálogo e link de pagamento.

**Estimativa:** 3 semanas.

### 3.9 Relatórios para clientes

- Relatório mensal automático por marca: orgânico, pago, conversas, leads, vendas e custo total.
- Comentários escritos pela IA: o que funcionou, o que não funcionou e o plano do próximo mês.
- Personalização com a marca da agência (white label).
- Entrega por link, PDF, e-mail e WhatsApp, em data agendada.

**Estimativa:** 2 semanas.

### 3.10 Reputação local

- Avaliações do Perfil da Empresa no Google e da página do Facebook na caixa de entrada.
- Resposta sugerida pela IA e alerta para avaliações de 1 e 2 estrelas.
- Pedido de avaliação automático para clientes que compraram (pelo CRM).

**Estimativa:** 1,5 semana.

## Melhorias nas funcionalidades atuais

As funcionalidades que já existem ganham melhorias que também sustentam os módulos novos. Estimativa: 8 semanas, distribuídas entre as fases.

### 4.1 Geração de conteúdo

- **Nota calibrada pelo resultado real:** comparar a nota que a IA deu com o desempenho do post e ajustar os critérios todo mês. Hoje a nota mede qualidade aparente; passa a prever desempenho.
- **Previsão antes de publicar:** faixa estimada de alcance e salvamentos para cada post, usando o histórico da marca.
- **Banco de ganchos e estruturas vencedoras** por marca, alimentado pelos resultados orgânicos e pagos.
- **Identidade de marca ampliada:** fontes, modelos de layout, palavras proibidas, fotos de produto e de pessoas da equipe.
- **Texto alternativo automático** em imagens, para acessibilidade.
- **Edição por instrução:** "troca o gancho por algo mais direto" ou "deixa a lâmina 3 mais curta", sem refazer o post inteiro.

### 4.2 Aprovação pelo WhatsApp

- Botões interativos (Aprovar, Refazer, Editar) no lugar dos comandos digitados, mantendo os comandos como atalho.
- Prévia do vídeo e do carrossel dentro da conversa.
- Edição por texto ou áudio: a pessoa responde com o ajuste e a IA aplica.
- Agrupamento: um resumo diário com tudo o que precisa de decisão, em vez de várias mensagens.

### 4.3 Piloto automático

- Autonomia por tipo de ação, e não só por nível geral: por exemplo, piloto automático para posts e Conferir tudo para anúncios.
- Horários de silêncio para notificações.
- Relatório "o que a IA fez sozinha" no resumo diário, com opção de desfazer.

### 4.4 Resultados e experimentos

- Coleta de métricas em marcos fixos (1 h, 24 h, 7 dias e 30 dias), para comparar posts de forma justa.
- Critério estatístico nos experimentos A/B, com aviso quando a amostra ainda é pequena.
- Referências do nicho para saber se um resultado é bom ou ruim.

### 4.5 Controle de custo

- Previsão de gasto até o fim do mês, com alerta antecipado.
- Ativação automática do modo econômico quando a previsão passar do teto.
- Custo por resultado de cada formato, para a IA escolher o formato com melhor retorno.

### 4.6 Painel e operação

- **Deploy automático:** CI/CD no GitHub com deploy na Vercel e no processador a cada merge, acabando com mudanças presas no computador.
- **Ambiente de testes** separado, com contas de teste das plataformas.
- **Testes automatizados** nos fluxos críticos: geração, aprovação, publicação e gasto.
- **Restauração de backup testada** uma vez por mês.
- **Painel como app instalável no celular (PWA)**, com notificações.
- **Busca global** por posts, campanhas, contatos e conversas.

## Cronograma

Com uma pessoa em tempo integral, as 7 fases somam cerca de 84 semanas, e os anúncios na Meta entram no ar por volta da semana 26. Com três pessoas trabalhando em paralelo, o total cai para 36 a 40 semanas.

&#91;embedded content: roadmap · 7 fases em semanas, uma pessoa\]

A Fase 2 vem logo depois da Fundação porque é a que mais rápido gera receita; os números ao lado de cada fase são os itens deste plano.

### Portões entre as fases

Cada fase só termina quando o critério abaixo é cumprido em produção.

1. **Fase 0 → 1:** Instagram publicando, coletando métricas e lendo comentários; painel com deploy automático.
2. **Fase 1 → 2:** duas marcas convivendo separadas; uma venda de teste atribuída ao post de origem.
3. **Fase 2 → 3:** campanha real rodando 14 dias sem ultrapassar nenhum teto, com custo por resultado medido.
4. **Fase 3 → 4:** DMs e comentários respondidos pelo painel; leads chegando ao CRM com a origem correta.
5. **Fase 4 → 5:** otimizador em modo Equilibrado por 30 dias sem nenhuma correção manual de gasto.
6. **Fase 5 → 6:** publicação estável em pelo menos 4 redes e anúncios em pelo menos 2 plataformas.

### Com uma equipe de três pessoas

As Fases 0 e 1 continuam em sequência (cerca de 12 semanas), porque tudo depende delas. Depois, três frentes andam ao mesmo tempo:

- **Frente A, mídia paga:** Fases 2 e 4, depois TikTok Ads, Google Ads e LinkedIn.
- **Frente B, conversas e vendas:** Fase 3, influenciadores (3.7) e social commerce (3.8).
- **Frente C, conteúdo e inteligência:** publicação multirrede, Stories, monitoramento, concorrentes, relatórios e as melhorias da seção 4.

### Aprovações das plataformas

As análises das plataformas levam dias ou semanas e não dependem do código pronto, então os pedidos saem antes de cada fase precisar deles.

- [ ] Meta: análise do app com permissões de anúncios, mensagens e catálogo, e verificação da empresa (Fase 0).
- [ ] Google Ads: nível Basic no projeto do Google Cloud (Fase 1).
- [ ] TikTok API for Business: app de anúncios (Fase 2).
- [ ] WhatsApp Cloud API: modelos de mensagem para funis (Fase 2).
- [ ] LinkedIn: programa de parceiros, só se houver clientes B2B (Fase 4).

## Riscos, custos e conformidade

O maior risco do plano é gasto de mídia fora de controle; depois vêm as aprovações das plataformas e a LGPD. Todos têm mitigação prevista nas fases.

| Risco | Impacto | Mitigação |
| --- | --- | --- |
| IA gasta verba de anúncio além do previsto | Prejuízo direto e perda de confiança | Limites também na própria plataforma, reserva antes de gastar, botão de pânico, anúncios começando em Conferir tudo (2.12) |
| Meta, Google ou TikTok negam ou atrasam o acesso | Fase parada | Pedidos feitos antes da fase, contas de teste para desenvolver enquanto isso, vídeo de demonstração caprichado na análise |
| Conta de anúncio bloqueada por violar regras | Marca sem anúncios por dias | Pré-checagem de políticas, categorias especiais tratadas, aquecimento gradual de contas novas |
| Mudança ou limite nas APIs | Funcionalidade quebra sem aviso | Camada de integração isolada por plataforma, monitoramento de erros, acompanhamento dos changelogs |
| Automação de DM vista como spam | Bloqueio de mensagens no Instagram | Respeito à janela de 24 horas, passagem para humano, limite de mensagens por hora |
| Atribuição errada | Decisões de verba equivocadas | Convergência com os dados das plataformas, comparação mensal, aviso de dados incompletos |
| Escopo grande para uma pessoa | Plano se arrasta e perde foco | Portões entre fases, entrega de valor a cada fase, revisão do plano a cada trimestre |

### Custos novos para prever

- **Mídia:** é dinheiro do cliente ou da marca, cobrado direto pela plataforma; o postAI só controla e registra.
- **Infraestrutura:** Redis e banco analítico na VM ou em serviço gerenciado; a VM atual provavelmente precisará de mais memória.
- **WhatsApp Cloud API:** cobrança por mensagem de modelo enviada; respostas dentro da janela de atendimento são mais baratas.
- **Monitoramento e dados de criadores:** fornecedores pagos, se for preciso ir além das APIs oficiais.
- **IA:** a fábrica de criativos e o atendente de IA aumentam o uso do Gemini; vale revisar o teto padrão de R$ 59,80/mês por marca.

### LGPD e privacidade

- Consentimento registrado nas landing pages e formulários, com finalidade clara.
- Listas de clientes enviadas às plataformas só com hash, nunca em texto aberto.
- Pedido de exclusão de dados atendido em todas as bases (CRM, conversas, analítico) e nas plataformas.
- Conversas e leads apagados quando a plataforma avisar por webhook, como a Meta exige.
- Acesso aos dados por papel e registro de auditoria de quem viu e exportou o quê.
- Contrato de operador de dados com clientes, se a ferramenta for vendida para agências.

## Métricas de sucesso e próximos passos

O plano está funcionando quando cada real investido (IA, mídia e equipe) aparece ligado a um resultado de negócio. As metas abaixo são pontos de partida e devem ser ajustadas depois dos primeiros 90 dias de dados.

| Área | Métrica | Meta inicial |
| --- | --- | --- |
| Mídia paga | ROAS ou custo por lead contra a meta definida no plano de mídia (2.3) | Dentro da meta em 3 de cada 4 semanas |
| Mídia paga | Gasto acima do teto | Zero ocorrências |
| Atribuição | Vendas com origem identificada | 80% ou mais |
| Conversas | Tempo da primeira resposta em DMs | Até 1 hora em horário comercial |
| Conversas | Leads de DM e comentário que viram contato no CRM | 90% ou mais |
| Conteúdo | Posts aprovados sem pedido de ajuste | 70% ou mais |
| Autonomia | Ações da IA desfeitas por pessoas | Menos de 5% |
| Operação | Publicações que falham | Menos de 1% |

### Próximos passos

- [ ] Fazer commit e deploy das mudanças do painel.
- [ ] Pedir a análise do app da Meta com todas as permissões de uma vez, incluindo anúncios e mensagens.
- [ ] Iniciar a verificação da empresa no Business Manager.
- [ ] Decidir se o postAI será vendido para clientes ou agências: isso define a prioridade da multiconta e dos relatórios white label.
- [ ] Escolher o banco analítico e a fila (seção 0.3 e 0.5).
- [ ] Criar o quadro de tarefas da Fase 0 no SPRINT.md.
