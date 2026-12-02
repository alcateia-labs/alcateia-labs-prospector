import { buildContainer } from '../container.js';

const container = buildContainer();
if (!container.discoverLeadsUseCase) {
  console.log('GOOGLE_PLACES_API_KEY não configurada: modo lista manual, nada a buscar.');
} else {
  const outcome = await container.discoverLeadsUseCase.execute();
  console.log(JSON.stringify(outcome, null, 2));
}

