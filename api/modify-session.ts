import { GoogleGenAI } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => { json: (body: unknown) => void };
}

const ALLOWED_DAY_TYPES = ['pull_v', 'legs_core', 'push_shoulders', 'fullbody_posterior'] as const;
const ALLOWED_MUSCLES = [
  'back_lats',
  'shoulders_delts',
  'chest_push',
  'quads',
  'posterior_chain',
  'core_abs',
  'arms',
] as const;

const SESSION_SCHEMA = {
  type: 'object',
  properties: {
    dayType: {
      type: 'string',
      enum: ['pull_v', 'legs_core', 'push_shoulders', 'fullbody_posterior'],
    },
    title: { type: 'string' },
    coachRationale: { type: 'string' },
    estimatedDurationMin: { type: 'integer' },
    primaryMuscles: {
      type: 'array',
      items: {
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
    },
    secondaryMuscles: {
      type: 'array',
      items: {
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
    },
    warmupSummary: { type: 'string' },
    strengthExercises: {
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
          role: {
            type: 'string',
            enum: ['primary', 'accessory'],
          },
          format: {
            type: 'string',
            enum: ['classic', 'emom_2min'],
          },
          intervalSec: { type: 'integer' },
          targetSets: { type: 'integer' },
          targetReps: { type: 'string' },
          suggestedWeightKg: { type: 'number' },
          restSec: { type: 'integer' },
          cue: { type: 'string' },
        },
        required: [
          'exerciseKey',
          'name',
          'muscleGroup',
          'role',
          'format',
          'targetSets',
          'targetReps',
          'suggestedWeightKg',
          'restSec',
          'cue',
        ],
      },
    },
    metcon: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          enum: ['EMOM', 'AMRAP', 'For Time', 'Tabata'],
        },
        title: { type: 'string' },
        durationMin: { type: 'integer' },
        description: { type: 'string' },
        movements: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['format', 'title', 'durationMin', 'description', 'movements'],
    },
    coreFinisher: { type: 'string' },
  },
  required: [
    'dayType',
    'title',
    'coachRationale',
    'estimatedDurationMin',
    'primaryMuscles',
    'secondaryMuscles',
    'warmupSummary',
    'strengthExercises',
    'metcon',
    'coreFinisher',
  ],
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

function sanitizeGeneratedSession(
  parsed: Record<string, unknown>,
  fallbackDayType: (typeof ALLOWED_DAY_TYPES)[number],
  fallbackDurationMin: number,
) {
  const sanitizeMuscle = (m: unknown) =>
    typeof m === 'string' && (ALLOWED_MUSCLES as readonly string[]).includes(m);

  const primaryMuscles = Array.isArray(parsed.primaryMuscles)
    ? parsed.primaryMuscles.filter(sanitizeMuscle).slice(0, 6)
    : [];
  const safePrimaryMuscles = primaryMuscles.length > 0 ? primaryMuscles : ['back_lats'];

  const secondaryMuscles = Array.isArray(parsed.secondaryMuscles)
    ? parsed.secondaryMuscles.filter(sanitizeMuscle).slice(0, 6)
    : [];

  const parsedExercises = Array.isArray(parsed.strengthExercises)
    ? parsed.strengthExercises.slice(0, 8).map((ex: Record<string, unknown>, idx: number) => {
        const rawKey = String(ex.exerciseKey || `ejercicio_${idx + 1}`)
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 70);
        const rawName = String(ex.name || '').trim().slice(0, 100);
        const role =
          ex.role === 'primary' || ex.role === 'accessory'
            ? ex.role
            : idx === 0
            ? 'primary'
            : 'accessory';
        const format: 'classic' | 'emom_2min' =
          ex.format === 'emom_2min' ? 'emom_2min' : 'classic';
        const intervalSec =
          format === 'emom_2min'
            ? Math.min(240, Math.max(60, Math.round(Number(ex.intervalSec)) || 120))
            : undefined;
        return {
          exerciseKey: rawKey || `ejercicio_${idx + 1}`,
          name: rawName || `Ejercicio ${idx + 1}`,
          muscleGroup: sanitizeMuscle(ex.muscleGroup) ? ex.muscleGroup : safePrimaryMuscles[0],
          role,
          format,
          ...(intervalSec ? { intervalSec } : {}),
          targetSets: Math.min(6, Math.max(2, Math.round(Number(ex.targetSets)) || 4)),
          targetReps: String(ex.targetReps || '8-10').trim().slice(0, 24) || '8-10',
          suggestedWeightKg: Math.min(400, Math.max(0, Number(ex.suggestedWeightKg) || 0)),
          restSec: format === 'emom_2min' ? 120 : Math.min(240, Math.max(30, Math.round(Number(ex.restSec)) || 90)),
          cue: String(ex.cue || '').trim().slice(0, 200),
        };
      })
    : [];

  const strengthExercises =
    parsedExercises.length > 0
      ? parsedExercises
      : [
          {
            exerciseKey: 'sentadilla_trasera_barra',
            name: 'Sentadilla trasera o Goblet Squat',
            muscleGroup: safePrimaryMuscles[0],
            role: 'primary' as const,
            format: 'classic' as const,
            targetSets: 4,
            targetReps: '6-8',
            suggestedWeightKg: 0,
            restSec: 120,
            cue: 'Controla el recorrido y mantén el core compacto.',
          },
        ];

  const allowedFormats = ['EMOM', 'AMRAP', 'For Time', 'Tabata'];
  const metconRaw = (parsed.metcon || {}) as Record<string, unknown>;
  const metconTitle = String(metconRaw.title || '').trim().slice(0, 100);
  const metcon = {
    format: allowedFormats.includes(String(metconRaw.format))
      ? String(metconRaw.format)
      : 'EMOM',
    title: metconTitle || 'Bloque Funcional',
    durationMin: Math.min(35, Math.max(4, Math.round(Number(metconRaw.durationMin)) || 16)),
    description: String(metconRaw.description || '').trim().slice(0, 480),
    movements: Array.isArray(metconRaw.movements)
      ? metconRaw.movements
          .slice(0, 10)
          .map((m: unknown) => String(m).trim().slice(0, 150))
          .filter(Boolean)
      : [],
  };

  const sessionTitle = String(parsed.title || '').trim().slice(0, 120);

  return {
    dayType: ALLOWED_DAY_TYPES.includes(parsed.dayType as (typeof ALLOWED_DAY_TYPES)[number])
      ? parsed.dayType
      : fallbackDayType,
    title: sessionTitle || 'Sesión Híbrida del Día',
    coachRationale: String(parsed.coachRationale || '').trim().slice(0, 580),
    estimatedDurationMin: Math.min(
      90,
      Math.max(30, Math.round(Number(parsed.estimatedDurationMin)) || fallbackDurationMin),
    ),
    primaryMuscles: safePrimaryMuscles,
    secondaryMuscles,
    warmupSummary: String(parsed.warmupSummary || '').trim().slice(0, 380),
    strengthExercises,
    metcon,
    coreFinisher: String(parsed.coreFinisher || '').trim().slice(0, 380),
  };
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const body = parseBody(req.body);
    const instruction =
      typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 400) : '';
    if (!instruction) {
      return res.status(400).json({
        error: 'Escribe una instrucción clara para modificar el entrenamiento.',
      });
    }

    const currentSession = (body.currentSession || {}) as Record<string, unknown>;
    const fallbackDayType = ALLOWED_DAY_TYPES.includes(
      currentSession.dayType as (typeof ALLOWED_DAY_TYPES)[number],
    )
      ? (currentSession.dayType as (typeof ALLOWED_DAY_TYPES)[number])
      : 'legs_core';
    const fallbackDuration =
      typeof currentSession.estimatedDurationMin === 'number'
        ? currentSession.estimatedDurationMin
        : 55;
    const muscleRecovery = Array.isArray(body.muscleRecovery) ? body.muscleRecovery.slice(0, 10) : [];
    const exerciseRecords = Array.isArray(body.exerciseRecords)
      ? body.exerciseRecords.slice(0, 20)
      : [];

    const systemInstruction = `Eres un entrenador experto en clases de CrossFit funcional y recomposición corporal Full-Body (físico definido y atlético, 1 básico principal + 1-2 accesorios + bloque funcional protagonista con estabilidad de core/anti-rotación para potenciar six-pack, oblicuos y transverso).
Tu tarea es MODIFICAR la sesión actual del atleta siguiendo exactamente su instrucción, manteniendo intacto el resto de la sesión que no contradiga la petición.

REGLAS ESTRICTAS:
1. Aplica con precisión lo que pide el atleta (sustituir ejercicios, pasar el básico principal a formato "emom_2min" cada 2 min con intervalSec: 120 o volver a "classic", adaptar a entrenamiento en casa con su material, cambiar el bloque funcional [campo metcon] a metabólico, 4 bloques rotativos, solo kettlebells, solo mancuernas, cleans/halterofilia o estabilidad de core/anti-rotación, variar movimientos, quitar impactos por molestias, etc.).
2. CONSERVACIÓN: Para los ejercicios que NO necesiten cambio, conserva exactamente su mismo exerciseKey, role y format para preservar el seguimiento de series y marcas previas.
3. CORE Y ANTI-ROTACIÓN: Si modificas el bloque funcional (metcon) o el coreFinisher, mantén o refuerza el estímulo de estabilidad de core, anti-rotación, oblicuos, transverso y recto abdominal (six-pack), salvo que el atleta indique molestia abdominal o lumbar.
4. ANTI-SOBREENTRENAMIENTO: Respeta muscleRecoveryState y no introduzcas trabajo pesado en grupos marcados como "Fatigado", salvo que el atleta lo solicite explícitamente (en cuyo caso avisa en coachRationale).
5. Si añades o sustituyes un ejercicio de fuerza, consulta knownExerciseRecords para sugerir un suggestedWeightKg coherente y asigna un exerciseKey limpio en snake_case ASCII sin acentos.
6. Explica brevemente en coachRationale qué se ajustó según la instrucción del atleta.
7. Responde únicamente con JSON válido siguiendo el esquema exacto, en español natural.`;

    const userPrompt = JSON.stringify(
      {
        athleteInstruction: instruction,
        currentSession,
        muscleRecoveryState: muscleRecovery,
        knownExerciseRecords: exerciseRecords,
      },
      null,
      2,
    );

    const interaction = await generateWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Modifica la sesión actual aplicando esta instrucción del atleta: "${instruction}"\n\nContexto completo:\n${userPrompt}`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SESSION_SCHEMA,
        },
      }),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return res.status(502).json({
        error: 'El modelo de IA devolvió una respuesta vacía al modificar la sesión.',
      });
    }

    const parsed = extractJsonObject(rawText);
    return res.status(200).json({
      session: sanitizeGeneratedSession(parsed, fallbackDayType, fallbackDuration),
    });
  } catch (err: unknown) {
    console.error('Error in /api/modify-session:', err);
    const message =
      err instanceof Error ? err.message : 'Error inesperado al modificar la sesión.';
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: `No se pudo modificar la sesión con IA: ${message}`,
    });
  }
}
