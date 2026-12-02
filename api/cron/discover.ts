import type { VercelRequest, VercelResponse } from '@vercel/node';
import { buildContainer, type ProspectorContainer } from '../../src/container.js';
import { isAuthorizedSecret } from '../../src/infrastructure/http/authGuard.js';

export function createDiscoverHandler(
  containerFactory: () => ProspectorContainer = () => buildContainer(),
) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return;
    }

    try {
      const container = containerFactory();
      if (!isAuthorizedSecret(req, container.env.CRON_SECRET, 'x-cron-secret')) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
      }

      if (!container.discoverLeadsUseCase) {
        res.status(200).json({
          ok: true,
          skipped: true,
          reason: 'GOOGLE_PLACES_API_KEY não configurada: modo lista manual (cadastre leads em public.leads).',
        });
        return;
      }

      const result = await container.discoverLeadsUseCase.execute();
      res.status(200).json({ ok: true, result });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Internal error';
      res.status(500).json({ ok: false, error: message });
    }
  };
}

export default createDiscoverHandler();

