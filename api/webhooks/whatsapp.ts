import type { VercelRequest, VercelResponse } from '@vercel/node';
import { buildContainer, type ProspectorContainer } from '../../src/container.js';
import { isAuthorizedSecret } from '../../src/infrastructure/http/authGuard.js';
import { parseWahaWebhookPayload } from '../../src/infrastructure/http/wahaWebhookParser.js';

export function createWhatsAppWebhookHandler(
  containerFactory: () => ProspectorContainer = () => buildContainer(),
) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return;
    }

    try {
      const container = containerFactory();
      if (!isAuthorizedSecret(req, container.env.WEBHOOK_SECRET, 'x-webhook-secret')) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
      }

      const incoming = parseWahaWebhookPayload(req.body);
      if (!incoming) {
        res.status(200).json({ ok: true, status: 'EVENT_IGNORED' });
        return;
      }

      const result = await container.handleIncomingReplyUseCase.execute(incoming);
      res.status(200).json({ ok: true, result });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Internal error';
      res.status(500).json({ ok: false, error: message });
    }
  };
}

export default createWhatsAppWebhookHandler();

