# Alcateia Labs — Prospector (Motor Automatizado B2B)

## Visão Geral
Repositório dedicado ao motor backend de prospecção ativa da **Alcateia Labs** (`alcateialabs.com.br`), responsável por mapear empresas em todo o Brasil via Google Maps que ainda não possuem site próprio (ou utilizam apenas Instagram/Linktree), realizar o primeiro contato consultivo e humanizado no WhatsApp e notificar imediatamente a equipe humana no Discord quando o lead responde.

---

## Funcionalidades Implementadas
1. **Descoberta Parametrizável em Todo o Brasil (`src/application/use-cases/discoverLeadsUseCase.ts`, `src/infrastructure/google/googlePlacesProvider.ts`):** Varredura rotativa baseada na tabela `search_targets` (nicho, cidade, UF, mínimo de avaliações e nota máxima), paginação automática via `next_page_token` e deduplicação dupla por `place_id` e `phone_e164`.
2. **Qualificação e Lead Scoring (`src/domain/services/websiteClassifier.ts`, `src/domain/services/leadScorer.ts`, `src/domain/services/phoneNormalizer.ts`):** Normalização de telefones brasileiros E.164 (incluindo compatibilidade com variações de 8 e 9 dígitos em JIDs do WhatsApp), descarte de 0800/empresas fechadas/sites HTTPS prontos e priorização automática (`0..100`) de negócios ativos sem site (`NO_WEBSITE`), com link apenas para redes sociais/agregadores (`SOCIAL_LINK_ONLY`) ou HTTP inseguro (`INSECURE_HTTP`).
3. **Blindagem Anti-Banimento e Rampa de Aquecimento (`src/domain/services/warmupPolicy.ts`, `src/application/use-cases/dispatchNextLeadUseCase.ts`):** Remetente parametrizável (`WHATSAPP_SENDER_PHONE`, padrão inicial `+554195235132`) com auto-provisionamento em `sender_profiles`, teto diário progressivo para chips recém-abertos (`4` -> `8` -> `12` -> `18` envios/dia), trava estrita de horário comercial (`America/Sao_Paulo`), *cooldown* randômico de `8 a 18 minutos`, verificação prévia de conta WhatsApp (`check-exists`), simulação de digitação humana e sanitização que proíbe URLs na 1ª mensagem fria.
4. **Abertura Consultiva com IA + Fallback Determinístico (`src/infrastructure/ai/geminiMessageComposer.ts`):** Geração da 1ª mensagem personalizada via **Gemini 2.5 Flash** citando dados reais da empresa no Google Maps, com *fallback* automático para variações humanas caso a cota gratuita oscile.
5. **Webhook de Resposta, Detecção de Opt-Out e Handoff Humano (`src/application/use-cases/handleIncomingReplyUseCase.ts`, `src/infrastructure/notification/discordNotifier.ts`):** Ao receber resposta no WAHA (`/api/webhooks/whatsapp`), diferencia pedidos de descadastro (`OPTED_OUT`) de respostas comerciais (`REPLIED`), trava qualquer novo envio automático para aquele lead e dispara notificação rica num **webhook do Discord** com ficha completa e link direto `wa.me` para continuidade manual.

---

## Decisões Técnicas Relevantes
- **Repositório Dedicado & Independente do Site Institucional:** Separado do repositório `alcateia-labs-site` para permitir ciclos de deploy, variáveis de ambiente sensíveis (`service_role`, tokens de API/WhatsApp) e versionamento totalmente isolados do frontend estático.
- **Clean Architecture (Ports & Adapters) em Node.js + TypeScript Estrito:** Domínio e casos de uso 100% desacoplados de provedores externos, facilitando troca futura de gateway de WhatsApp, modelo de IA ou canal de notificação sem alterar regras de negócio.
- **Arquitetura de Disparo "Stateless Tick" (Vercel + Supabase + Cron Externo):** Como funções Serverless possuem timeout curto e o plano gratuito da Vercel limita crons nativos a 1x/dia, o estado de *cooldown* (`next_allowed_send_at`) e contagem diária ficam persistidos no **Supabase (PostgreSQL Free Tier)**. O endpoint `/api/cron/dispatch-tick` processa no máximo 1 lead por invocação em poucos segundos, podendo ser acionado a cada 5 minutos via agendador gratuito (`cron-job.org`).
- **Gateway WhatsApp Leve (`WAHA Core` com Engine `NOWEB`):** Escolhido em vez de containers baseados em Chromium pesado por consumir ~120 MB de RAM em servidor gratuito, ter custo zero por mensagem e suportar webhooks em tempo real (incluindo resolução de `@lid` via `SenderAlt`).
- **Proteção de Integridade em Re-buscas (`ignoreDuplicates` + Filtro de Telefones):** No `SupabaseLeadRepository`, novas varreduras no Google nunca sobrescrevem o status de empresas já contatadas (`CONTACTED`, `REPLIED`, `OPTED_OUT`, `CONVERTED`).
- **Cobertura Total de Testes Unitários (`Vitest`):** Todos os serviços de domínio, casos de uso, adaptadores externos, container de injeção de dependência e rotas HTTP possuem testes unitários dedicados (`*.spec.ts`).

