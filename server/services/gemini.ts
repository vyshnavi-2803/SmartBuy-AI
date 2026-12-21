import { GoogleGenAI } from '@google/genai';
import type { ExtractedContext, Product, ReviewItem } from '../../src/types.ts';

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return client;
}

export function buildProductEmbeddingText(product: Product): string {
  return [
    product.name,
    product.brand,
    product.category,
    `INR ${product.priceInr}`,
    product.tagline,
    product.specs.processor,
    `${product.specs.ramGb}GB RAM`,
    `${product.specs.storageGb}GB ${product.specs.storageType}`,
    product.specs.displaySpec,
    `${product.specs.refreshRateHz}Hz`,
    product.specs.cameraOrGpu,
    product.specs.os,
    product.specs.batterySpec,
    product.specs.useCaseTags.join(' '),
  ].join(' | ');
}

const embeddingCache = new Map<string, number[]>();

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const ai = getClient();
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: texts,
  });
  const vectors = (result.embeddings ?? []).map((e) => e.values ?? []);
  if (vectors.length !== texts.length) {
    throw new Error('Embedding response count mismatch.');
  }
  return vectors;
}

export async function getProductEmbeddings(products: Product[]): Promise<Record<string, number[]>> {
  const missing = products.filter((p) => !embeddingCache.has(p.id));
  if (missing.length > 0) {
    const vectors = await embedTexts(missing.map(buildProductEmbeddingText));
    missing.forEach((p, idx) => {
      if (vectors[idx]?.length) {
        embeddingCache.set(p.id, vectors[idx]);
      }
    });
  }
  const out: Record<string, number[]> = {};
  for (const p of products) {
    const vec = embeddingCache.get(p.id);
    if (vec) out[p.id] = vec;
  }
  return out;
}

export async function extractQueryContext(
  message: string,
  previousContext: ExtractedContext
): Promise<ExtractedContext> {
  const ai = getClient();
  const prompt = `
You are an NLP requirement extractor for SmartBuy AI (an Indian laptop and smartphone shopping advisor using INR ₹).
Merge the user's latest message with their previous conversation context.
Keep previous fields unless the user overrides or narrows them.
Convert shorthand budgets like "50k", "1 lakh", "1.2L", "under 75000" into integer INR numbers.

Previous context JSON:
${JSON.stringify(previousContext)}

Latest user message:
"${message}"
`.trim();

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['all', 'laptop', 'smartphone'] },
          budgetMin: { type: 'integer', description: 'Minimum budget in INR, or 0 if unset.' },
          budgetMax: { type: 'integer', description: 'Maximum budget in INR, or 0 if unset.' },
          useCases: {
            type: 'array',
            items: { type: 'string' },
            description: 'Tags like coding, gaming, student, camera, battery, creator, portability, office, ml-ai, everyday, display.',
          },
          brands: {
            type: 'array',
            items: { type: 'string' },
            description: 'Mentioned brands such as Apple, Lenovo, HP, ASUS, Dell, Acer, OnePlus, Samsung, Google, Vivo, Motorola, Nothing, iQOO, POCO.',
          },
          priorities: {
            type: 'array',
            items: { type: 'string' },
            description: 'Specific priorities like battery life, OLED display, lightweight, 3-year warranty, telephoto camera, fast charging.',
          },
          minRamGb: { type: 'integer', description: 'Minimum RAM in GB if requested, else 0.' },
          searchQuery: { type: 'string', description: 'Short semantic search summary of what the user wants.' },
        },
        required: ['category', 'budgetMin', 'budgetMax', 'useCases', 'brands', 'priorities', 'minRamGb', 'searchQuery'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('AI requirement extractor returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as {
    category: 'all' | 'laptop' | 'smartphone';
    budgetMin: number;
    budgetMax: number;
    useCases: string[];
    brands: string[];
    priorities: string[];
    minRamGb: number;
    searchQuery: string;
  };

  return {
    category: parsed.category || previousContext.category || 'all',
    budgetMin: parsed.budgetMin > 0 ? parsed.budgetMin : null,
    budgetMax: parsed.budgetMax > 0 ? parsed.budgetMax : null,
    useCases: Array.isArray(parsed.useCases) ? parsed.useCases.slice(0, 6) : [],
    brands: Array.isArray(parsed.brands) ? parsed.brands.slice(0, 5) : [],
    priorities: Array.isArray(parsed.priorities) ? parsed.priorities.slice(0, 5) : [],
    minRamGb: parsed.minRamGb > 0 ? parsed.minRamGb : null,
    searchQuery: (parsed.searchQuery || message).slice(0, 200),
  };
}

export async function analyzeReviewsWithGemini(
  product: Product,
  reviews: ReviewItem[]
): Promise<{
  summaryText: string;
  topPros: string[];
  topCons: string[];
  reviewSentiments: Array<{ id: string; label: 'positive' | 'neutral' | 'negative'; score: number }>;
}> {
  const ai = getClient();
  const compactReviews = reviews.map((r) => ({
    id: r.id,
    rating: r.rating,
    verified: r.verifiedPurchase,
    title: r.title,
    body: r.body,
  }));

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `
Analyze customer reviews for ${product.name} (${product.category}, ₹${product.priceInr.toLocaleString('en-IN')}).
Evaluate sentiment strictly from the review TEXT (ignore the star rating when classifying sentiment so rating-vs-text mismatches can be spotted accurately).
Score ranges from -1.0 (strongly negative) to +1.0 (strongly positive).

Reviews JSON:
${JSON.stringify(compactReviews)}
`.trim(),
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summaryText: { type: 'string', description: 'Concise 2-3 sentence objective buyer review summary.' },
          topPros: { type: 'array', items: { type: 'string' }, description: '3-4 frequently appreciated features.' },
          topCons: { type: 'array', items: { type: 'string' }, description: '2-3 common complaints or caveats.' },
          reviewSentiments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string', enum: ['positive', 'neutral', 'negative'] },
                score: { type: 'number' },
              },
              required: ['id', 'label', 'score'],
            },
          },
        },
        required: ['summaryText', 'topPros', 'topCons', 'reviewSentiments'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini review analysis returned an empty response.');
  }
  return JSON.parse(rawText);
}

export async function generateAdvisorResponse(params: {
  message: string;
  context: ExtractedContext;
  bestOverall: Product | null;
  bestBudget: Product | null;
  bestPerformance: Product | null;
  topCandidates: Product[];
  analyses?: Record<string, { aspectSentiments?: Array<{ aspect: string; score: number; mentions: number; sampleConfidence?: string }>; totalReviews?: number; sampleConfidence?: string; integrityScore?: number; positivePct?: number }>;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ reply: string; followUpSuggestions: string[] }> {
  const ai = getClient();
  const groundedFacts = params.topCandidates.slice(0, 6).map((p) => {
    const a = params.analyses?.[p.id];
    const aspects = a?.aspectSentiments
      ?.filter((x) => x.mentions > 0)
      .map((x) => `${x.aspect}:${x.score}/100(n=${x.mentions})`)
      .join(', ');
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      brand: p.brand,
      priceInr: `₹${p.priceInr.toLocaleString('en-IN')}`,
      priceStatus: p.priceStatus === 'live' ? 'Live' : p.priceStatus === 'updated' ? 'Last Updated' : 'Curated Snapshot',
      dataSource: p.dataSource ?? 'Curated catalog snapshot',
      lastUpdated: p.lastUpdated,
      rating: `${p.avgRating}/5`,
      warranty: `${p.warrantyMonths} months`,
      processor: p.specs.processor,
      ramGb: `${p.specs.ramGb}GB`,
      storage: `${p.specs.storageGb}GB ${p.specs.storageType}`,
      display: `${p.specs.displaySizeIn}" ${p.specs.displaySpec} (${p.specs.refreshRateHz}Hz)`,
      battery: `${p.specs.batterySpec} (~${p.specs.batteryHoursEst} hrs)`,
      cameraOrGpu: p.specs.cameraOrGpu,
      valueScore: `${p.valueScore}/100`,
      matchScore: p.matchScore !== undefined ? `${p.matchScore}/100` : undefined,
      matchBreakdown: p.matchBreakdown,
      integrityScore: p.integrityScore !== undefined ? `${p.integrityScore}/100` : undefined,
      flaggedReviews: p.flaggedReviewsCount ?? 0,
      reviewSampleSize: a?.totalReviews ?? 0,
      reviewSampleConfidence: a?.sampleConfidence ?? 'low',
      buyerSentimentPositivePct: a?.positivePct,
      aspectSentiments: aspects || undefined,
      matchReason: p.matchReason,
    };
  });

  const recentHistory = params.history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'Buyer' : 'Advisor'}: ${h.content.slice(0, 400)}`)
    .join('\n');

  const prompt = `
Recent conversation:
${recentHistory || '(First turn)'}

Latest buyer message:
"${params.message}"

Active extracted requirements:
${JSON.stringify(params.context)}

Structured picks calculated by the SmartBuy ranking engine:
- Best Overall: ${params.bestOverall?.name ?? 'None'}
- Best Budget: ${params.bestBudget?.name ?? 'None'}
- Best Performance: ${params.bestPerformance?.name ?? 'None'}

Grounded product records (ONLY cite exact facts, scores, and prices from this list):
${JSON.stringify(groundedFacts)}
`.trim();

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are SmartBuy AI, a concise, trustworthy hardware purchase advisor for India (INR ₹). ' +
      'STRICT RULES: (1) NEVER invent products, live prices, or specs not in grounded product records. Always label prices as Curated or Last Updated, never Live. ' +
      '(2) Cite EXACT valueScore and matchScore numbers matching matchBreakdown — never alter or recalculate scores. ' +
      '(3) If both laptops and smartphones appear, discuss them in TWO separate sections and never rank them against each other. ' +
      '(4) Explain why Best Overall, Best Budget, and Best Performance were selected, and note lowUseCaseNote if present. ' +
      '(5) Clearly distinguish review SENTIMENT (text tone) from review AUTHENTICITY (pattern indicators, never proof of fake reviews), and cite review sample sizes (n=X).',
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string', description: 'Helpful, grounded advisor reply in clean plain markdown.' },
          followUpSuggestions: {
            type: 'array',
            items: { type: 'string' },
            description: '3 concise clickable follow-up prompts tailored to the buyer.',
          },
        },
        required: ['reply', 'followUpSuggestions'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Advisor returned an empty response.');
  }
  const parsed = JSON.parse(rawText) as { reply: string; followUpSuggestions: string[] };
  return {
    reply: parsed.reply,
    followUpSuggestions: Array.isArray(parsed.followUpSuggestions) ? parsed.followUpSuggestions.slice(0, 3) : [],
  };
}
