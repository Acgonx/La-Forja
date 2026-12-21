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
const ALLOWED_STRENGTH_FORMATS = ['auto', 'classic', 'emom_2min'] as const;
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
  requestedStrengthFormat: (typeof ALLOWED_STRENGTH_FORMATS)[number] = 'auto',
) {
  const sanitizeMuscle = (m: unknown) =>
    typeof m === 'string' && (ALLOWED_MUSCLES as readonly string[]).includes(m);

  const primaryMuscles = Array.isArray(parsed.primaryMuscles)
    ? parsed.primaryMuscles.filter(sanitizeMuscle).slice(0, 6)
    : [];
  const safePrimaryMuscles = primaryMuscles.length > 0 ? primaryMuscles : ['quads'];

  const secondaryMuscles = Array.isArray(parsed.secondaryMuscles)
    ? parsed.secondaryMuscles.filter(sanitizeMuscle).slice(0, 6)
    : [];

  const parsedExercises = Array.isArray(parsed.strengthExercises)
    ? parsed.strengthExercises.slice(0, 6).map((ex: Record<string, unknown>, idx: number) => {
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
        const isPrimary = role === 'primary' || idx === 0;
        let format: 'classic' | 'emom_2min' =
          ex.format === 'emom_2min' ? 'emom_2min' : 'classic';
        if (requestedStrengthFormat === 'emom_2min' && isPrimary) {
          format = 'emom_2min';
        } else if (requestedStrengthFormat === 'classic') {
          format = 'classic';
        }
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
          targetSets: Math.min(6, Math.max(2, Math.round(Number(ex.targetSets)) || (format === 'emom_2min' ? 5 : 4))),
          targetReps: String(ex.targetReps || (format === 'emom_2min' ? '5-6' : '8-10')).trim().slice(0, 24) || '8-10',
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
            format: (requestedStrengthFormat === 'emom_2min' ? 'emom_2min' : 'classic') as 'classic' | 'emom_2min',
            ...(requestedStrengthFormat === 'emom_2min' ? { intervalSec: 120 } : {}),
            targetSets: requestedStrengthFormat === 'emom_2min' ? 5 : 4,
            targetReps: requestedStrengthFormat === 'emom_2min' ? '5-6' : '6-8',
            suggestedWeightKg: 0,
            restSec: 120,
            cue: 'Bracing abdominal firme, profundidad controlada y subida explosiva.',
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

    const dayType = ALLOWED_DAY_TYPES.includes(body.dayType as (typeof ALLOWED_DAY_TYPES)[number])
      ? (body.dayType as (typeof ALLOWED_DAY_TYPES)[number])
      : 'legs_core';
    const strengthFormat = ALLOWED_STRENGTH_FORMATS.includes(
      body.strengthFormat as (typeof ALLOWED_STRENGTH_FORMATS)[number],
    )
      ? (body.strengthFormat as (typeof ALLOWED_STRENGTH_FORMATS)[number])
      : 'auto';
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
        ? 'ESTADO BAJO (sueño/energía bajos): bloque de fuerza mínimo y técnico (1 básico principal de 3 series a RPE 7 + 1 accesorio ligero de 2-3 series), bloque funcional aeróbico controlado (12-15 min) y explica este ajuste protector en coachRationale.'
        : readinessAvg <= 3.5
        ? 'ESTADO MODERADO: 1 básico principal (4 series o E2MOM 8-10 min a RPE 7.5-8) + 1-2 accesorios limpios (2-3 series) y bloque funcional protagonista de 14-18 min a ritmo sostenible.'
        : 'ESTADO ÓPTIMO: 1 básico principal sólido (4-5 series o E2MOM 10 min con progresión limpia de +0 a +2.5 kg en músculos frescos) + 1-2 accesorios funcionales (3 series) y bloque funcional protagonista e intenso de 16-22 min.';

    const strengthFormatDirective =
      strengthFormat === 'emom_2min'
        ? 'FORMATO DE FUERZA SOLICITADO = EMOM CADA 2 MINUTOS (E2MOM): programa el ejercicio 1 (role: "primary") OBLIGATORIAMENTE con format: "emom_2min", intervalSec: 120, restSec: 120, targetSets: 5 (E2MOM 10 min · 5 rondas cada 2:00) y targetReps de 4-6 reps técnicas. Los 1-2 accesorios (role: "accessory") van en format: "classic" (2-3 series de 8-12 reps).'
        : strengthFormat === 'classic'
        ? 'FORMATO DE FUERZA SOLICITADO = SERIES CLÁSICAS: programa el básico principal (role: "primary") y los 1-2 accesorios (role: "accessory") con format: "classic" y descansos controlados (90-120s en básico, 60-75s en accesorios).'
        : 'FORMATO DE FUERZA = AUTOMÁTICO (COACH): decide inteligentemente si el ejercicio 1 (role: "primary") va en format: "emom_2min" (intervalSec: 120, 5 rondas de 4-6 reps para sesiones de alta densidad CrossFit) o en format: "classic" (4 series de 5-8 reps). Los 1-2 accesorios van siempre en format: "classic".';

    const daySplitMap: Record<(typeof ALLOWED_DAY_TYPES)[number], string> = {
      legs_core: 'Día 1: Sentadilla y Core (básico de sentadilla + 1-2 accesorios de pierna/core)',
      push_shoulders: 'Día 2: Empuje Completo (básico de empuje pecho/hombro + 1-2 accesorios empuje/tríceps/hombro)',
      fullbody_posterior: 'Día 3: Bisagra y Potencia (básico peso muerto/RDL + 1-2 accesorios glúteo/isquios/potencia)',
      pull_v: 'Día 4: Tirón y Espalda Completa (básico tracción vertical/horizontal + 1-2 accesorios espalda/hombro posterior/bíceps)',
    };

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

    const systemInstruction = `Eres un entrenador experto en clases de CrossFit funcional y recomposición corporal Full-Body.
PERFIL Y OBJETIVO DEL ATLETA ("MARCADO Y DEFINIDO, NO MONSTRUO"):
- Busca entrenamiento completo y equilibrado de cuerpo entero (Full-Body) para recomposición corporal: perder grasa, conservar/ganar músculo magro denso y verse atlético y definido (NO hipertrofia masiva culturista ni sesgo exclusivo a espalda en V).
- PRIORIDAD DE ZONA MEDIA: Quiere potenciar específicamente el SIX-PACK (recto abdominal), los OBLICUOS y el TRANSVERSO abdominal mediante estabilidad funcional real y anti-rotación (no solo crunches clásicos).
- Reparto semanal equilibrado de 4 días: Sentadilla, Empuje, Bisagra, Tirón. Día solicitado hoy: ${daySplitMap[dayType]}.
- Filosofía de clase CrossFit (${targetDurationMin} min):
  1) Calentamiento específico (5-8 min)
  2) BLOQUE DE FUERZA COMPACTO (15-20 min): exactamente 1 ejercicio básico principal (role: "primary") + 1 a 2 accesorios complementarios (role: "accessory") — total 2 a 3 ejercicios, nunca más de 3, para dejar energía de calidad al WOD.
  3) BLOQUE FUNCIONAL PROTAGONISTA (14-22 min) estilo CrossFit con componente integrado de estabilidad de core / anti-rotación.
  4) Finisher conciso de core (4-5 min) atacando recto abdominal, oblicuos y transverso.

REGLAS ESTRICTAS DE SEGURIDAD, FORMATO Y VARIEDAD:
1. ${equipmentDirective}
2. ${strengthFormatDirective}
3. ANTI-SOBREENTRENAMIENTO: Nunca programes trabajo pesado ni alto volumen en grupos musculares marcados como "Fatigado" (<50% recuperación). Si un músculo está "En recuperación" (50-79%), solo puede aparecer como secundario suave o evitarse.
4. VARIEDAD SEMANAL ANTI-ABURRIMIENTO (CLAVE EN BLOQUE FUNCIONAL):
   - En el bloque de fuerza, mantén patrones básicos medibles para que vea progreso real de carga.
   - En el BLOQUE FUNCIONAL (campo metcon), consulta recentFunctionalHistory y EVITA REPETIR los mismos ejercicios, complejos o estructuras funcionales usadas recientemente (salvo que el atleta pida explícitamente repetir un movimiento hoy).
   - Tema funcional sugerido para esta semana (semana #${weekNumber}): ${currentWeeklyTheme}.
5. CORE FUNCIONAL, ANTI-ROTACIÓN, OBLICUOS Y TRANSVERSO (OBLIGATORIO EN TODA SESIÓN):
   - INCLUSO si el estilo funcional elegido NO es "core_stability" (por ejemplo en metabólico, 4 bloques, kettlebells, mancuernas o auto), incluye SIEMPRE al menos 1 movimiento o estación de estabilidad de core, anti-rotación o anti-flexión lateral DENTRO del propio bloque funcional (metcon.movements), rotándolo entre sesiones: ej. KB/DB Plank Pull-Through (arrastre en plancha sin rotar cadera), Renegade Rows estrictos, Suitcase Carry unilateral (paseo del granjero a 1 mano), Press Pallof con banda/polea, zancadas con carga unilateral en rack, Bear Crawl lento, Plank Shoulder Taps controlados, V-Ups o Toes-to-Bar.
   - En coreFinisher (4-5 min), combina siempre 2 estímulos complementarios para cubrir six-pack (Toes-to-Bar, Hanging Leg Raises, V-Ups, Ab Wheel), oblicuos/anti-rotación (Pallof Press con pausa, Plancha lateral dinámica, Copenhagen Plank, Suitcase Carry) y transverso profundo (Hollow Body Hold, Dead Bug con carga/banda, Plancha Serrato con retroversión pélvica, Body Saw en anillas), siempre adaptado al material disponible hoy.
6. CHECK-IN DE SUEÑO Y ENERGÍA HOY: ${readinessDirective}
7. PETICIONES Y ESPECIFICIDADES DEL ATLETA (PRIORIDAD ALTA):
   - ${functionalStyleDirectives[functionalStyle]}
   - Si specificRequests incluye peticiones concretas, DEBES integrarlas directamente y respetar cualquier restricción de material en TODA la sesión. Menciona explícitamente en coachRationale cómo integraste sus peticiones, el formato de fuerza (Series o E2MOM), el lugar (box o casa), el estímulo de core/anti-rotación y la variedad semanal.
8. MOLESTIAS: Si el atleta indica una molestia física, evita ejercicios que agraven esa articulación y menciónalo explícitamente en coachRationale.
9. ESTRUCTURA EXACTA DE LA SESIÓN (${targetDurationMin} min objetivo):
   - warmupSummary: 5-8 min de movilidad articular y activación del patrón del día incluyendo activación rápida de transverso/bracing (máx 320 caracteres).
   - strengthExercises: EXACTAMENTE 2 o 3 ejercicios: el primero siempre con role: "primary" (básico multiarticular del patrón del día) y los 1-2 restantes con role: "accessory" (equilibrio, unilateral o definición). Usa exerciseKey en snake_case ASCII sin acentos.
   - metcon: BLOQUE FUNCIONAL PROTAGONISTA de 14 a 22 minutos (o 10-14 min si el check-in es bajo o pidió sesión corta de 45 min) que incluya al menos un estímulo de estabilidad de core / anti-rotación. Usa format en ['EMOM', 'AMRAP', 'For Time', 'Tabata'].
   - coreFinisher: 1 bloque concreto de 4-5 min combinando six-pack, oblicuos (anti-rotación) y/o transverso profundo (máx 320 caracteres).
10. Responde únicamente con JSON válido siguiendo el esquema exacto. Todo el texto en español natural, directo y sin inventar métricas falsas.`;

    const userPrompt = JSON.stringify(
      {
        requestedDayType: dayType,
        requestedDayLabel: daySplitMap[dayType],
        requestedStrengthFormat: strengthFormat,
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
        input: `Genera la clase CrossFit de recomposición Full-Body para hoy (1 básico principal + 1-2 accesorios en formato ${strengthFormat === 'emom_2min' ? 'E2MOM cada 2 min' : strengthFormat === 'classic' ? 'series clásicas' : 'óptimo'} + bloque funcional protagonista) cumpliendo estrictamente el lugar/material (${trainingLocation === 'home' ? 'EN CASA' : 'BOX'}), las peticiones del atleta, la variedad semanal y el control de fatiga:\n\n${userPrompt}`,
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
      session: sanitizeGeneratedSession(parsed, dayType, targetDurationMin, strengthFormat),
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
