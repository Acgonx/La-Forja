export type DayType = 'pull_v' | 'legs_core' | 'push_shoulders' | 'fullbody_posterior';

export type MuscleGroup =
  | 'back_lats'
  | 'shoulders_delts'
  | 'chest_push'
  | 'quads'
  | 'posterior_chain'
  | 'core_abs'
  | 'arms';

export type MetconFormat = 'EMOM' | 'AMRAP' | 'For Time' | 'Tabata';

export type FunctionalStyle =
  | 'auto'
  | 'metabolic'
  | 'four_blocks'
  | 'kettlebell_only'
  | 'dumbbell_only'
  | 'olympic_skill'
  | 'core_stability';

export type StrengthFormat = 'auto' | 'classic' | 'emom_2min';

export type ExerciseStrengthFormat = 'classic' | 'emom_2min';

export type StrengthExerciseRole = 'primary' | 'accessory';

export type TrainingLocation = 'box' | 'home';

export interface HomeEquipmentConfig {
  items: string[];
  notes: string;
}

export type NavTab = 'today' | 'workout' | 'progress' | 'history' | 'plan';

export interface UserProfile {
  uid: string;
  displayName: string;
  heightCm: number;
  sex: 'male' | 'female';
  weeklyTarget: number;
  experienceLevel: 'beginner' | 'intermediate' | 'advanced';
  equipment: string;
  goalSummary: string;
  activeDraft?: ActiveWorkoutDraft | null;
  homeEquipment?: HomeEquipmentConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoggedSet {
  setNumber: number;
  weightKg: number;
  reps: number;
  rpe: number;
  completed: boolean;
  isWarmup?: boolean;
}

export interface StrengthExercise {
  exerciseKey: string;
  name: string;
  muscleGroup: MuscleGroup;
  role?: StrengthExerciseRole;
  format?: ExerciseStrengthFormat;
  intervalSec?: number;
  targetSets: number;
  targetReps: string;
  suggestedWeightKg?: number;
  restSec: number;
  cue?: string;
  sets: LoggedSet[];
}

export interface ExerciseLibraryItem {
  exerciseKey: string;
  name: string;
  muscleGroup: MuscleGroup;
  defaultSets: number;
  defaultReps: string;
  defaultRestSec: number;
  cue: string;
}

export interface ExerciseAlternative {
  exerciseKey: string;
  name: string;
  muscleGroup: MuscleGroup;
  category: 'regresion' | 'equivalente' | 'variante';
  categoryLabel: string;
  targetReps: string;
  suggestedWeightKg: number;
  restSec: number;
  reason: string;
  cue: string;
}

export interface MetconBlock {
  format: MetconFormat;
  title: string;
  durationMin: number;
  description: string;
  movements: string[];
  resultScore: string;
  completed: boolean;
}

export interface WorkoutSession {
  id: string;
  userId: string;
  dateIso: string;
  performedAtMs: number;
  dayType: DayType;
  title: string;
  source: 'ai' | 'template';
  durationMin: number;
  rpe: number;
  totalVolumeKg: number;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  warmupSummary: string;
  coachRationale: string;
  strengthExercises: StrengthExercise[];
  metcon: MetconBlock;
  coreFinisher: string;
  notes: string;
}

export interface ActiveWorkoutDraft {
  dayType: DayType;
  title: string;
  source: 'ai' | 'template';
  estimatedDurationMin: number;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  warmupSummary: string;
  coachRationale: string;
  strengthExercises: StrengthExercise[];
  metcon: MetconBlock;
  coreFinisher: string;
  startedAtMs: number;
  updatedAtMs?: number;
  rpe: number;
  notes: string;
}

export interface BodyMetric {
  id: string;
  userId: string;
  dateIso: string;
  recordedAtMs: number;
  weightKg: number;
  waistCm?: number;
  chestCm?: number;
  shouldersCm?: number;
  neckCm?: number;
  armCm?: number;
  thighCm?: number;
  vTaperRatio?: number;
  estimatedBodyFatPct?: number;
  notes: string;
}

export interface ExerciseRecord {
  id: string;
  userId: string;
  exerciseKey: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  lastWeightKg: number;
  lastReps: number;
  lastDateIso: string;
  bestWeightKg: number;
  bestReps: number;
  bestEstimated1RM: number;
}

export interface MuscleRecoveryStatus {
  group: MuscleGroup;
  label: string;
  shortLabel: string;
  recoveryPct: number;
  hoursSinceLast: number | null;
  status: 'ready' | 'recovering' | 'fatigued';
  statusLabel: 'Listo' | 'En recuperación' | 'Fatigado';
}

export interface ConsistencyStats {
  sessionsThisWeek: number;
  weeklyTarget: number;
  weekDaysTrained: boolean[]; // Mon..Sun
  currentWeekStreak: number;
  totalSessions: number;
  totalVolume30dKg: number;
}

export interface RadarAxisPoint {
  axis: string;
  score: number;
  detail: string;
}

export interface ExerciseProgressPoint {
  dateIso: string;
  dateLabel: string;
  maxWeightKg: number;
  best1RM: number;
  bestReps: number;
  volumeKg: number;
}

export interface MonthlyBucketStats {
  monthKey: string;
  label: string;
  sessionsCount: number;
  totalVolumeKg: number;
  metconMinutes: number;
  avgRpe: number | null;
  avgWeightKg: number | null;
  avgWaistCm: number | null;
}
