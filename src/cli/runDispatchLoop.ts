/**
 * Runner local: cada dev deixa rodando na própria máquina durante o expediente.
 *
 *   npm run dispatch:loop
 *
 * Todas as máquinas usam o mesmo número e o mesmo Supabase. O banco decide quem
 * envia a cada rodada (trava + cooldown) e conta as mensagens do dia; quando a
 * meta é atingida, o Discord recebe um único aviso e todas as máquinas param.
 */
import { buildContainer } from '../container.js';
import { getZonedParts } from '../domain/services/warmupPolicy.js';

const POLL_INTERVAL_MS = Number(process.env.DISPATCH_POLL_INTERVAL_MS ?? 60_000);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function log(message: string, extra?: unknown): void {
  const stamp = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  console.log(`[${stamp}] ${message}`, extra === undefined ? '' : JSON.stringify(extra));
}

const container = buildContainer();

for (;;) {
  const outcome = await container.dispatchNextLeadUseCase.execute();

  if (outcome.status === 'SENT') {
    log(
      `Enviado para ${outcome.businessName} (${outcome.sentTodayCount}/${outcome.dailyLimit} hoje).`,
    );
    if (outcome.sentTodayCount >= outcome.dailyLimit) {
      log('Meta do dia atingida. Encerrando.');
      break;
    }
  } else if (outcome.status === 'QUEUE_EMPTY') {
    log('Fila de leads vazia. Encerrando.', outcome);
    break;
  } else if (outcome.status === 'NO_SENDER_PROFILE') {
    log('Número remetente inativo ou não cadastrado. Encerrando.');
    break;
  } else if (outcome.reason === 'DAILY_CAP_REACHED') {
    log(`Meta do dia já atingida (${outcome.dailyLimit}). Encerrando.`);
    break;
  } else if (outcome.reason === 'SENDER_INACTIVE') {
    log('Número remetente desativado no Supabase. Encerrando.');
    break;
  } else if (outcome.reason === 'OUTSIDE_BUSINESS_HOURS') {
    const { minutesOfDay } = getZonedParts(new Date(), container.env.TIMEZONE);
    if (minutesOfDay >= 12 * 60) {
      log('Fora do horário comercial. Encerrando até o próximo expediente.');
      break;
    }
    log('Antes do horário comercial. Aguardando...');
  }

  await sleep(POLL_INTERVAL_MS);
}
