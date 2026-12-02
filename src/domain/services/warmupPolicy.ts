import type { SenderProfile } from '../entities/types.js';

export type DispatchGateDecision =
  | {
      allowed: true;
      localDate: string;
      effectiveSentToday: number;
      dailyLimit: number;
    }
  | {
      allowed: false;
      reason:
        | 'OUTSIDE_BUSINESS_HOURS'
        | 'COOLDOWN_ACTIVE'
        | 'DAILY_CAP_REACHED'
        | 'SENDER_INACTIVE';
      dailyLimit: number;
    };

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedParts(date: Date, timeZone: string): {
  localDate: string;
  weekday: number;
  minutesOfDay: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  const year = get('year');
  const month = get('month');
  const day = get('day');
  const weekdayStr = get('weekday');
  const hour = Number(get('hour'));
  const minute = Number(get('minute'));

  return {
    localDate: `${year}-${month}-${day}`,
    weekday: WEEKDAY_MAP[weekdayStr] ?? 0,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Calculates safe daily message limit based on how many days the WhatsApp chip
 * has been warming up (critical to protect newly registered numbers on Meta).
 */
export function calculateWarmupDailyCap(
  warmupStartedAt: string,
  currentLocalDate: string,
  overrideCap: number | null,
): number {
  if (overrideCap !== null) {
    return overrideCap;
  }

  const startMs = Date.parse(`${warmupStartedAt}T00:00:00Z`);
  const nowMs = Date.parse(`${currentLocalDate}T00:00:00Z`);
  const elapsedDays = Math.max(1, Math.floor((nowMs - startMs) / 86_400_000) + 1);

  if (elapsedDays <= 3) return 4;
  if (elapsedDays <= 7) return 8;
  if (elapsedDays <= 14) return 12;
  return 18;
}

export function evaluateDispatchGate(params: {
  sender: SenderProfile;
  now: Date;
  timeZone: string;
}): DispatchGateDecision {
  const { sender, now, timeZone } = params;
  const { localDate, weekday, minutesOfDay } = getZonedParts(now, timeZone);

  const dailyLimit = calculateWarmupDailyCap(
    sender.warmupStartedAt,
    localDate,
    sender.dailyCapOverride,
  );

  if (!sender.isActive) {
    return { allowed: false, reason: 'SENDER_INACTIVE', dailyLimit };
  }

  // Sunday = blocked; Mon-Fri = 09:00..17:30; Sat = 09:00..12:30
  const isWeekdayWindow =
    weekday >= 1 && weekday <= 5 && minutesOfDay >= 9 * 60 && minutesOfDay <= 17 * 60 + 30;
  const isSaturdayWindow =
    weekday === 6 && minutesOfDay >= 9 * 60 && minutesOfDay <= 12 * 60 + 30;

  if (!isWeekdayWindow && !isSaturdayWindow) {
    return { allowed: false, reason: 'OUTSIDE_BUSINESS_HOURS', dailyLimit };
  }

  if (sender.nextAllowedSendAt && now.getTime() < sender.nextAllowedSendAt.getTime()) {
    return { allowed: false, reason: 'COOLDOWN_ACTIVE', dailyLimit };
  }

  const effectiveSentToday = sender.sentTodayDate === localDate ? sender.sentTodayCount : 0;

  if (effectiveSentToday >= dailyLimit) {
    return { allowed: false, reason: 'DAILY_CAP_REACHED', dailyLimit };
  }

  return {
    allowed: true,
    localDate,
    effectiveSentToday,
    dailyLimit,
  };
}

/**
 * Generates randomized human cooldown between 8 and 18 minutes.
 */
export function computeNextCooldownTimestamp(now: Date, randomFn: () => number = Math.random): Date {
  const minMs = 8 * 60 * 1000;
  const maxMs = 18 * 60 * 1000;
  const jitterMs = Math.floor(minMs + randomFn() * (maxMs - minMs));
  return new Date(now.getTime() + jitterMs);
}

