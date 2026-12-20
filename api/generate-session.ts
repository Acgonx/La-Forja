import { GoogleGenAI } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => { json: (body: unknown) => void };
}

const ALLOWED_DAY_TYPES = ['pull_v', 'legs_core', 'push_shoulders', 'fullbody_posterior'] as const;
const ALLOWED_FUNCTIONAL_STYLES = [
  'auto',
  'metabolic',
  'four_blocks',
  'kettlebell_only',
  'dumbbell_only',
  'olympic_skill',
  'core_stability',
] as const;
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
        return {
          exerciseKey: rawKey || `ejercicio_${idx + 1}`,
          name: rawName || `Ejercicio ${idx + 1}`,
          muscleGroup: sanitizeMuscle(ex.muscleGroup) ? ex.muscleGroup : safePrimaryMuscles[0],
          targetSets: Math.min(6, Math.max(2, Math.round(Number(ex.targetSets)) || 4)),
          targetReps: String(ex.targetReps || '8-10').trim().slice(0, 24) || '8-10',
          suggestedWeightKg: Math.min(400, Math.max(0, Number(ex.suggestedWeightKg) || 0)),
          restSec: Math.min(240, Math.max(30, Math.round(Number(ex.restSec)) || 90)),
          cue: String(ex.cue || '').trim().slice(0, 200),
        };
      })
    : [];

  const strengthExercises =
    parsedExercises.length > 0
      ? parsedExercises
      : [
          {
            exerciseKey: 'dominadas_estrictas',
            name: 'Dominadas estrictas o jalón al pecho',
            muscleGroup: safePrimaryMuscles[0],
            targetSets: 4,
            targetReps: '8-10',
            suggestedWeightKg: 0,
            restSec: 90,
            cue: 'Controla el recorrido y activa las escápulas al iniciar cada repetición.',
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

    const ai = new GoogleGenAI({ apiKey });
    const body = parseBody(req.body);

    const dayType = ALLOWED_DAY_TYPES.includes(body.dayType as (typeof ALLOWED_DAY_TYPES)[number])
      ? (body.dayType as (typeof ALLOWED_DAY_TYPES)[number])
      : 'pull_v';
    const targetDurationMin =
      typeof body.targetDurationMin === 'number' &&
      body.targetDurationMin >= 35 &&
      body.targetDurationMin <= 75
        ? Math.round(body.targetDurationMin)
        : 55;
    const sorenessNotes =
      typeof body.sorenessNotes === 'string' ? body.sorenessNotes.trim().slice(0, 300) : '';
    const specificRequests =
      typeof body.specificRequests === 'string' ? body.specificRequests.trim().slice(0, 350) : '';
    const functionalStyle = ALLOWED_FUNCTIONAL_STYLES.includes(
      body.functionalStyle as (typeof ALLOWED_FUNCTIONAL_STYLES)[number],
    )
      ? (body.functionalStyle as (typeof ALLOWED_FUNCTIONAL_STYLES)[number])
      : 'auto';
    const trainingLocation = body.trainingLocation === 'home' ? 'home' : 'box';
    const rawHome = (body.homeEquipment || {}) as Record<string, unknown>;
    const homeEquipmentItems = Array.isArray(rawHome.items)
      ? rawHome.items
          .slice(0, 12)
          .map((x: unknown) => String(x).trim().slice(0, 60))
          .filter(Boolean)
      : [];
    const homeEquipmentNotes =
      typeof rawHome.notes === 'string' ? rawHome.notes.trim().slice(0, 220) : '';
    const sleepScore =
      typeof body.sleepScore === 'number' && body.sleepScore >= 1 && body.sleepScore <= 5
        ? Math.round(body.sleepScore)
        : 4;
    const energyScore =
      typeof body.energyScore === 'number' && body.energyScore >= 1 && body.energyScore <= 5
        ? Math.round(body.energyScore)
        : 4;
    const muscleRecovery = Array.isArray(body.muscleRecovery) ? body.muscleRecovery.slice(0, 10) : [];
    const recentSessions = Array.isArray(body.recentSessions) ? body.recentSessions.slice(0, 6) : [];
    const recentFunctionalHistory = Array.isArray(body.recentFunctionalHistory)
      ? body.recentFunctionalHistory.slice(0, 8)
      : [];
    const exerciseRecords = Array.isArray(body.exerciseRecords)
      ? body.exerciseRecords.slice(0, 20)
      : [];

    const now = new Date();
    const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const weekNumber = Math.ceil(
      ((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getUTCDay() + 1) / 7,
    );
    const weeklyThemes = [
      'Semana A · Complejos encadenados y potencia funcional (transiciones fluidas, cleans/swings/presses y control de core)',
      'Semana B · Estaciones por bloques y fuerza unilateral (carries, zancadas funcionales, estabilidad y trabajo en intervalos)',
      'Semana C · Densidad CrossFit y acondicionamiento atlético (alta cadencia, quema calórica y definición muscular sin sobrecargar)',
      'Semana D · Gimnásticos funcionales, tracción y resistencia muscular (anillas/dominadas, empuje dinámico y core bajo fatiga)',
    ];
    const currentWeeklyTheme = weeklyThemes[weekNumber % weeklyThemes.length];

    const readinessAvg = (sleepScore + energyScore) / 2;
    const readinessDirective =
      readinessAvg <= 2.5
        ? 'ESTADO BAJO (sueño/energía bajos): reduce el bloque de fuerza a 3 ejercicios de 3 series (RPE 7), diseña un bloque funcional más técnico o aeróbico controlado (12-15 min) y explica este ajuste protector en coachRationale.'
        : readinessAvg <= 3.5
        ? 'ESTADO MODERADO: mantén 3 ejercicios de fuerza sólida (3-4 series, RPE 7.5-8) y un bloque funcional protagonista de 14-18 min a ritmo sostenible.'
        : 'ESTADO ÓPTIMO: 3-4 ejercicios de fuerza atlética eficiente (3-4 series, sobrecarga progresiva controlada de +0 a +2.5 kg en básicos frescos) y un bloque funcional protagonista e intenso de 16-22 min.';

    const equipmentDirective =
      trainingLocation === 'home'
        ? `ENTRENAMIENTO EN CASA (RESTRICCIÓN ESTRICTA DE MATERIAL):
   - El atleta entrena HOY EN CASA y SOLO dispone de: ${
     homeEquipmentItems.length > 0 ? homeEquipmentItems.join(', ') : 'Solo peso corporal (sin material)'
   }${homeEquipmentNotes ? ` · Detalles/pesos: ${homeEquipmentNotes}` : ''}.
   - PROHIBIDO incluir máquinas, poleas, remo/assault bike, trineo, barra olímpica, cajón o cualquier equipo que NO esté en esa lista exacta.
   - Adapta TANTO el bloque de fuerza como el bloque funcional y el core exclusivamente al material disponible en casa (y peso corporal).`
        : 'ENTRENAMIENTO EN BOX / GIMNASIO COMPLETO: dispone de barras olímpicas, rack, mancuernas, kettlebells, barra de dominadas, anillas, poleas, remo/assault bike y cajón.';

    const functionalStyleDirectives: Record<(typeof ALLOWED_FUNCTIONAL_STYLES)[number], string> = {
      auto: `ESTILO FUNCIONAL LIBRE (ROTACIÓN SEMANAL): sigue la orientación de esta semana (${currentWeeklyTheme}) combinada con las peticiones del atleta, su día del ciclo y su fatiga.`,
      metabolic:
        'ESTILO FUNCIONAL = METABÓLICO / WOD: diseña un acondicionamiento metabólico estilo CrossFit protagonista (AMRAP, EMOM, For Time o Tabata de 14-20 min) con alta densidad y gasto calórico.',
      four_blocks:
        'ESTILO FUNCIONAL = 4 BLOQUES / ESTACIONES: divide el bloque funcional (campo metcon) exactamente en 4 bloques/estaciones rotativos bien definidos. Usa format "EMOM" o "For Time", explica la rotación claramente en metcon.description y lista exactamente 4 entradas en metcon.movements con el prefijo "Bloque 1: ...", "Bloque 2: ...", "Bloque 3: ...", "Bloque 4: ...".',
      kettlebell_only:
        'ESTILO FUNCIONAL = SOLO KETTLEBELLS: construye todo el bloque funcional (metcon) usando EXCLUSIVAMENTE kettlebells (swings, KB clean & press, goblet squat, thruster KB, carries, halo o complejos encadenados).',
      dumbbell_only:
        'ESTILO FUNCIONAL = SOLO MANCUERNAS: construye el bloque funcional (metcon) usando EXCLUSIVAMENTE mancuernas (y si pide "solo mancuernas" en sus peticiones, adapta también la fuerza a mancuernas y peso corporal).',
      olympic_skill:
        'ESTILO FUNCIONAL = HALTEROFILIA / CLEANS: integra levantamientos olímpicos funcionales (power clean, hang power clean, clean & jerk, complejos según el material disponible) con énfasis técnico en el bloque funcional.',
      core_stability:
        'ESTILO FUNCIONAL = CORE Y ESTABILIDAD: diseña un bloque funcional centrado en estabilidad profunda, anti-rotación, anti-flexión lateral y control escapular/pélvico (carries unilaterales, Pallof press, Turkish get-up, planchas dinámicas, anillas, hollow rocks).',
    };

    const systemInstruction = `Eres un entrenador experto en entrenamiento híbrido estilo CrossFit funcional y recomposición corporal atlética.
PERFIL Y ESTÉTICA OBJETIVO DEL ATLETA ("MARCADO, NO MONSTRUO"):
- Busca un físico atlético, fibrado, definido y estético: ganar músculo magro denso sin hipertrofia excesiva ni volumen culturista ("estar marcado, no monstruo").
- Prioridades estéticas: espalda en V atlética (dorsal ancho y deltoide lateral definidos), cintura estrecha y six-pack visible, pérdida de grasa y gran rendimiento funcional.
- Filosofía de sesión (4 días/semana, ${targetDurationMin} min): tipo CrossFit pero dando MÁS PESO y protagonismo al BLOQUE FUNCIONAL (14-22 min) junto a un bloque de fuerza atlética eficiente (3-4 ejercicios, fuerza relativa y tono, sin volumen culturista innecesario).

REGLAS ESTRICTAS DE SEGURIDAD, MATERIAL Y VARIEDAD:
1. ${equipmentDirective}
2. ANTI-SOBREENTRENAMIENTO: Nunca programes trabajo pesado ni alto volumen en grupos musculares marcados como "Fatigado" (<50% recuperación). Si un músculo está "En recuperación" (50-79%), solo puede aparecer como secundario suave o evitarse.
3. VARIEDAD SEMANAL ANTI-ABURRIMIENTO (CLAVE EN BLOQUE FUNCIONAL):
   - En el bloque de fuerza, mantén patrones básicos medibles para que pueda ver su progreso real.
   - En el BLOQUE FUNCIONAL (campo metcon), consulta recentFunctionalHistory y EVITA REPETIR los mismos ejercicios, complejos o estructuras funcionales usadas recientemente para que cada semana sea variada y entretenida (salvo que el atleta pida explícitamente repetir un movimiento hoy).
   - Tema funcional sugerido para esta semana (semana #${weekNumber}): ${currentWeeklyTheme}.
4. CHECK-IN DE SUEÑO Y ENERGÍA HOY: ${readinessDirective}
5. PETICIONES Y ESPECIFICIDADES DEL ATLETA (PRIORIDAD ALTA):
   - ${functionalStyleDirectives[functionalStyle]}
   - Si specificRequests incluye peticiones concretas, DEBES construir el bloque funcional directamente a partir de esa petición y respetar cualquier restricción de material en TODA la sesión. Menciona explícitamente en coachRationale cómo integraste sus peticiones, el lugar (box o casa) y la variedad semanal.
6. MOLESTIAS: Si el atleta indica una molestia física, evita ejercicios que agraven esa articulación y menciónalo explícitamente en coachRationale.
7. ESTRUCTURA DE LA SESIÓN (${targetDurationMin} min objetivo):
   - warmupSummary: 6-8 min de movilidad específica y activación escapular/core (máx 320 caracteres).
   - strengthExercises: 3 a 4 ejercicios de fuerza atlética eficiente (3 a 4 series, 5-12 reps). Usa exerciseKey en snake_case ASCII sin acentos.
   - metcon: BLOQUE FUNCIONAL PROTAGONISTA de 14 a 22 minutos (o 10-14 min si el check-in es bajo o pidió sesión corta de 45 min). Usa format en ['EMOM', 'AMRAP', 'For Time', 'Tabata'].
   - coreFinisher: 1 bloque concreto de 5-7 min de abdomen / estabilidad de core orientado a marcar el six-pack (máx 320 caracteres).
8. Responde únicamente con JSON válido siguiendo el esquema exacto. Todo el texto en español natural, directo y sin inventar métricas falsas.`;

    const userPrompt = JSON.stringify(
      {
        requestedDayType: dayType,
        targetDurationMin,
        weekNumber,
        trainingLocation,
        homeEquipment:
          trainingLocation === 'home'
            ? { items: homeEquipmentItems, notes: homeEquipmentNotes || 'Sin notas extra' }
            : 'Box / gimnasio completo',
        checkInToday: {
          sleepScoreOutOf5: sleepScore,
          energyScoreOutOf5: energyScore,
        },
        requestedFunctionalStyle: functionalStyle,
        specificRequestsToday: specificRequests || 'Sin peticiones específicas adicionales',
        sorenessNotes: sorenessNotes || 'Ninguna molestia reportada hoy',
        muscleRecoveryState: muscleRecovery,
        recentSessions,
        recentFunctionalHistory,
        knownExerciseRecords: exerciseRecords,
      },
      null,
      2,
    );

    const interaction = await generateWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Genera la sesión de fuerza atlética + bloque funcional protagonista para hoy cumpliendo estrictamente el lugar/material (${trainingLocation === 'home' ? 'EN CASA' : 'BOX'}), las peticiones del atleta, la variedad semanal anti-aburrimiento en el bloque funcional y el control de fatiga:\n\n${userPrompt}`,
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
        error: 'El modelo de IA devolvió una respuesta vacía. Inténtalo de nuevo.',
      });
    }

    const parsed = extractJsonObject(rawText);
    return res.status(200).json({
      session: sanitizeGeneratedSession(parsed, dayType, targetDurationMin),
    });
  } catch (err: unknown) {
    console.error('Error in /api/generate-session:', err);
    const message = err instanceof Error ? err.message : 'Error inesperado al generar la sesión.';
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: `No se pudo generar la sesión con IA: ${message}`,
    });
  }
}
