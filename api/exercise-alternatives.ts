import { GoogleGenAI } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => { json: (body: unknown) => void };
}

const ALLOWED_MUSCLES = [
  'back_lats',
  'shoulders_delts',
  'chest_push',
  'quads',
  'posterior_chain',
  'core_abs',
  'arms',
] as const;

const ALTERNATIVES_SCHEMA = {
  type: 'object',
  properties: {
    alternatives: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          exerciseKey: { type: 'string' },
          name: { type: 'string' },
          muscleGroup: {
            type: 'string',
            enum: [
              'back_lats',
              'shoulders_delts',
              'chest_push',
              'quads',
              'posterior_chain',
              'core_abs',
              'arms',
            ],
          },
          category: {
            type: 'string',
            enum: ['regresion', 'equivalente', 'variante'],
          },
          categoryLabel: { type: 'string' },
          targetReps: { type: 'string' },
          suggestedWeightKg: { type: 'number' },
          restSec: { type: 'integer' },
          reason: { type: 'string' },
          cue: { type: 'string' },
        },
        required: [
          'exerciseKey',
          'name',
          'muscleGroup',
          'category',
          'categoryLabel',
          'targetReps',
          'suggestedWeightKg',
          'restSec',
          'reason',
          'cue',
        ],
      },
    },
  },
  required: ['alternatives'],
};

function parseBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as Record<string, unknown>;
  }
  return {};
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
      const retryable = status >= 500 || status === 429;
      if (!retryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('La IA devolvió un formato JSON no válido.');
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error:
          'Falta configurar la variable de entorno GEMINI_API_KEY en Vercel (Settings > Environment Variables).',
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const body = parseBody(req.body);
    const exerciseName =
      typeof body.exerciseName === 'string' ? body.exerciseName.trim().slice(0, 120) : '';
    const muscleGroup =
      typeof body.muscleGroup === 'string' &&
      (ALLOWED_MUSCLES as readonly string[]).includes(body.muscleGroup)
        ? body.muscleGroup
        : 'back_lats';
    const reason =
      typeof body.reason === 'string'
        ? body.reason.trim().slice(0, 260)
        : 'Aún lo estoy practicando o busco una alternativa más accesible';

    if (!exerciseName) {
      return res.status(400).json({
        error: 'Falta el nombre del ejercicio para proponer alternativas.',
      });
    }

    const systemInstruction = `Eres un entrenador experto en fuerza, gimnasia de box/CrossFit y biomecánica.
El atleta quiere sustituir un ejercicio porque aún no le sale, lo está practicando, tiene molestia o el material está ocupado.
Debes devolver exactamente 3 alternativas prácticas en español para un box completo o casa (barras, mancuernas, kettlebells, anillas, poleas, bandas, cajón):
1. category "regresion" (categoryLabel: "Regresión / Técnica"): versión escalada o progresión técnica para dominar el movimiento paso a paso.
2. category "equivalente" (categoryLabel: "Equivalente directa"): mismo patrón y grupo muscular con otro equipamiento más cómodo o estable.
3. category "variante" (categoryLabel: "Variante funcional"): alternativa unilateral o con menor estrés articular que mantiene el estímulo atlético.

Usa exerciseKey limpio en snake_case ASCII sin acentos, sugiere un suggestedWeightKg realista (0 si es peso corporal/bandas) y da un cue técnico claro y útil. Responde únicamente JSON válido.`;

    const interaction = await generateWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Ejercicio a sustituir: "${exerciseName}" (grupo muscular: ${muscleGroup}). Motivo del atleta: "${reason}". Propón 3 alternativas claras.`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ALTERNATIVES_SCHEMA,
        },
      }),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return res.status(502).json({
        error: 'La IA devolvió una respuesta vacía al buscar alternativas.',
      });
    }

    const parsed = extractJsonObject(rawText);
    const rawList = Array.isArray(parsed.alternatives) ? parsed.alternatives : [];
    const allowedCats = ['regresion', 'equivalente', 'variante'];
    const alternatives = rawList.slice(0, 4).map((item: Record<string, unknown>, idx: number) => {
      const cleanKey = String(item.exerciseKey || `alt_${idx + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 70);
      const cat = allowedCats.includes(String(item.category))
        ? String(item.category)
        : idx === 0
        ? 'regresion'
        : idx === 1
        ? 'equivalente'
        : 'variante';
      const fallbackLabel =
        cat === 'regresion'
          ? 'Regresión / Técnica'
          : cat === 'equivalente'
          ? 'Equivalente directa'
          : 'Variante funcional';
      return {
        exerciseKey: cleanKey || `alt_${idx + 1}`,
        name: String(item.name || `Alternativa ${idx + 1}`).trim().slice(0, 100),
        muscleGroup: (ALLOWED_MUSCLES as readonly string[]).includes(String(item.muscleGroup))
          ? String(item.muscleGroup)
          : muscleGroup,
        category: cat,
        categoryLabel: String(item.categoryLabel || fallbackLabel).trim().slice(0, 40),
        targetReps: String(item.targetReps || '8-12').trim().slice(0, 24),
        suggestedWeightKg: Math.min(400, Math.max(0, Number(item.suggestedWeightKg) || 0)),
        restSec: Math.min(240, Math.max(30, Math.round(Number(item.restSec)) || 90)),
        reason: String(item.reason || '').trim().slice(0, 220),
        cue: String(item.cue || '').trim().slice(0, 200),
      };
    });

    return res.status(200).json({ alternatives });
  } catch (err: unknown) {
    console.error('Error in /api/exercise-alternatives:', err);
    const message =
      err instanceof Error ? err.message : 'Error inesperado al buscar alternativas.';
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: `No se pudieron obtener alternativas con IA: ${message}`,
    });
  }
}
