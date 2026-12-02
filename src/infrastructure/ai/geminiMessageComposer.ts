import type { Lead } from '../../domain/entities/types.js';
import type { MessageComposerPort } from '../../domain/ports/ports.js';

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

export function buildFallbackHumanMessage(params: {
  lead: Lead;
  senderPersonName: string;
  studioName: string;
  variantSeed?: number;
}): string {
  const { lead, senderPersonName, studioName } = params;
  const seed = params.variantSeed ?? lead.businessName.length + lead.reviewCount;

  const presenceObservation =
    lead.digitalPresence === 'SOCIAL_LINK_ONLY'
      ? `vocês já têm ${lead.reviewCount} avaliações no Google aí em ${lead.city}, mas o link do perfil ainda aponta só pra rede social em vez de um site próprio`
      : lead.digitalPresence === 'INSECURE_HTTP'
        ? `o perfil de vocês aí em ${lead.city} já soma ${lead.reviewCount} avaliações no Google, mas o site atual está abrindo sem o cadeado seguro no celular`
        : `vocês já contam com ${lead.reviewCount} avaliações no Google aí em ${lead.city}, mas ainda estão sem um site próprio pra receber quem pesquisa pelo serviço`;

  const templates = [
    `Oi, pessoal da ${lead.businessName}! Tudo bem? Aqui é o ${senderPersonName}, da ${studioName}. Pesquisando a área de ${lead.niche.toLowerCase()} hoje, vi que ${presenceObservation}. Posso te mandar por aqui uma ideia rápida de como ficaria uma página de vocês, sem compromisso?`,
    `Olá, equipe da ${lead.businessName}, tudo joia? Me chamo ${senderPersonName}, sou da ${studioName}. Estava olhando o segmento de ${lead.niche.toLowerCase()} e notei que ${presenceObservation}. Tudo bem se eu te mostrar um rascunho rápido de como podemos estruturar isso pra vocês?`,
    `Bom dia, pessoal da ${lead.businessName}! Aqui é o ${senderPersonName}, da ${studioName}. Notei pelo Google que ${presenceObservation}. Se fizer sentido pra vocês, posso montar uma prévia sob medida pra avaliarem sem custo — posso enviar por aqui?`,
  ];

  return templates[seed % templates.length]!;
}

export class GeminiMessageComposer implements MessageComposerPort {
  constructor(
    private readonly options: {
      apiKey?: string | undefined;
      model?: string | undefined;
    },
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async composeFirstOutreach(params: {
    lead: Lead;
    senderPersonName: string;
    studioName: string;
  }): Promise<string> {
    const apiKey = this.options.apiKey?.trim();
    const model = this.options.model ?? 'gemini-2.5-flash';

    if (!apiKey) {
      return buildFallbackHumanMessage(params);
    }

    const { lead, senderPersonName, studioName } = params;
    const presenceContext =
      lead.digitalPresence === 'SOCIAL_LINK_ONLY'
        ? 'usa apenas link de Instagram/Linktree no lugar de site próprio'
        : lead.digitalPresence === 'INSECURE_HTTP'
          ? 'tem um site antigo sem cadeado HTTPS seguro'
          : 'não possui site cadastrado no perfil do Google';

    const prompt = [
      'Você redige a PRIMEIRA mensagem de WhatsApp de prospecção consultiva e humana no Brasil.',
      `Remetente: ${senderPersonName}, do estúdio de engenharia e design ${studioName}.`,
      `Empresa prospectada: "${lead.businessName}" | Segmento: "${lead.niche}" | Cidade: "${lead.city}/${lead.state}".`,
      `Dados reais no Google Maps: ${lead.reviewCount} avaliações${lead.rating ? ` (nota ${lead.rating})` : ''}, e hoje ${presenceContext}.`,
      'Regras estritas:',
      '1. Escreva APENAS o texto final da mensagem (2 a 3 frases curtas, máximo de 320 caracteres).',
      '2. Tom 100% humano, educado, direto, sem parecer robô nem telemarketing.',
      '3. NUNCA inclua links/URLs, NUNCA fale preços na 1ª mensagem e use no máximo 1 emoji discreto (ou nenhum).',
      '4. Termine com uma pergunta leve pedindo permissão para enviar uma ideia/prévia rápida sem compromisso.',
    ].join('\n');

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.75,
            maxOutputTokens: 180,
          },
        }),
      });

      if (!response.ok) {
        return buildFallbackHumanMessage(params);
      }

      const data = (await response.json()) as GeminiGenerateResponse;
      const generated = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

      if (!generated || generated.length < 30) {
        return buildFallbackHumanMessage(params);
      }

      return generated.replace(/^["']|["']$/g, '').trim();
    } catch {
      return buildFallbackHumanMessage(params);
    }
  }
}
