import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '120kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/generate-session', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Puedes revisar Settings > Secrets o usar las plantillas del ciclo de 4 días.',
        });
      }

      const body = req.body ?? {};
      const dayType = ALLOWED_DAY_TYPES.includes(body.dayType) ? body.dayType : 'pull_v';
      const targetDurationMin =
        typeof body.targetDurationMin === 'number' &&
        body.targetDurationMin >= 35 &&
        body.targetDurationMin <= 75
          ? Math.round(body.targetDurationMin)
          : 55;
      const sorenessNotes =
        typeof body.sorenessNotes === 'string' ? body.sorenessNotes.trim().slice(0, 300) : '';
      const specificRequests =
        typeof body.specificRequests === 'string'
          ? body.specificRequests.trim().slice(0, 350)
          : '';
      const functionalStyle = ALLOWED_FUNCTIONAL_STYLES.includes(body.functionalStyle)
        ? (body.functionalStyle as (typeof ALLOWED_FUNCTIONAL_STYLES)[number])
        : 'auto';
      const trainingLocation = body.trainingLocation === 'home' ? 'home' : 'box';
      const homeEquipmentItems = Array.isArray(body.homeEquipment?.items)
        ? body.homeEquipment.items
            .slice(0, 12)
            .map((x: unknown) => String(x).trim().slice(0, 60))
            .filter(Boolean)
        : [];
      const homeEquipmentNotes =
        typeof body.homeEquipment?.notes === 'string'
          ? body.homeEquipment.notes.trim().slice(0, 220)
          : '';
      const sleepScore =
        typeof body.sleepScore === 'number' && body.sleepScore >= 1 && body.sleepScore <= 5
          ? Math.round(body.sleepScore)
          : 4;
      const energyScore =
        typeof body.energyScore === 'number' && body.energyScore >= 1 && body.energyScore <= 5
          ? Math.round(body.energyScore)
          : 4;
      const muscleRecovery = Array.isArray(body.muscleRecovery)
        ? body.muscleRecovery.slice(0, 10)
        : [];
      const recentSessions = Array.isArray(body.recentSessions)
        ? body.recentSessions.slice(0, 6)
        : [];
      const recentFunctionalHistory = Array.isArray(body.recentFunctionalHistory)
        ? body.recentFunctionalHistory.slice(0, 8)
        : [];
      const exerciseRecords = Array.isArray(body.exerciseRecords)
        ? body.exerciseRecords.slice(0, 20)
        : [];

      // Weekly rotating functional theme so functional blocks stay fresh week to week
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
   - Adapta TANTO el bloque de fuerza como el bloque funcional y el core exclusivamente al material disponible en casa (y peso corporal). Si el material tiene pesos limitados, usa tempo lento, pausas isométricas, trabajo unilateral o mayor densidad en el bloque funcional para mantener el estímulo de recomposición.`
          : 'ENTRENAMIENTO EN BOX / GIMNASIO COMPLETO: dispone de barras olímpicas, rack, mancuernas, kettlebells, barra de dominadas, anillas, poleas, remo/assault bike y cajón.';

      const functionalStyleDirectives: Record<(typeof ALLOWED_FUNCTIONAL_STYLES)[number], string> = {
        auto: `ESTILO FUNCIONAL LIBRE (ROTACIÓN SEMANAL): sigue la orientación de esta semana (${currentWeeklyTheme}) combinada con las peticiones del atleta, su día del ciclo y su fatiga.`,
        metabolic:
          'ESTILO FUNCIONAL = METABÓLICO / WOD: diseña un acondicionamiento metabólico estilo CrossFit protagonista (AMRAP, EMOM, For Time o Tabata de 14-20 min) con alta densidad y gasto calórico.',
        four_blocks:
          'ESTILO FUNCIONAL = 4 BLOQUES / ESTACIONES: divide el bloque funcional (campo metcon) exactamente en 4 bloques/estaciones rotativos bien definidos. Usa format "EMOM" (ej. 16 o 20 min = 4 rondas rotando cada minuto o cada 2 min) o "For Time", explica la rotación claramente en metcon.description y lista exactamente 4 entradas en metcon.movements con el prefijo "Bloque 1: ...", "Bloque 2: ...", "Bloque 3: ...", "Bloque 4: ...".',
        kettlebell_only:
          'ESTILO FUNCIONAL = SOLO KETTLEBELLS: construye todo el bloque funcional (metcon) usando EXCLUSIVAMENTE kettlebells (ej. swings, KB clean & press, goblet squat, thruster KB, carries, halo o complejos encadenados). Indica pesos orientativos en kg.',
        dumbbell_only:
          'ESTILO FUNCIONAL = SOLO MANCUERNAS: construye el bloque funcional (metcon) usando EXCLUSIVAMENTE mancuernas (y si el atleta pide "solo mancuernas" en sus peticiones, adapta también todo el bloque de fuerza a solo mancuernas y peso corporal).',
        olympic_skill:
          'ESTILO FUNCIONAL = HALTEROFILIA / CLEANS: integra levantamientos olímpicos funcionales (power clean, hang power clean, clean & jerk, complejos de barra o mancuernas/KB según el material disponible) con énfasis técnico en el bloque funcional.',
        core_stability:
          'ESTILO FUNCIONAL = CORE Y ESTABILIDAD: diseña un bloque funcional centrado en estabilidad profunda, anti-rotación, anti-flexión lateral y control escapular/pélvico (paseo del granjero unilateral, Pallof press, Turkish get-up, planchas dinámicas, anillas, bird-dog cargado, hollow rocks) usando EMOM o For Time controlado.',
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
   - En el BLOQUE FUNCIONAL (campo metcon), consulta recentFunctionalHistory (últimas sesiones) y EVITA REPETIR los mismos ejercicios, complejos o estructuras funcionales usadas recientemente para que cada semana sea variada y entretenida (salvo que el atleta pida explícitamente repetir un movimiento hoy).
   - Tema funcional sugerido para esta semana (semana #${weekNumber}): ${currentWeeklyTheme}.
4. CHECK-IN DE SUEÑO Y ENERGÍA HOY: ${readinessDirective}
5. PETICIONES Y ESPECIFICIDADES DEL ATLETA (PRIORIDAD ALTA):
   - ${functionalStyleDirectives[functionalStyle]}
   - Si specificRequests incluye peticiones concretas (ej. "meter cleans", "solo mancuernas", "solo kettlebells", "estabilidad de core", "dividir en 4 bloques", "sin saltos"), DEBES construir el bloque funcional (campo metcon) directamente a partir de esa petición y respetar cualquier restricción de material en TODA la sesión. Menciona explícitamente en coachRationale cómo integraste sus peticiones, el lugar (box o casa) y la variedad semanal.
6. MOLESTIAS: Si el atleta indica una molestia física, evita ejercicios que agraven esa articulación y menciónalo explícitamente en coachRationale.
7. ESTRUCTURA DE LA SESIÓN (${targetDurationMin} min objetivo):
   - warmupSummary: 6-8 min de movilidad específica y activación escapular/core (máx 320 caracteres).
   - strengthExercises: 3 a 4 ejercicios de fuerza atlética eficiente (3 a 4 series, 5-12 reps orientadas a fuerza relativa, espalda en V y músculo magro). Usa exerciseKey en snake_case ASCII sin acentos.
   - Si existe un registro previo del ejercicio en exerciseRecords (y el material actual permite hacerlo), sugiere suggestedWeightKg realista para progresar de forma limpia. Si entrena en casa o es peso corporal, ajusta el peso sugerido a su equipamiento real.
   - metcon: BLOQUE FUNCIONAL PROTAGONISTA de 14 a 22 minutos (o 10-14 min si el check-in de sueño/energía es bajo o pidió sesión corta de 45 min). Usa format en ['EMOM', 'AMRAP', 'For Time', 'Tabata'] para sincronizarse con el cronómetro del box.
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
      return res.json({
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
  });

  app.post('/api/modify-session', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Revisa Settings > Secrets.',
        });
      }

      const body = req.body ?? {};
      const instruction =
        typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 400) : '';
      if (!instruction) {
        return res.status(400).json({
          error: 'Escribe una instrucción clara para modificar el entrenamiento.',
        });
      }

      const currentSession = body.currentSession ?? {};
      const fallbackDayType = ALLOWED_DAY_TYPES.includes(currentSession.dayType)
        ? currentSession.dayType
        : 'pull_v';
      const fallbackDuration =
        typeof currentSession.estimatedDurationMin === 'number'
          ? currentSession.estimatedDurationMin
          : 55;
      const muscleRecovery = Array.isArray(body.muscleRecovery)
        ? body.muscleRecovery.slice(0, 10)
        : [];
      const exerciseRecords = Array.isArray(body.exerciseRecords)
        ? body.exerciseRecords.slice(0, 20)
        : [];

      const systemInstruction = `Eres un entrenador experto en entrenamiento híbrido tipo CrossFit funcional y recomposición corporal atlética (físico definido y marcado, músculo magro sin hipertrofia excesiva, protagonismo del bloque funcional).
Tu tarea es MODIFICAR la sesión actual del atleta siguiendo exactamente su instrucción, manteniendo intacto el resto de la sesión que no contradiga la petición.

REGLAS ESTRICTAS:
1. Aplica con precisión lo que pide el atleta (sustituir ejercicios, adaptar a entrenamiento en casa con su material, cambiar el bloque funcional [campo metcon] a metabólico, 4 bloques rotativos, solo kettlebells, solo mancuernas, cleans/halterofilia o estabilidad de core, variar movimientos para no aburrirse, quitar impactos por molestias, etc.).
2. CONSERVACIÓN: Para los ejercicios que NO necesiten cambio, conserva exactamente su mismo exerciseKey para preservar el seguimiento de series y marcas previas.
3. ANTI-SOBREENTRENAMIENTO: Respeta muscleRecoveryState y no introduzcas trabajo pesado en grupos marcados como "Fatigado", salvo que el atleta lo solicite explícitamente (en cuyo caso avisa en coachRationale).
4. Si añades o sustituyes un ejercicio de fuerza, consulta knownExerciseRecords para sugerir un suggestedWeightKg coherente y asigna un exerciseKey limpio en snake_case ASCII sin acentos.
5. Explica brevemente en coachRationale qué se ajustó según la instrucción del atleta.
6. Responde únicamente con JSON válido siguiendo el esquema exacto, en español natural.`;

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
      return res.json({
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
  });

  app.post('/api/exercise-alternatives', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Puedes elegir una sustitución manual del catálogo.',
        });
      }

      const body = req.body ?? {};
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
Debes devolver exactamente 3 alternativas prácticas en español para un box completo (barras, mancuernas, kettlebells, anillas, poleas, bandas, cajón):
1. category "regresion" (categoryLabel: "Regresión / Técnica"): versión escalada o progresión técnica para dominar el movimiento paso a paso.
2. category "equivalente" (categoryLabel: "Equivalente directa"): mismo patrón y grupo muscular con otro equipamiento más cómodo o estable.
3. category "variante" (categoryLabel: "Variante funcional"): alternativa unilateral o con menor estrés articular que mantiene el estímulo de hipertrofia/recomposicion.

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

      return res.json({ alternatives });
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
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`V-FORGE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
