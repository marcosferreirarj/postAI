# postAI SaaS: plano de implementação

Escrito em 13/12/2026. Substitui `postAI plano de implementação de marketing pago e gestão de redes.md` como plano de trabalho;
o antigo fica como lista de ideias (seção 10). Nada daqui foi implementado. O estado da execução vai em `docs/SPRINT.md`.

## 1. Resumo

O postAI continua igual para o dono e vira também um produto para clientes. Um site só, um banco só, dados separados por marca.
Um painel de administração (`/admin`, no desenho do kina) cadastra os clientes, e cada cliente tem um **tipo**:

| Tipo | Quem é | O que vê |
|---|---|---|
| **Canal dark** | O dono, com o que existe hoje | Tudo o que o postAI tem hoje, sem nenhuma mudança |
| **Loja** | Pequeno negócio, uma marca | Versão simples: criar, aprovar, agendar, responder comentários e ver resultados |
| **Agência** | Atende várias marcas | O mesmo da loja, com várias marcas, troca de marca e aprovação por link |

**Regra principal:** nenhuma etapa deste plano muda tela, dado ou comportamento do canal dark. Se mudar, é defeito.

## 2. Decisões

| # | Decisão | De quem |
|---|---|---|
| 1 | O postAI vira SaaS. A verba de anúncio é sempre do cliente, paga direto à Meta | Dono, 13/12/2026 |
| 2 | Painel de admin com a lista de clientes, como no kina; tipos loja, agência e canal dark | Dono, 13/12/2026 |
| 3 | O usuário atual é do tipo canal dark e continua com o sistema de hoje | Dono, 13/12/2026 |
| 4 | Loja e agência atendidas desde o início das vendas | Dono, 13/12/2026 |
| 5 | IA incluída na mensalidade, com limite de posts | Dono, 13/12/2026 |
| 6 | O resultado que importa para o cliente é conversa no WhatsApp | Dono, 13/12/2026 |
| 7 | Um site só; o cliente entra com e-mail e senha e cola o próprio token do Instagram | Dono, 13/12/2026 |
| 8 | Começar nos planos grátis do Firebase e da Vercel | Dono, 13/12/2026 |
| 9 | Um app da Meta por cliente, criado na conta Meta **dele** (seção 7) | Condição para o item 7 valer sem análise da Meta |
| 10 | Login do painel por e-mail e senha, com o captcha da Cloudflare (Turnstile) | Dono, 13/12/2026 |
| 11 | O admin entra por `/admin`, só com `izoumengames@gmail.com`; o mesmo e-mail também tem senha e entra no painel como cliente canal dark, com tudo liberado | Dono, 13/12/2026 |
| 12 | No `/admin` o login é pelo Google, e não por senha (seção 6.4) | Dono, 13/12/2026 |
| 13 | Na tela o menu se chama "Clientes", e não "Lojas", porque loja é um dos tipos | Dono, 13/12/2026 |
| 14 | Clientes novos só por convite do admin; sem cadastro aberto na estreia | Proposta |
| 15 | O preço é definido depois do piloto, com o uso real | Dono, 13/12/2026 |
| 16 | Refação além do limite: bloquear e avisar. Editar a legenda à mão continua livre | Dono, 13/12/2026 |
| 17 | Não vender para outros canais dark agora | Dono, 13/12/2026 |
| 18 | O painel continua na Vercel grátis, mesmo quando começar a cobrança | Dono, 13/12/2026, ciente do risco da seção 11 |

## 3. O que o kina ensina

| No kina | No postAI |
|---|---|
| `admins/{e-mail}`: lista de admins no banco; quem inclui é um script, nunca uma tela (`lib/admins.ts`, `scripts/admins.mjs`) | Igual |
| `lojas/{id}` com os dados dentro, e `usuariosIndex/{uid}` dizendo em qual loja a pessoa entra | `clientes/{id}`, `marcas/{id}` e `usuarios/{e-mail}`; o e-mail basta como chave, porque só o admin cria contas |
| O tipo da loja define telas e recursos, e o servidor confere (`exigirContexto`) | Igual, com os 3 tipos fixos no código |
| Tela para editar tipos (`/admin/tipos-loja`) | **Não entra.** Três tipos fixos bastam; criar a tela quando houver um quarto |
| "Ver como a loja", só leitura (`modoLeituraActions.ts`, `travaLeitura.ts`) | Igual, mais simples: cookie aceito só para quem é admin |
| Status ativa, em teste, bloqueada e demonstração (`statusLoja.ts`) | Ativo, em teste e bloqueado |
| Cobrança, Mercado Pago e retenção prontos (`lib/cobranca`, `lib/mercadoPago`, `lib/retencao`) | Base para a Etapa 6 |

## 4. Modelo de dados

```text
admins/{e-mail}                  quem entra no /admin (gravado só por script)
clientes/{clienteId}             nome, tipo, status, plano, limites, contato, aceite dos termos, criadoEm
usuarios/{e-mail}                clienteId, papel ('dono' na estreia)
marcas/{marcaId}                 clienteId, nome, raiz?: true
marcas/{marcaId}/itens, temas, agendas, config, custos, custosMes, comentarios, insights…
                                 as mesmas coleções de hoje, com os mesmos campos

itens, temas, agendas, config…   (raiz) a marca `principal`, do canal dark, exatamente onde está hoje
```

- **Sem migração.** A marca `principal` tem `raiz: true` e aponta para as coleções de hoje. Só as marcas novas usam `marcas/{id}/…`.
- **Loja:** uma marca. **Agência:** várias. **Canal dark:** uma, a `principal`.
- **Continuam globais, na raiz:** `catalogoModelos` (preços da IA), a chave do Gemini em `config/chaves`, `entradaWhatsapp`,
  `sistema/processador` e `sistema/contadores`.
- **O número do post é único no sistema todo** (o contador de hoje serve a todas as marcas). Com isso `A 57` no WhatsApp nunca é
  ambíguo, e `imagens/57/…` e `videos/57/…` no R2 nunca colidem. Custo: o cliente vê números que pulam (#57, depois #63).
- **`firestore.rules` continua negando tudo** ao navegador. Só o servidor lê e grava.

## 5. Como separar os clientes sem reescrever o sistema

O banco é acessado em cerca de 40 arquivos, mas quase sempre por duas portas: `dbAdmin()` no painel (88 chamadas) e `db()` no processador.
A separação entra nessas portas, e não em cada consulta.

- **Banco da marca:** um invólucro pequeno em que `collection('itens')` vira `marcas/{id}/itens` e, na `principal`, continua `itens`.
  As funções de `lib/aprovacao.ts`, `lib/gastos.ts`, `lib/autoaprovacao.ts` e `lib/pauta.ts` já recebem o banco por parâmetro e não mudam.
- **Processador:** cada tarefa roda dentro de `comMarca(marca, …)` (`AsyncLocalStorage`, do próprio Node), e `db()` devolve o banco dela.
- **Painel:** `exigirContexto()` resolve e-mail → cliente → marca e devolve o banco; as chamadas a `dbAdmin()` passam a usá-lo.
- **Sem marca definida, dá erro.** Nunca cai na raiz por padrão: um esquecimento vira falha visível, e não dado de cliente no canal dark.

**Pontos que misturariam clientes se ficassem como estão:**

| Onde | Problema | Correção |
|---|---|---|
| `processador/perfil.ts` | Guarda **um** perfil por 60 s: a marca B publicaria com o token da marca A | Cache por marca |
| `processador/tarefas/tiktok.ts` (`acesso`) e `tarefas/email.ts` (`avisouSemChave`, `resumoFeito`) | Estado único na memória | Por marca |
| `marca/logo` e `marca/ref-N` no R2 | A logo de um cliente substituiria a do outro | `marcas/{id}/marca/…` nas marcas novas |
| Chaves de arquivo que o navegador manda (`envios/…`) | Um cliente poderia apontar para o arquivo de outro | Conferir que o envio foi emitido para a marca da sessão |
| `tarefas/backup.ts` | Só copia as coleções da raiz | Incluir `clientes`, `usuarios`, `marcas` e as coleções de cada marca |
| `tarefas/whatsapp.ts` | Só um número pode aprovar | Achar as marcas do número e aceitar o comando só se o post for de uma delas |

### 5.1 Cota grátis do Firestore

Parado, o processador já lê cerca de 14 mil documentos por dia, de 50 mil grátis. Repetir as consultas para cada marca estouraria
a cota por volta do 4º cliente. Por isso:

- O que é procurado o tempo todo (posts a gerar, a publicar, capas) usa **consulta em grupo** (`collectionGroup('itens')`), que lê
  todas as marcas de uma vez. Sem trabalho pendente, custa 1 leitura, com 1 ou com 50 clientes. Exige índices novos em
  `firestore.indexes.json`.
- O que é de cada marca (agenda, comentários, métricas) só roda nas marcas ativas, com intervalo maior.
- O `/admin` mostra uma estimativa de leituras por dia. Meta da Etapa 2: com 10 marcas paradas, ficar abaixo de 25 mil por dia.

### 5.2 Fila justa

O processador faz um post por vez, e cada post leva cerca de 5 minutos. Cinquenta clientes com um post por dia ocupam umas 4 horas.
Não precisa de Redis. A regra é atender a marca que espera há mais tempo, um post por vez, para uma agência com 30 posts na fila não
travar uma loja com 1.

## 6. Telas

### 6.1 Painel de admin (`/admin`)

Endereço próprio, `/admin`, com login próprio (seção 6.4). Só entra quem tem documento em `admins`; na estreia, só
`izoumengames@gmail.com`. No painel, esse e-mail vê também um link "Admin".

```text
Admin · Clientes                                                        [+ Novo cliente]
Todos 4 · Ativos 2 · Em teste 1 · Bloqueados 1             Tipo: [todos v]   [buscar    ]
------------------------------------------------------------------------------------------
Nome             Tipo         Status     Marcas  Posts no mês   IA no mês   Instagram
Meu canal        Canal dark   Ativo      1       sem limite     R$ 31,20    vence em 41 dias
Padaria do Zé    Loja         Em teste   1       5 de 16        R$ 7,90     conectado
Agência Norte    Agência      Ativo      4       38 de 80       R$ 61,40    1 marca sem token
```

(Os números do desenho são exemplos.)

- **Novo cliente:** nome, tipo, e-mail do responsável, WhatsApp, plano e teto de IA. Cria cliente, marca e acesso, e manda
  ao responsável o link para ele definir a senha.
- **Cliente:** editar, trocar o plano, bloquear, marcas, uso e custo do mês, últimos erros, situação do token e histórico de mudanças.
- **Ver como o cliente:** abre o painel dele, só para leitura, com faixa de aviso.
- **Bloqueado:** o cliente entra e vê só o aviso; o processador para de gerar e publicar para ele. Os dados ficam.

### 6.2 O que cada tipo vê

| Tela de hoje | Canal dark | Loja | Agência |
|---|---|---|---|
| Início, Aprovações, Calendário, Ideias e remix, Biblioteca, Resultados, Comentários, Agendas e férias | Sim | Sim | Sim |
| Configurações: Instagram, WhatsApp, Marca, Aprovação e tom | Sim | Sim | Sim, por marca |
| Configurações: YouTube, TikTok, Chaves, Molde do vídeo | Sim | Não | Não |
| Custos (valores da IA em R$) | Sim | Não; vê "posts usados: 5 de 16" | Não; vê o uso por marca |
| Piloto automático, Experimentos | Sim | Não na estreia | Não na estreia |
| Formato Reel só com vídeo da IA (o mais caro) | Sim | Não | Não |
| Marcas (criar, trocar) | Não | Não | **Nova** |
| Aprovação por link, para o cliente da agência | Não | Não | **Nova** |

- A lista fica em `lib/tiposCliente.ts`. O menu esconde, e o **servidor recusa**: toda Server Action confere o tipo, e não só a tela.
- O cliente não vê o custo da IA porque ele revela a margem.

### 6.3 Aprovação por link (agência)

`/aprovar/<link assinado>`: mostra a prévia e a legenda, com "Aprovar" e "Pedir ajuste". Sem login, um post por link, validade de
7 dias, usando a assinatura de `lib/assinatura.ts`. Registra quem, quando e o quê em `aprovacoes`.

### 6.4 Acesso: painel por senha, admin pelo Google

```text
/login                                  /admin
[ e-mail                    ]           [ Entrar com Google ]
[ senha                     ]           só e-mails da coleção `admins`
[ verificação da Cloudflare ]
[ Entrar ]   Esqueci a senha
```

**Uma conta, duas portas.** `izoumengames@gmail.com` já existe no Firebase, pelo Google. Ela ganha uma senha **na mesma conta**, sem duplicar.

| Porta | Como entra | Com `izoumengames@gmail.com` |
|---|---|---|
| `/login` | E-mail e senha + Turnstile | Cliente do tipo canal dark, com tudo liberado |
| `/admin` | Google + documento em `admins` | Administração |

- **Por que o Google no `/admin`:** é a regra do kina. O `/admin` alcança todos os clientes; se a senha do painel vazar, ele continua fechado.
  Quem já entrou pelo Google no `/admin` passa ao painel sem novo login.
- **Onde fica a regra do e-mail:** em `admins/izoumengames@gmail.com`, gravado por `scripts/admins.mjs` e conferido no servidor em toda página e
  ação do `/admin`. O `firestore.rules` continua negando tudo ao navegador, inclusive ao admin: nenhuma tela lê o banco pelo navegador,
  então abrir uma exceção só aumentaria o risco.
- **Senha do dono:** ninguém a digita por ele. Ele recebe um link do Firebase no e-mail e define. Vale o mesmo para cada cliente convidado.
- **Conta nova só pelo `/admin`.** Ligar e-mail e senha no Firebase deixa qualquer pessoa criar conta pela chave pública do site; por isso a
  criação pelo navegador é desligada junto. Conta sem documento em `usuarios` também não entra.
- **Turnstile:** grátis e funciona em `usepostai.vercel.app`, sem domínio próprio. A conferência é no servidor (base: `lib/turnstile.ts` do kina),
  que falha fechado: sem resposta da Cloudflare, ninguém entra por senha.
- **O login por senha passa pelo servidor do postAI** (`/api/sessao/senha`): confere o Turnstile, depois a senha no Firebase, e só então cria a
  sessão. A rota atual `/api/sessao` passa a aceitar só o Google; se aceitasse senha, o captcha seria contornável.
- **Limite:** o Turnstile protege a porta do postAI. O endereço do próprio Firebase continua público, e lá quem freia tentativas é o Google.
- **Esqueci a senha:** mesma resposta para e-mail que existe e que não existe, também com Turnstile.

## 7. Conexão com o Instagram

O cliente cria o app da Meta **na conta Meta dele**, gera o token e cola no postAI. Para a Meta, cada app atende só a conta do próprio
dono, caso em que a [análise não é exigida](https://developers.facebook.com/documentation/instagram-platform/app-review).

- O campo de colar, a criptografia e a renovação automática já existem. O tutorial `/ajuda/instagram` é reescrito para o cliente.
- O postAI confere o token, mostra o perfil encontrado e recusa um perfil que já esteja em outra marca.
- Nunca pedir senha nem a chave secreta do app.
- **Não fazer:** um app só, do postAI, atendendo vários clientes sem análise. A Meta pode remover o app e a conta, e todos cairiam juntos.
- Na estreia, a configuração é feita junto com o cliente, por chamada.
- **Agência:** um app da agência para as contas que ela administra. É uma leitura dos termos, ainda não confirmada com a Meta.
- **Risco que sobra:** com muitos clientes, a Meta pode considerar o postAI uma plataforma e exigir a análise. A saída é o app único,
  com empresa verificada e botão "Conectar Instagram" (Etapa 6).

## 8. Planos, limites e margem

Custos reais medidos em 12/2026: carrossel R$ 1,20; Reel híbrido R$ 2,64. O preço sai **depois do piloto** (decisão 15); os
valores abaixo são só referência, e os limites valem para o piloto.

| Plano | Limite por mês | IA no uso máximo | Com 30% de folga | Preço de referência |
|---|---|---|---|---|
| Loja | 12 posts + 4 Reels, 1 refação por post | R$ 24,96 | R$ 32,45 | R$ 197 |
| Agência, até 5 marcas | O da loja, por marca | R$ 124,80 | R$ 162,24 | R$ 697 |
| Canal dark (dono) | Sem limite de posts; vale o teto de IA de hoje | Como hoje | Como hoje | Não paga |

- **Duas travas:** a quantidade de posts, contada na mesma transação que cria o post, e o teto de IA por marca, que já existe
  (Budget Guard). A segunda protege de refações e de um Reel que saia caro: o #11 custou R$ 6,54.
- **Refação:** passou do limite, o botão fica bloqueado com o aviso, no painel, no WhatsApp e no link de aprovação.
- Uma falha nossa não conta no limite do cliente.

## 9. Etapas

Cada etapa só termina com `npm test`, typecheck e build passando, e com o canal dark conferido igual ao de antes.

### Etapa 0: a conta do dono publicando

O dono gera o token da Meta e aprova um post. **Pronto quando:** um post sai no Instagram, as métricas chegam no dia seguinte e um
comentário aparece no painel. Sem isso, não há como vender nem demonstrar. As Etapas 1 a 3 podem andar em paralelo.

### Etapa 1: acesso

- `/login` com e-mail, senha, Turnstile e "Esqueci a senha" (seção 6.4); troca dos textos que falam em login com Google.
- `scripts/admins.mjs`, `admins/izoumengames@gmail.com` e `/admin` com a guarda; nesta etapa a lista mostra só o cliente do dono.
- `clientes/principal` (canal dark) e `usuarios/izoumengames@gmail.com`.
- Em produção, com OK: ligar e-mail e senha no Firebase, desligar a criação de conta pelo navegador, criar o Turnstile e
  mandar ao dono o link da senha.
- O botão do Google sai do `/login` só depois que o dono entrar com a senha, para ele nunca ficar de fora.

**Pronto quando:** o dono entra em `/login` com a senha e vê o painel de hoje, entra em `/admin` pelo Google, e são recusados: sessão de
senha no `/admin`, outro e-mail no `/admin`, login sem Turnstile e conta criada por fora. Custo: R$ 0.

### Etapa 2: separação por marca (nada muda na tela)

- Banco da marca, `comMarca`, `exigirContexto`, caches por marca, arquivos, backup, WhatsApp e consultas em grupo (seção 5).
- Testes de isolamento com o banco falso que já existe (`scripts/fakeFirestore.mjs`): duas marcas com perfil, token, teto e posts
  próprios; nenhuma tarefa ou ação de uma lê ou grava na outra; sem marca definida, dá erro.

**Pronto quando:** o canal dark funciona igual, sem dado movido, e uma marca de teste gera um post sem tocar na `principal`
(custo: cerca de R$ 1,20, a pedir antes).

### Etapa 3: admin, clientes e tipos

- `/admin` com lista, novo cliente, detalhe, bloqueio e "Ver como o cliente".
- Convite: criar o acesso do cliente e mandar o link da senha.
- `lib/tiposCliente.ts`, com menu e servidor obedecendo ao tipo.

**Pronto quando:** o dono cria uma loja pelo `/admin`, entra com outro e-mail e vê só as telas de loja; chamar à mão uma ação proibida é recusado.

### Etapa 4: a loja usando sozinha

- Primeiro acesso em passos: aceitar os termos, marca (logo, tom, sobre o negócio), Instagram, primeiro post.
- Limites do plano e a tela de uso.
- Link do WhatsApp da marca para a bio, com contagem de cliques, por uma rota nova no Worker.
- Termos e privacidade reescritos (o texto atual diz "ferramenta de uso próprio"), com o aceite gravado: versão, data e e-mail.

**Pronto quando:** uma loja convidada vai do login ao post publicado com ajuda só na parte da Meta. Começa o piloto, gratuito.

### Etapa 5: agência

Tela Marcas, troca de marca no topo, uso por marca e aprovação por link.
**Pronto quando:** uma agência opera duas marcas, e o cliente dela aprova um post pelo link. **Aqui abrem as vendas**, com Pix manual,
depois de o dono definir o preço com os números do piloto.

### Etapa 6: vender sem trabalho manual

Assinatura automática (base: `lib/mercadoPago` e `lib/cobranca` do kina), bloqueio por atraso, app único da Meta com análise e empresa
verificada, cadastro aberto.

### Etapa 7: conversas

Comentário vira DM ("comente QUERO"), com link do WhatsApp por post, e o Direct dentro do painel. É o que permite saber **qual post**
trouxe a conversa: link na legenda do Instagram não é clicável, então antes disso só existe a contagem do link da bio.

### Etapa 8: anúncios

Impulsionar post e campanha com destino no WhatsApp, pagos pelo cliente direto à Meta, num plano mais caro. Antes de construir, testar
o conector oficial de anúncios da Meta para IA. O valor mostrado inclui os cerca de 12,15% de imposto.

## 10. O que acontece com o plano antigo

| Destino | Itens |
|---|---|
| Entra aqui | 1.1 multiconta, 1.2 papéis (só o dono e a aprovação por link), 1.3 conexões (no `/admin`), 1.4 links (só WhatsApp) |
| Depois das vendas, se pedirem | 2.1, 2.2, 2.12 e 2.13 (anúncios), 3.1 e 3.2 (conversas), 3.4 Stories, 3.9 relatórios com a marca da agência, 2.7 CRM |
| Melhorias para todos os tipos | 4.1 edição por instrução, 4.4 métricas em marcos fixos, 4.5 previsão de gasto, 4.6 teste de restauração do backup |
| Fora | 0.3 Redis/BullMQ, 0.5 banco analítico, 2.11 LinkedIn, 3.5 monitoramento amplo, 3.7 busca de criadores |

## 11. Riscos

| Risco | O que fazer |
|---|---|
| Dado ou token de um cliente aparecer em outro | Separação na porta do banco, erro quando falta a marca, testes de isolamento obrigatórios em toda tarefa nova |
| A mudança quebrar o canal dark | Dados na raiz sem migração; Etapa 2 sem mudança de tela; testes de hoje como rede de segurança |
| Robôs e tentativa de adivinhar senha no login aberto | Turnstile no servidor, criação de conta fechada, `/admin` fora do alcance da senha |
| Meta exigir análise | Um app por cliente; Etapa 6 prepara o app único |
| Vercel grátis não permite [uso comercial](https://vercel.com/legal/terms), pode remover o site sem aviso e usar o conteúdo para treinar IA | Aceito pelo dono (decisão 18). Geração e publicação rodam na VM e não param; param o painel e a aprovação por link, e a do WhatsApp segue. Saídas se acontecer: Vercel Pro (US$ 20 por mês) ou painel na VM |
| Cota do Firestore | Consultas em grupo e estimativa no `/admin`; depois, plano pago por uso (travou em 10/12 no limite de 5 projetos da conta) |
| Número do WhatsApp bloqueado (a Evolution não é oficial) | Só avisos e aprovação, sem mensagens em massa; a aprovação também existe no painel |
| VM pequena (7,6 GB, dividida com o cotemais) | O limite de 2 GB do container continua; medir na Etapa 4 |
| LGPD: passamos a guardar dados de terceiros | Termos, privacidade, aceite registrado e exclusão completa quando o cliente sai (os backups vencem em 14 dias) |

## 12. O que muda nas regras do projeto

Quando a Etapa 2 começar, o `CLAUDE.md` precisa trocar "automação de 1 perfil" por "vários clientes, com o canal dark do dono na raiz",
e ganhar a regra: **todo acesso ao banco passa pela marca**. As outras regras continuam: nada pesado na Vercel, nada que gaste sem
perguntar, containers do cotemais intocados e deploy do painel só quando o dono mandar. Os clientes só acessam depois desse deploy.

## 13. O que ainda está aberto

1. **Preço:** definido pelo dono depois do piloto e antes de abrir as vendas, na Etapa 5.
2. **Token da Meta do dono** (Etapa 0): sem ele, o postAI não publica no Instagram.
3. **Publicar o painel na Vercel:** quando o dono mandar. Sem isso, os clientes não entram.
4. **OK do dono para a Etapa 1**, que mexe em produção (Firebase e Cloudflare).
