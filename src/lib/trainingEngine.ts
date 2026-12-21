import type {
  ActiveWorkoutDraft,
  BodyMetric,
  ConsistencyStats,
  DayType,
  ExerciseLibraryItem,
  ExerciseProgressPoint,
  ExerciseRecord,
  MonthlyBucketStats,
  MuscleGroup,
  MuscleRecoveryStatus,
  RadarAxisPoint,
  StrengthExercise,
  StrengthFormat,
  WorkoutSession,
} from '../types';

export const MUSCLE_META: Record<
  MuscleGroup,
  { label: string; shortLabel: string; recoveryWindowHours: number }
> = {
  back_lats: { label: 'Espalda y Dorsales', shortLabel: 'Espalda', recoveryWindowHours: 56 },
  shoulders_delts: { label: 'Hombros y Deltoides', shortLabel: 'Hombros', recoveryWindowHours: 48 },
  chest_push: { label: 'Pecho y Empuje', shortLabel: 'Pecho', recoveryWindowHours: 52 },
  quads: { label: 'Cuádriceps y Pierna', shortLabel: 'Cuádriceps', recoveryWindowHours: 64 },
  posterior_chain: { label: 'Cadena Posterior (Glúteo/Isquio)', shortLabel: 'Posterior', recoveryWindowHours: 64 },
  core_abs: { label: 'Core y Abdomen', shortLabel: 'Core', recoveryWindowHours: 36 },
  arms: { label: 'Bíceps y Tríceps', shortLabel: 'Brazos', recoveryWindowHours: 44 },
};

export const ALL_MUSCLES: MuscleGroup[] = [
  'back_lats',
  'shoulders_delts',
  'chest_push',
  'quads',
  'posterior_chain',
  'core_abs',
  'arms',
];

export interface RoutineTemplate {
  dayType: DayType;
  dayCode: string;
  shortTitle: string;
  title: string;
  focusTag: string;
  estimatedDurationMin: number;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  description: string;
  warmupSummary: string;
  strengthExercises: Omit<StrengthExercise, 'sets'>[];
  metcon: {
    format: 'EMOM' | 'AMRAP' | 'For Time' | 'Tabata';
    title: string;
    durationMin: number;
    description: string;
    movements: string[];
  };
  coreFinisher: string;
}

export const FOUR_DAY_ROUTINE: RoutineTemplate[] = [
  {
    dayType: 'legs_core',
    dayCode: 'Día 1',
    shortTitle: 'Sentadilla y Core',
    title: 'Día 1: Fuerza de Sentadilla + Bloque Funcional y Core',
    focusTag: '1 básico Sentadilla · 2 accesorios pierna/core · WOD funcional',
    estimatedDurationMin: 55,
    primaryMuscles: ['quads', 'core_abs'],
    secondaryMuscles: ['posterior_chain'],
    description:
      'Formato clase CrossFit: 1 básico pesado de sentadilla seguido de 2 accesorios de estabilidad unilateral y abdomen, reservando energía para el WOD funcional.',
    warmupSummary:
      '7 min: movilidad de tobillo y cadera (90/90), 2 rondas de 12 sentadillas aéreas con pausa, 10 puentes de glúteo y 20s plancha RKC.',
    strengthExercises: [
      {
        exerciseKey: 'sentadilla_trasera_barra',
        name: 'Sentadilla trasera con barra (Back Squat)',
        muscleGroup: 'quads',
        role: 'primary',
        format: 'classic',
        targetSets: 4,
        targetReps: '6-8',
        suggestedWeightKg: 80,
        restSec: 120,
        cue: 'Bracing abdominal firme antes de bajar, rompe paralelo y sube explosivo.',
      },
      {
        exerciseKey: 'sentadilla_bulgara_mancuernas',
        name: 'Sentadilla búlgara con mancuernas',
        muscleGroup: 'quads',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '10/pierna',
        suggestedWeightKg: 16,
        restSec: 75,
        cue: 'Controla el descenso y empuja con todo el pie adelantado para definir pierna y glúteo.',
      },
      {
        exerciseKey: 'rueda_abdominal_o_pallof',
        name: 'Rueda abdominal (Ab Wheel) o Press Pallof',
        muscleGroup: 'core_abs',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '10-12',
        suggestedWeightKg: 0,
        restSec: 60,
        cue: 'Retroversión pélvica continua; cero arqueo lumbar.',
      },
    ],
    metcon: {
      format: 'For Time',
      title: 'Lower Burn & Core 21-15-9',
      durationMin: 12,
      description:
        'Completa 21, 15 y 9 reps de los 3 ejercicios y cierra CADA ronda con 20m por brazo de Suitcase Carry unilateral (anti-flexión lateral) con torso recto (Time Cap 12 min).',
      movements: [
        'Wall Balls (9 kg) o Thrusters con mancuernas ligeras',
        'Box Jumps o Step-Ups rápidos (60 cm)',
        'V-Ups o Sit-Ups en AbMat (recto abdominal / six-pack)',
        'Al terminar cada ronda: 20m por brazo de Suitcase Carry unilateral (oblicuos y transverso)',
      ],
    },
    coreFinisher:
      '3 rondas: 10 Press Pallof con pausa de 2s por lado (anti-rotación oblicuos/transverso) + 25s Hollow Body Hold (transverso y six-pack).',
  },
  {
    dayType: 'push_shoulders',
    dayCode: 'Día 2',
    shortTitle: 'Empuje Completo',
    title: 'Día 2: Fuerza de Empuje + Bloque Funcional EMOM',
    focusTag: '1 básico Empuje · 2 accesorios pecho/hombro · WOD EMOM',
    estimatedDurationMin: 55,
    primaryMuscles: ['chest_push', 'shoulders_delts'],
    secondaryMuscles: ['arms', 'core_abs'],
    description:
      'Trabajo equilibrado de empuje horizontal y vertical para tono y fuerza relativa en tren superior, sin volumen excesivo antes del bloque funcional.',
    warmupSummary:
      '7 min: dislocaciones con pica, 2 rondas de 10 flexiones escapulares, 10 rotaciones externas con banda y 15s plancha lateral por lado.',
    strengthExercises: [
      {
        exerciseKey: 'press_banca_barra',
        name: 'Press de banca con barra olímpica (o mancuernas)',
        muscleGroup: 'chest_push',
        role: 'primary',
        format: 'classic',
        targetSets: 4,
        targetReps: '6-8',
        suggestedWeightKg: 70,
        restSec: 120,
        cue: 'Escápulas firmes en el banco, bajada controlada de 2s y empuje limpio.',
      },
      {
        exerciseKey: 'press_militar_barra',
        name: 'Press militar estricto con barra o mancuernas',
        muscleGroup: 'shoulders_delts',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '8-10',
        suggestedWeightKg: 40,
        restSec: 90,
        cue: 'Glúteos y abdomen apretados; bloquea alineado sobre tus orejas sin arquear lumbar.',
      },
      {
        exerciseKey: 'fondos_paralelas_o_anillas',
        name: 'Fondos en paralelas o anillas',
        muscleGroup: 'arms',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '8-12',
        suggestedWeightKg: 0,
        restSec: 75,
        cue: 'Hombros deprimidos y recorrido completo para reclutar pecho y tríceps.',
      },
    ],
    metcon: {
      format: 'EMOM',
      title: 'Upper & Anti-Rotation EMOM 12',
      durationMin: 12,
      description:
        'Cada minuto durante 12 minutos (4 rondas de 3 estaciones). En el minuto 3 prioriza cero rotación de cadera para activar oblicuos y transverso.',
      movements: [
        'Min 1: 12 Push Press con mancuernas (15-17.5 kg c/u)',
        'Min 2: 12 Burpees over dumbbell o 14 cal Assault Bike',
        'Min 3: 10 Renegade Rows (remos en plancha anti-rotación) + 20s Plancha con toque de hombros lento',
      ],
    },
    coreFinisher:
      'Tabata 4 min (20s trabajo / 10s descanso) alternando Plancha Serrato con retroversión pélvica (transverso) y Dead Bug lento con disco/mancuerna (six-pack + transverso).',
  },
  {
    dayType: 'fullbody_posterior',
    dayCode: 'Día 3',
    shortTitle: 'Bisagra y Potencia',
    title: 'Día 3: Fuerza de Bisagra de Cadera + WOD Híbrido Full-Body',
    focusTag: '1 básico Bisagra · 2 accesorios glúteo/potencia · WOD metabólico',
    estimatedDurationMin: 55,
    primaryMuscles: ['posterior_chain', 'core_abs'],
    secondaryMuscles: ['back_lats', 'quads'],
    description:
      'Desarrolla fuerza de cadena posterior, glúteo e isquios y potencia atlética con 1 levantamiento principal y 2 accesorios de transferencia directa al WOD.',
    warmupSummary:
      '7 min: 500m remo progresivo + 2 rondas de 10 buenos días con barra vacía, 8 inchworms con flexión y 10 bird-dogs controlados.',
    strengthExercises: [
      {
        exerciseKey: 'peso_muerto_rumano_barra',
        name: 'Peso muerto rumano con barra (RDL)',
        muscleGroup: 'posterior_chain',
        role: 'primary',
        format: 'classic',
        targetSets: 4,
        targetReps: '6-8',
        suggestedWeightKg: 85,
        restSec: 120,
        cue: 'Barra pegada a las piernas, cadera atrás activando dorsales e isquios con espalda neutra.',
      },
      {
        exerciseKey: 'hip_thrust_barra',
        name: 'Hip Thrust con barra o puente de glúteo unilateral',
        muscleGroup: 'posterior_chain',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '10-12',
        suggestedWeightKg: 80,
        restSec: 75,
        cue: 'Pausa de 1 segundo arriba apretando glúteos sin hiperextender la zona lumbar.',
      },
      {
        exerciseKey: 'hang_power_clean_o_kb_clean',
        name: 'Hang Power Clean con barra o KB Clean & Press',
        muscleGroup: 'posterior_chain',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '6',
        suggestedWeightKg: 50,
        restSec: 90,
        cue: 'Extensión explosiva de cadera y recepción sólida con abdomen compacto.',
      },
    ],
    metcon: {
      format: 'AMRAP',
      title: 'Box Recomp & Core Stability 14',
      durationMin: 14,
      description:
        'Circuito funcional Full-Body de 14 minutos integrando carga unilateral y anti-rotación en plancha bajo fatiga.',
      movements: [
        '10 Dumbbell Devil Press (15 kg c/u) o Burpees + KB Swing',
        '12 Zancadas alternas con kettlebell en rack unilateral (oblicuos y estabilidad pélvica)',
        '14 Cal Remo o Bike',
        '12 Kettlebell Pull-Throughs en plancha (arrastre anti-rotación sin girar cadera)',
      ],
    },
    coreFinisher:
      '3 rondas: 12 Hanging Leg Raises estrictos (six-pack) + 30s Plancha lateral dinámica por lado (oblicuos y transverso).',
  },
  {
    dayType: 'pull_v',
    dayCode: 'Día 4',
    shortTitle: 'Tirón y Espalda',
    title: 'Día 4: Fuerza de Tirón Completo + Metcon de Tracción',
    focusTag: '1 básico Tirón · 2 accesorios espalda/hombro posterior · WOD remo',
    estimatedDurationMin: 55,
    primaryMuscles: ['back_lats', 'arms'],
    secondaryMuscles: ['shoulders_delts', 'core_abs'],
    description:
      'Cierra el ciclo equilibrado con tracción vertical y horizontal, salud escapular y definición de espalda y brazos antes del WOD de tracción.',
    warmupSummary:
      '7 min: 400m remo suave + 2 rondas de 10 pull-aparts con banda, 8 retracciones escapulares colgado en barra y 20s hollow hold.',
    strengthExercises: [
      {
        exerciseKey: 'dominadas_lastradas',
        name: 'Dominadas pronas (estrictas o lastradas)',
        muscleGroup: 'back_lats',
        role: 'primary',
        format: 'classic',
        targetSets: 4,
        targetReps: '6-8',
        suggestedWeightKg: 0,
        restSec: 120,
        cue: 'Pecho a la barra, codos hacia abajo y atrás, controla 2s la bajada.',
      },
      {
        exerciseKey: 'remo_pendlay_barra',
        name: 'Remo Pendlay con barra o Remo unilateral con mancuerna',
        muscleGroup: 'back_lats',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '8-10',
        suggestedWeightKg: 60,
        restSec: 75,
        cue: 'Torso estable, tirón limpio al abdomen sin balancear la zona lumbar.',
      },
      {
        exerciseKey: 'face_pull_anillas',
        name: 'Face pull en polea o remo alto en anillas',
        muscleGroup: 'shoulders_delts',
        role: 'accessory',
        format: 'classic',
        targetSets: 3,
        targetReps: '12-15',
        suggestedWeightKg: 20,
        restSec: 60,
        cue: 'Rotación externa al final para deltoide posterior, postura y salud del hombro.',
      },
    ],
    metcon: {
      format: 'AMRAP',
      title: 'Full-Body Row & Carry Engine 12',
      durationMin: 12,
      description:
        'Máximas rondas y repeticiones en 12 minutos manteniendo el abdomen en bloque en remo, anillas y carga unilateral.',
      movements: [
        '15 cal Remo ergómetro (Concept2)',
        '12 Kettlebell Swings rusos (24 kg)',
        '10 Ring Rows explosivos en posición hollow (transverso firme)',
        '20m por brazo de Suitcase Carry unilateral (KB 20-24 kg, oblicuos anti-flexión lateral)',
      ],
    },
    coreFinisher:
      '3 rondas (descanso 45s): 10 Toes-to-Bar estrictos o elevaciones de rodillas (six-pack) + 10 Press Pallof por lado (anti-rotación oblicuos) + 25s Hollow Body Hold (transverso).',
  },
];

export function getDayTemplate(dayType: DayType): RoutineTemplate {
  return FOUR_DAY_ROUTINE.find((t) => t.dayType === dayType) ?? FOUR_DAY_ROUTINE[0];
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function estimate1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  // Epley formula
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function calculateVTaperRatio(shouldersCm?: number, waistCm?: number): number | undefined {
  if (!shouldersCm || !waistCm || waistCm <= 0) return undefined;
  return Math.round((shouldersCm / waistCm) * 100) / 100;
}

/**
 * Standard US Navy circumference body fat estimate (optional, transparent estimate).
 * For male: 495 / (1.0324 - 0.19077 * log10(waist - neck) + 0.15456 * log10(height)) - 450
 * Note: requires waist > neck and height > 0.
 */
export function calculateUsNavyBodyFat(
  sex: 'male' | 'female',
  heightCm?: number,
  waistCm?: number,
  neckCm?: number,
): number | undefined {
  if (!heightCm || !waistCm || !neckCm) return undefined;
  if (heightCm < 100 || waistCm <= neckCm + 2) return undefined;
  // For male, US Navy uses waist, neck, height. For female, hip would be needed so we skip if female without hip.
  if (sex !== 'male') return undefined;
  const denom =
    1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm);
  if (denom <= 0) return undefined;
  const pct = 495 / denom - 450;
  if (!Number.isFinite(pct) || pct < 3 || pct > 55) return undefined;
  return Math.round(pct * 10) / 10;
}

/**
 * Transparently derives estimated fat mass (kg) and lean body mass (kg) from weight and US Navy body fat %.
 * Returns undefined when body fat % is missing so no synthetic numbers are ever fabricated.
 */
export function calculateBodyCompositionMass(
  weightKg?: number,
  bodyFatPct?: number,
): { fatMassKg: number; leanMassKg: number } | undefined {
  if (
    typeof weightKg !== 'number' ||
    typeof bodyFatPct !== 'number' ||
    !Number.isFinite(weightKg) ||
    !Number.isFinite(bodyFatPct) ||
    weightKg <= 0 ||
    bodyFatPct < 3 ||
    bodyFatPct > 60
  ) {
    return undefined;
  }
  const fatMassKg = Math.round(weightKg * (bodyFatPct / 100) * 10) / 10;
  const leanMassKg = Math.round((weightKg - fatMassKg) * 10) / 10;
  return { fatMassKg, leanMassKg };
}

/**
 * Deterministic muscle recovery model based on actual logged sessions in the last 7 days.
 * Primary muscles receive full fatigue impact (scaled by RPE), secondary muscles receive 45% impact.
 * Recovery progresses linearly over each muscle's recovery window (36h to 64h).
 */
export function computeMuscleRecovery(
  sessions: WorkoutSession[],
  nowMs: number = Date.now(),
): MuscleRecoveryStatus[] {
  const recentWindowMs = 7 * 24 * 60 * 60 * 1000;
  const recent = sessions.filter((s) => nowMs - s.performedAtMs <= recentWindowMs && s.performedAtMs <= nowMs + 60000);

  return ALL_MUSCLES.map((group) => {
    const meta = MUSCLE_META[group];
    let totalFatigue = 0;
    let minHours: number | null = null;

    for (const s of recent) {
      const hoursAgo = Math.max(0, (nowMs - s.performedAtMs) / (1000 * 60 * 60));
      const isPrimary = s.primaryMuscles.includes(group);
      const isSecondary = s.secondaryMuscles.includes(group);
      if (!isPrimary && !isSecondary) continue;

      if (minHours === null || hoursAgo < minHours) {
        minHours = Math.round(hoursAgo);
      }

      const rpeFactor = Math.min(1.2, Math.max(0.65, (s.rpe || 7.5) / 8));
      const baseLoad = isPrimary ? 100 * rpeFactor : 45 * rpeFactor;
      const decay = Math.max(0, 1 - hoursAgo / meta.recoveryWindowHours);
      totalFatigue += baseLoad * decay;
    }

    const clampedFatigue = Math.min(100, Math.round(totalFatigue));
    const recoveryPct = Math.max(0, 100 - clampedFatigue);

    let status: MuscleRecoveryStatus['status'] = 'ready';
    let statusLabel: MuscleRecoveryStatus['statusLabel'] = 'Listo';
    if (recoveryPct < 50) {
      status = 'fatigued';
      statusLabel = 'Fatigado';
    } else if (recoveryPct < 80) {
      status = 'recovering';
      statusLabel = 'En recuperación';
    }

    return {
      group,
      label: meta.label,
      shortLabel: meta.shortLabel,
      recoveryPct,
      hoursSinceLast: minHours,
      status,
      statusLabel,
    };
  });
}

/**
 * Picks the optimal next day from the 4-day cycle by scoring muscle freshness + rotation recency.
 */
export function recommendNextDay(
  sessions: WorkoutSession[],
  recoveryList: MuscleRecoveryStatus[],
): { dayType: DayType; reason: string; readinessScore: number } {
  const recoveryMap = new Map(recoveryList.map((r) => [r.group, r]));
  const sorted = [...sessions].sort((a, b) => b.performedAtMs - a.performedAtMs);

  if (sorted.length === 0) {
    return {
      dayType: 'legs_core',
      reason:
        'Inicio de ciclo equilibrado: arrancamos con Día 1 (Sentadilla y Core) + bloque funcional para activar todo el cuerpo.',
      readinessScore: 100,
    };
  }

  let bestDay: DayType = 'legs_core';
  let bestScore = -Infinity;
  let bestReadiness = 100;

  for (const tpl of FOUR_DAY_ROUTINE) {
    const primaryAvg =
      tpl.primaryMuscles.reduce((acc, m) => acc + (recoveryMap.get(m)?.recoveryPct ?? 100), 0) /
      tpl.primaryMuscles.length;
    const secondaryAvg =
      tpl.secondaryMuscles.length > 0
        ? tpl.secondaryMuscles.reduce((acc, m) => acc + (recoveryMap.get(m)?.recoveryPct ?? 100), 0) /
          tpl.secondaryMuscles.length
        : 100;

    // Penalize repeating the exact last session
    const lastSession = sorted[0];
    const repeatPenalty = lastSession?.dayType === tpl.dayType ? 40 : 0;

    // Bonus for how long ago this specific day was performed
    const lastSameDay = sorted.find((s) => s.dayType === tpl.dayType);
    const daysSinceSameDay = lastSameDay
      ? Math.min(10, (Date.now() - lastSameDay.performedAtMs) / (1000 * 60 * 60 * 24))
      : 10;

    const readiness = Math.round(primaryAvg * 0.78 + secondaryAvg * 0.22);
    const score = readiness + daysSinceSameDay * 3 - repeatPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestDay = tpl.dayType;
      bestReadiness = readiness;
    }
  }

  const chosen = getDayTemplate(bestDay);
  const fatiguedMuscles = recoveryList.filter((r) => r.status === 'fatigued').map((r) => r.shortLabel);
  const readyPrimaries = chosen.primaryMuscles
    .map((m) => `${recoveryMap.get(m)?.shortLabel ?? m} (${recoveryMap.get(m)?.recoveryPct ?? 100}%)`)
    .join(', ');

  const reason =
    fatiguedMuscles.length > 0
      ? `Recomendado porque ${readyPrimaries} están frescos mientras evitamos sobrecargar ${fatiguedMuscles.join(' y ')}.`
      : `Óptimo en la rotación equilibrada de 4 días: ${readyPrimaries} listos al ${bestReadiness}% para progresar en carga.`;

  return { dayType: bestDay, reason, readinessScore: bestReadiness };
}

export function buildDraftFromTemplate(
  dayType: DayType,
  recordsMap: Map<string, ExerciseRecord>,
  customRationale?: string,
  strengthFormat: StrengthFormat = 'classic',
): ActiveWorkoutDraft {
  const tpl = getDayTemplate(dayType);
  const useEmomPrimary = strengthFormat === 'emom_2min';
  return {
    dayType: tpl.dayType,
    title: useEmomPrimary ? `${tpl.title} · Fuerza E2MOM` : tpl.title,
    source: 'template',
    estimatedDurationMin: tpl.estimatedDurationMin,
    primaryMuscles: [...tpl.primaryMuscles],
    secondaryMuscles: [...tpl.secondaryMuscles],
    warmupSummary: tpl.warmupSummary,
    coachRationale:
      customRationale ||
      `Clase estilo CrossFit ${tpl.dayCode} (${tpl.focusTag})${
        useEmomPrimary ? ' con levantamiento principal en EMOM cada 2 min (5 rondas)' : ''
      } y pesos precargados desde tu historial.`,
    strengthExercises: tpl.strengthExercises.map((ex, idx) => {
      const rec = recordsMap.get(ex.exerciseKey);
      const initialWeight = rec ? rec.lastWeightKg : ex.suggestedWeightKg ?? 0;
      const isPrimary = ex.role === 'primary' || idx === 0;
      const isEmom = useEmomPrimary && isPrimary;
      const setsCount = isEmom ? 5 : ex.targetSets;
      const targetReps = isEmom ? '5-6' : ex.targetReps;
      const defaultReps = parseInt(targetReps, 10) || 6;
      return {
        ...ex,
        role: isPrimary ? 'primary' : 'accessory',
        format: isEmom ? 'emom_2min' : 'classic',
        intervalSec: isEmom ? 120 : undefined,
        targetSets: setsCount,
        targetReps,
        restSec: isEmom ? 120 : ex.restSec,
        suggestedWeightKg: initialWeight,
        sets: Array.from({ length: setsCount }, (_, i) => ({
          setNumber: i + 1,
          weightKg: initialWeight,
          reps: rec && !isEmom ? rec.lastReps : defaultReps,
          rpe: 8,
          completed: false,
          isWarmup: false,
        })),
      };
    }),
    metcon: {
      ...tpl.metcon,
      movements: [...tpl.metcon.movements],
      resultScore: '',
      completed: false,
    },
    coreFinisher: tpl.coreFinisher,
    startedAtMs: Date.now(),
    rpe: 8,
    notes: '',
  };
}

function getMondayStart(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function computeConsistencyStats(
  sessions: WorkoutSession[],
  weeklyTarget: number = 4,
): ConsistencyStats {
  const now = new Date();
  const monday = getMondayStart(now);
  const mondayMs = monday.getTime();
  const nextMondayMs = mondayMs + 7 * 24 * 60 * 60 * 1000;

  const weekDaysTrained = [false, false, false, false, false, false, false];
  let sessionsThisWeek = 0;
  let totalVolume30dKg = 0;
  const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

  const weekCounts = new Map<number, number>();

  for (const s of sessions) {
    if (s.performedAtMs >= thirtyDaysAgoMs) {
      totalVolume30dKg += s.totalVolumeKg || 0;
    }
    const sDate = new Date(s.performedAtMs);
    const sMondayMs = getMondayStart(sDate).getTime();
    weekCounts.set(sMondayMs, (weekCounts.get(sMondayMs) || 0) + 1);

    if (s.performedAtMs >= mondayMs && s.performedAtMs < nextMondayMs) {
      sessionsThisWeek += 1;
      const dayIdx = (sDate.getDay() + 6) % 7; // Mon=0 .. Sun=6
      weekDaysTrained[dayIdx] = true;
    }
  }

  // Count consecutive weeks meeting weeklyTarget (starting from current week if met, else previous week)
  let currentWeekStreak = 0;
  let cursorMs = mondayMs;
  if ((weekCounts.get(cursorMs) || 0) >= weeklyTarget) {
    currentWeekStreak += 1;
  }
  cursorMs -= 7 * 24 * 60 * 60 * 1000;
  while ((weekCounts.get(cursorMs) || 0) >= weeklyTarget) {
    currentWeekStreak += 1;
    cursorMs -= 7 * 24 * 60 * 60 * 1000;
  }

  return {
    sessionsThisWeek,
    weeklyTarget,
    weekDaysTrained,
    currentWeekStreak,
    totalSessions: sessions.length,
    totalVolume30dKg: Math.round(totalVolume30dKg),
  };
}

export const EXERCISE_LIBRARY: ExerciseLibraryItem[] = [
  // Dorsal / Espalda en V
  {
    exerciseKey: 'dominadas_lastradas',
    name: 'Dominadas pronas (lastradas o estrictas)',
    muscleGroup: 'back_lats',
    defaultSets: 4,
    defaultReps: '6-8',
    defaultRestSec: 120,
    cue: 'Pecho a la barra, codos hacia abajo y atrás, controla 2s la bajada.',
  },
  {
    exerciseKey: 'dominadas_asistidas_banda',
    name: 'Dominadas asistidas con banda o excéntricas lentas',
    muscleGroup: 'back_lats',
    defaultSets: 4,
    defaultReps: '6-8',
    defaultRestSec: 90,
    cue: 'Baja en 3-4 segundos controlando la depresión escapular para ganar fuerza.',
  },
  {
    exerciseKey: 'jalon_pecho_polea',
    name: 'Jalón al pecho en polea (agarre medio/amplio)',
    muscleGroup: 'back_lats',
    defaultSets: 4,
    defaultReps: '8-12',
    defaultRestSec: 90,
    cue: 'Estira bien el dorsal arriba y lleva los codos hacia la cadera.',
  },
  {
    exerciseKey: 'remo_pendlay_barra',
    name: 'Remo Pendlay con barra olímpica',
    muscleGroup: 'back_lats',
    defaultSets: 4,
    defaultReps: '8-10',
    defaultRestSec: 90,
    cue: 'Torso paralelo al suelo, tirón explosivo al abdomen bajo.',
  },
  {
    exerciseKey: 'remo_unilateral_mancuerna',
    name: 'Remo unilateral con mancuerna apoyado en banco',
    muscleGroup: 'back_lats',
    defaultSets: 3,
    defaultReps: '10-12/lado',
    defaultRestSec: 75,
    cue: 'Tira hacia la cadera sin rotar el tronco para aislar el dorsal ancho.',
  },
  {
    exerciseKey: 'remo_anillas_invertido',
    name: 'Remo invertido en anillas (Ring Rows)',
    muscleGroup: 'back_lats',
    defaultSets: 3,
    defaultReps: '10-14',
    defaultRestSec: 75,
    cue: 'Cuerpo en bloque como una plancha; ajusta la inclinación para graduar dificultad.',
  },
  // Hombros / Deltoides
  {
    exerciseKey: 'press_militar_barra',
    name: 'Press militar estricto con barra de pie',
    muscleGroup: 'shoulders_delts',
    defaultSets: 4,
    defaultReps: '6-8',
    defaultRestSec: 120,
    cue: 'Abdomen y glúteos firmes, bloquea sobre las orejas sin arquear lumbar.',
  },
  {
    exerciseKey: 'press_hombro_mancuernas',
    name: 'Press de hombro con mancuernas sentado',
    muscleGroup: 'shoulders_delts',
    defaultSets: 4,
    defaultReps: '8-10',
    defaultRestSec: 90,
    cue: 'Codos ligeramente adelantados en plano escapular y recorrido completo.',
  },
  {
    exerciseKey: 'elevaciones_laterales_mancuerna',
    name: 'Elevaciones laterales estrictas (mancuerna o polea)',
    muscleGroup: 'shoulders_delts',
    defaultSets: 4,
    defaultReps: '12-15',
    defaultRestSec: 60,
    cue: 'Lleva el peso hacia fuera, pausa breve arriba sin encoger trapecios.',
  },
  {
    exerciseKey: 'face_pull_anillas',
    name: 'Face pull en polea o remo alto en anillas',
    muscleGroup: 'shoulders_delts',
    defaultSets: 3,
    defaultReps: '14-16',
    defaultRestSec: 60,
    cue: 'Rotación externa al final para deltoide posterior y salud del hombro.',
  },
  // Pecho / Empuje
  {
    exerciseKey: 'press_inclinado_mancuernas',
    name: 'Press inclinado con mancuernas (30°)',
    muscleGroup: 'chest_push',
    defaultSets: 4,
    defaultReps: '8-10',
    defaultRestSec: 90,
    cue: 'Escápulas retraídas y bajada controlada de 2 segundos.',
  },
  {
    exerciseKey: 'press_banca_barra',
    name: 'Press de banca con barra olímpica',
    muscleGroup: 'chest_push',
    defaultSets: 4,
    defaultReps: '6-8',
    defaultRestSec: 120,
    cue: 'Pies firmes en el suelo, controla la bajada al pecho medio y empuja sólido.',
  },
  {
    exerciseKey: 'fondos_paralelas_o_anillas',
    name: 'Fondos en paralelas o anillas',
    muscleGroup: 'chest_push',
    defaultSets: 3,
    defaultReps: '8-12',
    defaultRestSec: 75,
    cue: 'Hombros deprimidos, ligera inclinación frontal para pecho y tríceps.',
  },
  {
    exerciseKey: 'flexiones_lastradas_o_anillas',
    name: 'Flexiones estrictas en anillas o con pausa',
    muscleGroup: 'chest_push',
    defaultSets: 3,
    defaultReps: '10-15',
    defaultRestSec: 60,
    cue: 'Mantén línea recta de cabeza a talones y pecho al suelo.',
  },
  // Pierna / Cuádriceps
  {
    exerciseKey: 'sentadilla_trasera_barra',
    name: 'Sentadilla trasera con barra (Back Squat)',
    muscleGroup: 'quads',
    defaultSets: 4,
    defaultReps: '6-8',
    defaultRestSec: 120,
    cue: 'Bracing abdominal antes de bajar, rompe paralelo y sube explosivo.',
  },
  {
    exerciseKey: 'sentadilla_frontal_barra',
    name: 'Sentadilla frontal con barra (Front Squat)',
    muscleGroup: 'quads',
    defaultSets: 4,
    defaultReps: '6-8',
    defaultRestSec: 120,
    cue: 'Codos altos y torso vertical durante todo el descenso.',
  },
  {
    exerciseKey: 'sentadilla_goblet_kb',
    name: 'Sentadilla Goblet pesada con kettlebell',
    muscleGroup: 'quads',
    defaultSets: 3,
    defaultReps: '10-12',
    defaultRestSec: 75,
    cue: 'Ideal para cuidar espalda baja y profundizar con control.',
  },
  {
    exerciseKey: 'sentadilla_bulgara_mancuernas',
    name: 'Sentadilla búlgara con mancuernas',
    muscleGroup: 'quads',
    defaultSets: 3,
    defaultReps: '10/pierna',
    defaultRestSec: 90,
    cue: 'Empuja con todo el pie adelantado manteniendo rodilla estable.',
  },
  // Cadena Posterior
  {
    exerciseKey: 'peso_muerto_rumano_barra',
    name: 'Peso muerto rumano con barra (RDL)',
    muscleGroup: 'posterior_chain',
    defaultSets: 4,
    defaultReps: '8-10',
    defaultRestSec: 120,
    cue: 'Barra pegada a las piernas, bisagra de cadera activando dorsales e isquios.',
  },
  {
    exerciseKey: 'peso_muerto_convencional',
    name: 'Peso muerto convencional con barra',
    muscleGroup: 'posterior_chain',
    defaultSets: 4,
    defaultReps: '5',
    defaultRestSec: 150,
    cue: 'Quita holgura a la barra antes de despegar y empuja el suelo con las piernas.',
  },
  {
    exerciseKey: 'hip_thrust_barra',
    name: 'Hip Thrust con barra olímpica',
    muscleGroup: 'posterior_chain',
    defaultSets: 4,
    defaultReps: '8-12',
    defaultRestSec: 90,
    cue: 'Pausa de 1 segundo arriba apretando glúteos sin hiperextender lumbar.',
  },
  {
    exerciseKey: 'hang_power_clean_o_kb_clean',
    name: 'Hang Power Clean con barra o KB Clean & Press',
    muscleGroup: 'posterior_chain',
    defaultSets: 4,
    defaultReps: '6',
    defaultRestSec: 90,
    cue: 'Extensión explosiva de cadera y recepción sólida con core compacto.',
  },
  // Core / Six-Pack
  {
    exerciseKey: 'rueda_abdominal_o_pallof',
    name: 'Rueda abdominal (Ab Wheel) o Press Pallof',
    muscleGroup: 'core_abs',
    defaultSets: 4,
    defaultReps: '10-12',
    defaultRestSec: 60,
    cue: 'Retroversión pélvica continua; cero arqueo lumbar.',
  },
  {
    exerciseKey: 'crunch_polea_alta',
    name: 'Crunch abdominal en polea alta con cuerda',
    muscleGroup: 'core_abs',
    defaultSets: 4,
    defaultReps: '12-15',
    defaultRestSec: 60,
    cue: 'Flexiona la columna acercando costillas a la pelvis con carga progresiva.',
  },
  {
    exerciseKey: 'elevaciones_piernas_barra',
    name: 'Elevaciones de piernas o rodillas colgado en barra',
    muscleGroup: 'core_abs',
    defaultSets: 3,
    defaultReps: '10-12',
    defaultRestSec: 60,
    cue: 'Controla el descenso sin balanceo para reclutar abdomen bajo.',
  },
  // Brazos
  {
    exerciseKey: 'curl_biceps_barra_z',
    name: 'Curl de bíceps con barra o mancuernas',
    muscleGroup: 'arms',
    defaultSets: 3,
    defaultReps: '10-12',
    defaultRestSec: 60,
    cue: 'Codos fijos pegados al costado, sin impulso lumbar.',
  },
  {
    exerciseKey: 'extension_triceps_polea',
    name: 'Extensión de tríceps en polea con cuerda',
    muscleGroup: 'arms',
    defaultSets: 3,
    defaultReps: '12-15',
    defaultRestSec: 60,
    cue: 'Abre la cuerda abajo manteniendo codos estables.',
  },
];

const POWER_KEYWORDS = [
  'clean',
  'snatch',
  'swing',
  'push press',
  'thruster',
  'box jump',
  'devil press',
  'explosiv',
  'salto',
  'wall ball',
  'pendlay',
];

/**
 * Computes a transparent 6-axis stimulus profile (0-100) strictly from real logged sessions.
 * No fabricated metrics: returns empty scores when there are no sessions.
 */
export function computeTrainingRadar(
  sessions: WorkoutSession[],
  daysWindow: number | null = 30,
): { axes: RadarAxisPoint[]; dominant: string | null; lagging: string | null; sessionCount: number } {
  const cutoffMs = daysWindow ? Date.now() - daysWindow * 24 * 60 * 60 * 1000 : 0;
  const scoped = daysWindow
    ? sessions.filter((s) => s.performedAtMs >= cutoffMs)
    : sessions;

  if (scoped.length === 0) {
    return { axes: [], dominant: null, lagging: null, sessionCount: 0 };
  }

  let heavySets = 0;
  let leanToneSets = 0;
  let powerEvents = 0;
  let metconMinutes = 0;
  let coreEvents = 0;

  const CORE_BODY_ZONES: MuscleGroup[] = [
    'quads',
    'posterior_chain',
    'chest_push',
    'back_lats',
    'shoulders_delts',
    'core_abs',
  ];
  const zoneSets: Record<MuscleGroup, number> = {
    back_lats: 0,
    shoulders_delts: 0,
    chest_push: 0,
    quads: 0,
    posterior_chain: 0,
    core_abs: 0,
    arms: 0,
  };

  for (const s of scoped) {
    // Metcon resistance / aerobic-metabolic work
    const metconDone = s.metcon?.completed || Boolean(s.metcon?.resultScore?.trim());
    if (s.metcon?.durationMin) {
      metconMinutes += metconDone ? s.metcon.durationMin : s.metcon.durationMin * 0.5;
    }

    // Power detection in metcon movements
    const metconText = `${s.metcon?.title || ''} ${(s.metcon?.movements || []).join(' ')}`.toLowerCase();
    if (POWER_KEYWORDS.some((kw) => metconText.includes(kw))) {
      powerEvents += 2;
    }

    // Core finisher counts as direct core stimulus
    if (s.coreFinisher && s.coreFinisher.trim().length > 5) {
      coreEvents += 2;
      zoneSets.core_abs += 1.5;
    }

    for (const ex of s.strengthExercises) {
      const workingSets = ex.sets.filter((st) => !st.isWarmup && st.reps > 0);
      const effectiveSets = workingSets.filter((st) => st.completed);
      const usedSets = effectiveSets.length > 0 ? effectiveSets : workingSets;
      const setCount = usedSets.length;
      if (setCount === 0) continue;

      const avgReps = usedSets.reduce((acc, st) => acc + st.reps, 0) / setCount;
      const nameLower = (ex.name || '').toLowerCase();

      if (avgReps <= 8) {
        heavySets += setCount;
      }
      if (avgReps >= 8 && avgReps <= 16) {
        leanToneSets += setCount;
      } else if (avgReps >= 6 && avgReps < 8) {
        leanToneSets += setCount * 0.5;
      }

      if (POWER_KEYWORDS.some((kw) => nameLower.includes(kw)) || avgReps <= 6) {
        powerEvents += setCount * 0.7;
      }

      if (ex.muscleGroup === 'core_abs') {
        coreEvents += setCount;
      }
      if (ex.muscleGroup in zoneSets) {
        zoneSets[ex.muscleGroup] += setCount;
      }
    }
  }

  // Full-Body balance score: combines zone coverage (65%) + distribution evenness (35%)
  const zoneValues = CORE_BODY_ZONES.map((z) => zoneSets[z]);
  const activeZones = zoneValues.filter((v) => v > 0).length;
  const totalZoneSets = zoneValues.reduce((acc, v) => acc + v, 0);
  let fullBodyScore = 0;
  if (totalZoneSets > 0 && activeZones > 0) {
    const coverageRatio = activeZones / CORE_BODY_ZONES.length;
    const entropy = zoneValues.reduce((acc, v) => {
      if (v <= 0) return acc;
      const p = v / totalZoneSets;
      return acc - p * Math.log(p);
    }, 0);
    const maxEntropy = Math.log(CORE_BODY_ZONES.length);
    const evennessRatio = maxEntropy > 0 ? Math.min(1, entropy / maxEntropy) : 0;
    fullBodyScore = Math.min(100, Math.round((coverageRatio * 0.6 + evennessRatio * 0.4) * 100));
  }

  // Scale relative to session count so 100 represents strong target volume per session
  const n = Math.max(1, scoped.length);
  const normalize = (valPerSession: number, targetPerSession: number) =>
    Math.min(100, Math.round((valPerSession / targetPerSession) * 100));

  const axes: RadarAxisPoint[] = [
    {
      axis: 'Fuerza',
      score: normalize(heavySets / n, 5),
      detail: `${Math.round(heavySets)} series efectivas ≤8 reps`,
    },
    {
      axis: 'Tono Magro',
      score: normalize(leanToneSets / n, 6.5),
      detail: `${Math.round(leanToneSets)} series efectivas 8–16 reps`,
    },
    {
      axis: 'Potencia',
      score: normalize(powerEvents / n, 4),
      detail: `${Math.round(powerEvents)} bloques explosivos / olímpicos`,
    },
    {
      axis: 'Resistencia',
      score: normalize(metconMinutes / n, 13),
      detail: `${Math.round(metconMinutes)} min metabólicos (WOD)`,
    },
    {
      axis: 'Core',
      score: normalize(coreEvents / n, 4),
      detail: `${Math.round(coreEvents)} series/finishers de abdomen`,
    },
    {
      axis: 'Full-Body',
      score: fullBodyScore,
      detail: `${activeZones}/${CORE_BODY_ZONES.length} zonas corporales trabajadas en equilibrio`,
    },
  ];

  const sortedByScore = [...axes].sort((a, b) => b.score - a.score);
  return {
    axes,
    dominant: sortedByScore[0]?.axis ?? null,
    lagging: sortedByScore[sortedByScore.length - 1]?.axis ?? null,
    sessionCount: scoped.length,
  };
}

export function getLoggedExerciseOptions(
  sessions: WorkoutSession[],
  records: ExerciseRecord[],
): { exerciseKey: string; name: string; count: number }[] {
  const map = new Map<string, { name: string; count: number }>();
  for (const s of sessions) {
    for (const ex of s.strengthExercises) {
      const working = ex.sets.filter((st) => !st.isWarmup && st.reps > 0);
      if (working.length === 0) continue;
      const existing = map.get(ex.exerciseKey);
      if (existing) {
        existing.count += 1;
        existing.name = ex.name || existing.name;
      } else {
        map.set(ex.exerciseKey, { name: ex.name, count: 1 });
      }
    }
  }
  for (const r of records) {
    if (!map.has(r.exerciseKey)) {
      map.set(r.exerciseKey, { name: r.exerciseName, count: 1 });
    }
  }
  return Array.from(map.entries())
    .map(([exerciseKey, info]) => ({ exerciseKey, name: info.name, count: info.count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
}

export function computeExerciseProgression(
  sessions: WorkoutSession[],
  exerciseKey: string,
): ExerciseProgressPoint[] {
  if (!exerciseKey) return [];
  const chronological = [...sessions].sort((a, b) => a.performedAtMs - b.performedAtMs);
  const points: ExerciseProgressPoint[] = [];

  for (const s of chronological) {
    const match = s.strengthExercises.find((ex) => ex.exerciseKey === exerciseKey);
    if (!match) continue;
    const workingSets = match.sets.filter((st) => !st.isWarmup && st.reps > 0);
    if (workingSets.length === 0) continue;

    let maxWeightKg = 0;
    let best1RM = 0;
    let bestReps = 0;
    let volumeKg = 0;

    for (const st of workingSets) {
      if (st.weightKg > maxWeightKg) maxWeightKg = st.weightKg;
      if (st.reps > bestReps) bestReps = st.reps;
      const e1rm = estimate1RM(st.weightKg, st.reps);
      if (e1rm > best1RM) best1RM = e1rm;
      volumeKg += st.weightKg * st.reps;
    }

    points.push({
      dateIso: s.dateIso,
      dateLabel: s.dateIso.slice(5),
      maxWeightKg: Math.round(maxWeightKg * 10) / 10,
      best1RM: Math.round(best1RM * 10) / 10,
      bestReps,
      volumeKg: Math.round(volumeKg),
    });
  }

  return points;
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${MONTH_NAMES_ES[m - 1] || m} ${y}`;
}

export function computeMonthlyComparison(
  sessions: WorkoutSession[],
  metrics: BodyMetric[],
): { current: MonthlyBucketStats; previous: MonthlyBucketStats } {
  const now = new Date();
  const currKey = getMonthKey(now);
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevKey = getMonthKey(prevDate);

  const buildBucket = (key: string): MonthlyBucketStats => {
    const monthSessions = sessions.filter((s) => s.dateIso.startsWith(key));
    const monthMetrics = metrics.filter((m) => m.dateIso.startsWith(key));

    const totalVolumeKg = Math.round(
      monthSessions.reduce((acc, s) => acc + (s.totalVolumeKg || 0), 0),
    );
    const metconMinutes = Math.round(
      monthSessions.reduce((acc, s) => acc + (s.metcon?.durationMin || 0), 0),
    );
    const avgRpe =
      monthSessions.length > 0
        ? Math.round(
            (monthSessions.reduce((acc, s) => acc + (s.rpe || 0), 0) / monthSessions.length) * 10,
          ) / 10
        : null;

    const avgWeightKg =
      monthMetrics.length > 0
        ? Math.round(
            (monthMetrics.reduce((acc, m) => acc + m.weightKg, 0) / monthMetrics.length) * 10,
          ) / 10
        : null;

    const waistEntries = monthMetrics.filter((m) => typeof m.waistCm === 'number');
    const avgWaistCm =
      waistEntries.length > 0
        ? Math.round(
            (waistEntries.reduce((acc, m) => acc + (m.waistCm || 0), 0) / waistEntries.length) *
              10,
          ) / 10
        : null;

    return {
      monthKey: key,
      label: formatMonthLabel(key),
      sessionsCount: monthSessions.length,
      totalVolumeKg,
      metconMinutes,
      avgRpe,
      avgWeightKg,
      avgWaistCm,
    };
  };

  return {
    current: buildBucket(currKey),
    previous: buildBucket(prevKey),
  };
}

function escapeCsvCell(val: string | number | boolean | undefined | null): string {
  const str = val === undefined || val === null ? '' : String(val);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSessionsToCsv(sessions: WorkoutSession[]): void {
  const headers = [
    'Fecha',
    'Dia',
    'Titulo',
    'Origen',
    'Duracion_min',
    'RPE_sesion',
    'Volumen_efectivo_kg',
    'Ejercicio',
    'Grupo_muscular',
    'Serie',
    'Tipo_serie',
    'Peso_kg',
    'Reps',
    'RPE_serie',
    'Completada',
    'WOD_formato',
    'WOD_titulo',
    'WOD_min',
    'WOD_resultado',
    'Notas',
  ];

  const rows: string[] = [headers.join(',')];
  const sorted = [...sessions].sort((a, b) => b.performedAtMs - a.performedAtMs);

  for (const s of sorted) {
    if (s.strengthExercises.length === 0) {
      rows.push(
        [
          s.dateIso,
          s.dayType,
          s.title,
          s.source,
          s.durationMin,
          s.rpe,
          s.totalVolumeKg,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          s.metcon.format,
          s.metcon.title,
          s.metcon.durationMin,
          s.metcon.resultScore,
          s.notes,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
      continue;
    }

    for (const ex of s.strengthExercises) {
      for (const st of ex.sets) {
        rows.push(
          [
            s.dateIso,
            s.dayType,
            s.title,
            s.source,
            s.durationMin,
            s.rpe,
            s.totalVolumeKg,
            ex.name,
            MUSCLE_META[ex.muscleGroup]?.shortLabel || ex.muscleGroup,
            st.setNumber,
            st.isWarmup ? 'Calentamiento' : 'Efectiva',
            st.weightKg,
            st.reps,
            st.rpe,
            st.completed ? 'Si' : 'No',
            s.metcon.format,
            s.metcon.title,
            s.metcon.durationMin,
            s.metcon.resultScore,
            s.notes,
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    }
  }

  triggerCsvDownload(`vforge_sesiones_${getTodayIso()}.csv`, rows.join('\n'));
}

export function exportMetricsToCsv(metrics: BodyMetric[]): void {
  const headers = [
    'Fecha',
    'Peso_kg',
    'Cintura_cm',
    'Hombros_cm',
    'Pecho_cm',
    'Cuello_cm',
    'Brazo_cm',
    'Muslo_cm',
    'Grasa_est_USNavy_pct',
    'Masa_magra_est_kg',
    'Masa_grasa_est_kg',
    'Notas',
  ];

  const rows: string[] = [headers.join(',')];
  const sorted = [...metrics].sort((a, b) => b.recordedAtMs - a.recordedAtMs);

  for (const m of sorted) {
    const comp = calculateBodyCompositionMass(m.weightKg, m.estimatedBodyFatPct);
    rows.push(
      [
        m.dateIso,
        m.weightKg,
        m.waistCm ?? '',
        m.shouldersCm ?? '',
        m.chestCm ?? '',
        m.neckCm ?? '',
        m.armCm ?? '',
        m.thighCm ?? '',
        m.estimatedBodyFatPct ?? '',
        comp?.leanMassKg ?? '',
        comp?.fatMassKg ?? '',
        m.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  triggerCsvDownload(`vforge_medidas_${getTodayIso()}.csv`, rows.join('\n'));
}

