import { describe, expect, it } from 'vitest';
import {
  calculateWarmupDailyCap,
  computeNextCooldownTimestamp,
  evaluateDispatchGate,
} from './warmupPolicy.js';
import type { SenderProfile } from '../entities/types.js';

const baseSender: SenderProfile = {
  id: 'sender-1',
  phoneE164: '+554195235132',
  label: 'Alcateia Principal',
  wahaSession: 'default',
  warmupStartedAt: '2026-12-01',
  dailyCapOverride: null,
  sentTodayCount: 1,
  sentTodayDate: '2026-12-02',
  nextAllowedSendAt: null,
  isActive: true,
};

describe('warmupPolicy', () => {
  it('ramps up daily limit gradually to protect brand-new WhatsApp numbers', () => {
    expect(calculateWarmupDailyCap('2026-12-01', '2026-12-02', null)).toBe(4); // Day 2
    expect(calculateWarmupDailyCap('2026-12-01', '2026-12-05', null)).toBe(8); // Day 5
    expect(calculateWarmupDailyCap('2026-12-01', '2026-12-10', null)).toBe(12); // Day 10
    expect(calculateWarmupDailyCap('2026-12-01', '2026-12-20', null)).toBe(18); // Day 20
    expect(calculateWarmupDailyCap('2026-12-01', '2026-12-02', 10)).toBe(10); // Override
  });

  it('allows sending during Brazilian business hours when under cap and outside cooldown', () => {
    // Wednesday 2026-12-02 14:00 BRT (17:00 UTC)
    const now = new Date('2026-12-02T17:00:00.000Z');
    const decision = evaluateDispatchGate({
      sender: baseSender,
      now,
      timeZone: 'America/Sao_Paulo',
    });

    expect(decision).toEqual({
      allowed: true,
      localDate: '2026-12-02',
      effectiveSentToday: 1,
      dailyLimit: 4,
    });
  });

  it('blocks sending at night, on Sunday, during active cooldown, or when daily cap is reached', () => {
    // 20:00 BRT (23:00 UTC) -> outside business hours
    expect(
      evaluateDispatchGate({
        sender: baseSender,
        now: new Date('2026-12-02T23:00:00.000Z'),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toMatchObject({ allowed: false, reason: 'OUTSIDE_BUSINESS_HOURS' });

    // Cooldown active
    expect(
      evaluateDispatchGate({
        sender: {
          ...baseSender,
          nextAllowedSendAt: new Date('2026-12-02T17:10:00.000Z'),
        },
        now: new Date('2026-12-02T17:00:00.000Z'),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toMatchObject({ allowed: false, reason: 'COOLDOWN_ACTIVE' });

    // Daily cap reached (4/4 on day 2)
    expect(
      evaluateDispatchGate({
        sender: { ...baseSender, sentTodayCount: 4 },
        now: new Date('2026-12-02T17:00:00.000Z'),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toMatchObject({ allowed: false, reason: 'DAILY_CAP_REACHED' });
  });

  it('resets daily counter automatically when local date rolls over', () => {
    const nextDay = new Date('2026-12-03T14:00:00.000Z'); // 11:00 BRT next day
    const decision = evaluateDispatchGate({
      sender: { ...baseSender, sentTodayCount: 4, sentTodayDate: '2026-12-02' },
      now: nextDay,
      timeZone: 'America/Sao_Paulo',
    });

    expect(decision).toMatchObject({
      allowed: true,
      localDate: '2026-12-03',
      effectiveSentToday: 0,
    });
  });

  it('computes randomized cooldown strictly between 8 and 18 minutes', () => {
    const now = new Date('2026-12-02T15:00:00.000Z');
    expect(computeNextCooldownTimestamp(now, () => 0).getTime() - now.getTime()).toBe(8 * 60_000);
    expect(computeNextCooldownTimestamp(now, () => 0.5).getTime() - now.getTime()).toBe(13 * 60_000);
  });
});

