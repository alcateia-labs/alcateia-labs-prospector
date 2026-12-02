import { buildContainer } from '../container.js';

const container = buildContainer();
const outcome = await container.dispatchNextLeadUseCase.execute();
console.log(JSON.stringify(outcome, null, 2));

