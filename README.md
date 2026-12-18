# Alcateia Prospector — Motor Automatizado de Prospecção B2B

Motor backend da **Alcateia Labs** para descoberta parametrizada de empresas em todo o Brasil no Google Maps, qualificação automática de presença digital (`NO_WEBSITE`, `SOCIAL_LINK_ONLY`, `INSECURE_HTTP`), disparo humanizado no WhatsApp com rampa anti-banimento e *handoff* imediato no Discord para atendimento manual.

---

## 1. Passo a Passo de Implantação (Custo R$ 0/mês)

### Passo 1 — Banco de Dados (Supabase Free Tier)
1. Crie um projeto gratuito no **Supabase**.
2. Abra o **SQL Editor** e execute o arquivo [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql).
3. Na tabela `search_targets` (pelo próprio Table Editor visual do Supabase), adicione ou edite à vontade os nichos e cidades do Brasil que deseja prospectar.
4. Copie `Project URL` (`SUPABASE_URL`) e a chave `service_role` (`SUPABASE_SERVICE_ROLE_KEY`).

### Passo 2 — Chaves Gratuitas (Google Places + Gemini + Discord)
- **Google Places API (New) — opcional:** sem `GOOGLE_PLACES_API_KEY` a busca automática fica desligada (`/api/cron/discover` responde `skipped`) e os leads entram à mão: rode `supabase/migrations/002_manual_leads.sql` e cadastre em **Table Editor → leads** só `business_name`, `niche`, `city`, `state` e `phone_e164` (`+55DDDNUMERO`). Com a chave, ative a **Places API (New)** no Google Cloud (exige conta de faturamento).
- **Gemini 2.5 Flash:** Gere uma chave gratuita no Google AI Studio (`GEMINI_API_KEY`). Caso fique sem chave ou atinja limite, o sistema usa automaticamente templates humanos variados de *fallback*.
- **Webhook do Discord (Alerta de Resposta):** No canal do Discord que vai receber os alertas, abra **Editar canal → Integrações → Webhooks → Novo webhook**, copie a URL e use como `DISCORD_WEBHOOK_URL`.

### Passo 3 — Subir o WAHA no Servidor Gratuito (QR Code do WhatsApp)
1. No seu servidor gratuito com Docker, copie [`docker/docker-compose.waha.yml`](./docker/docker-compose.waha.yml).
2. Exporte `WAHA_API_KEY`, `VERCEL_PROSPECTOR_URL` e `WEBHOOK_SECRET` e rode:
   ```bash
   docker compose -f docker-compose.waha.yml up -d
   ```
3. Acesse o painel do WAHA (`/dashboard`), inicie a sessão `default` e escaneie o QR Code com o WhatsApp **`+55 41 9523-5132`** (ou outro chip futuro).

### Passo 4 — Deploy Serverless na Vercel + Agendamento Gratuito
1. Importe este repositório (`alcateia-labs-prospector`) diretamente na **Vercel** (Root Directory padrão `.`).
2. Cadastre todas as variáveis do [`.env.example`](./.env.example) nas Environment Variables da Vercel.
3. No serviço gratuito **cron-job.org**, crie 2 agendamentos apontando para sua URL da Vercel com o header `Authorization: Bearer <SEU_CRON_SECRET>`:
   - **Coleta de Leads (`POST /api/cron/discover`):** 2x a 4x por dia (ex: `08:30` e `13:30`).
   - **Tick de Disparo (`POST /api/cron/dispatch-tick`):** A cada **5 minutos** das `09h` às `18h` (`*/5 9-18 * * 1-6`). O próprio banco controla o *cooldown* aleatório de `8 a 18 min` e o teto diário da rampa de aquecimento!

---

## 2. Como Trocar o Número de WhatsApp se Necessário
O número remetente **não está fixo no código**:
1. Altere `WHATSAPP_SENDER_PHONE=+55419XXXXXXXX` nas variáveis de ambiente da Vercel.
2. Escaneie o QR Code do novo chip no WAHA.
3. Na primeira execução, o repositório cria automaticamente o novo registro em `sender_profiles` iniciando do **Dia 1 da rampa de aquecimento** (`4 msgs/dia` nos primeiros 3 dias -> até `18 msgs/dia` após 15 dias).

---

## 3. Vários Devs, Um Número: Meta Diária e Alerta no Discord
Cada dev pode rodar o disparo na própria máquina com o **mesmo número** e o **mesmo Supabase**:

1. Rode uma vez [`supabase/migrations/003_daily_goal_and_shared_dispatch.sql`](./supabase/migrations/003_daily_goal_and_shared_dispatch.sql) no SQL Editor do Supabase.
2. Em cada máquina (Node 20 ou mais), crie o `.env` na raiz a partir do `.env.example`, com as mesmas chaves, e rode `npm run dispatch:loop` durante o expediente. Os scripts locais já leem o `.env` sozinhos.

O Supabase é quem decide: uma trava curta garante que só uma máquina envia por vez, o cooldown de 8 a 18 min vale para o número (não para a máquina) e `sender_profiles.sent_today_count` soma os envios de todas as máquinas. Quando o total do dia chega na meta (rampa de aquecimento, ou `daily_cap_override` se preenchido), o canal do Discord recebe **um único aviso** e todas as máquinas param até o dia seguinte.

---

## 4. Comandos Úteis de Desenvolvimento

```bash
npm test          # Executa toda a suíte de testes unitários (Vitest)
npm run build     # Valida tipagem estrita TypeScript (tsc --noEmit)
npm run dispatch:loop  # Runner local: dispara durante o expediente até a meta do dia
npm run dry-run   # Simula qualificação, rampa anti-ban e geração de mensagens localmente
```

