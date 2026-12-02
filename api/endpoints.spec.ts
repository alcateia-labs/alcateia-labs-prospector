import { describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createDiscoverHandler } from './cron/discover.js';
import { createDispatchTickHandler } from './cron/dispatch-tick.js';
import { createWhatsAppWebhookHandler } from './webhooks/whatsapp.js';
import type { ProspectorContainer } from '../src/container.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    payload: null as unknown,
    status: vi.fn().mockImplementation((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn().mockImplementation((data: unknown) => {
      res.payload = data;
      return res;
    }),
  };
  return res;
}

function createFakeContainer(): ProspectorContainer {
  return {
    env: {
      CRON_SECRET: 'cron-secret-token-12345',
      WEBHOOK_SECRET: 'webhook-secret-token-12345',
    } as ProspectorContainer['env'],
    discoverLeadsUseCase: {
      execute: vi.fn().mockResolvedValue({ status: 'NO_ACTIVE_TARGETS' }),
    } as unknown as ProspectorContainer['discoverLeadsUseCase'],
    dispatchNextLeadUseCase: {
      execute: vi.fn().mockResolvedValue({ status: 'QUEUE_EMPTY', skippedInvalidNumbers: 0 }),
    } as unknown as ProspectorContainer['dispatchNextLeadUseCase'],
    handleIncomingReplyUseCase: {
      execute: vi.fn().mockResolvedValue({
        status: 'NOTIFIED_HUMAN',
        leadId: 'lead-1',
        businessName: 'Odonto Max',
      }),
    } as unknown as ProspectorContainer['handleIncomingReplyUseCase'],
  };
}

describe('Vercel Serverless API Handlers', () => {
  it('blocks unauthorized cron calls with 401 and executes authorized discover calls', async () => {
    const container = createFakeContainer();
    const handler = createDiscoverHandler(() => container);

    const res401 = createMockRes();
    await handler(
      { method: 'POST', headers: {} } as unknown as VercelRequest,
      res401 as unknown as VercelResponse,
    );
    expect(res401.statusCode).toBe(401);

    const res200 = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer cron-secret-token-12345' },
      } as unknown as VercelRequest,
      res200 as unknown as VercelResponse,
    );
    expect(res200.statusCode).toBe(200);
    expect(res200.payload).toEqual({
      ok: true,
      result: { status: 'NO_ACTIVE_TARGETS' },
    });
  });

  it('skips discover with 200 when Google Places is not configured (manual list mode)', async () => {
    const container = { ...createFakeContainer(), discoverLeadsUseCase: null };
    const handler = createDiscoverHandler(() => container);

    const res = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer cron-secret-token-12345' },
      } as unknown as VercelRequest,
      res as unknown as VercelResponse,
    );
    expect(res.statusCode).toBe(200);
    expect(res.payload).toMatchObject({ ok: true, skipped: true });
  });

  it('executes dispatch-tick handler when authorized via query secret', async () => {
    const container = createFakeContainer();
    const handler = createDispatchTickHandler(() => container);
    const res = createMockRes();

    await handler(
      {
        method: 'GET',
        headers: {},
        query: { secret: 'cron-secret-token-12345' },
      } as unknown as VercelRequest,
      res as unknown as VercelResponse,
    );

    expect(res.statusCode).toBe(200);
    expect(res.payload).toEqual({
      ok: true,
      result: { status: 'QUEUE_EMPTY', skippedInvalidNumbers: 0 },
    });
  });

  it('processes WAHA incoming message webhook and rejects GET requests', async () => {
    const container = createFakeContainer();
    const handler = createWhatsAppWebhookHandler(() => container);

    const res405 = createMockRes();
    await handler(
      { method: 'GET', headers: {} } as unknown as VercelRequest,
      res405 as unknown as VercelResponse,
    );
    expect(res405.statusCode).toBe(405);

    const res200 = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: {},
        query: { secret: 'webhook-secret-token-12345' },
        body: {
          event: 'message',
          payload: {
            from: '5541998887766@c.us',
            fromMe: false,
            body: 'Quero saber mais!',
          },
        },
      } as unknown as VercelRequest,
      res200 as unknown as VercelResponse,
    );

    expect(res200.statusCode).toBe(200);
    expect(res200.payload).toEqual({
      ok: true,
      result: {
        status: 'NOTIFIED_HUMAN',
        leadId: 'lead-1',
        businessName: 'Odonto Max',
      },
    });
  });
});

