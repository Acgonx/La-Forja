import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Dumbbell,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveWorkoutDraft,
  ExerciseAlternative,
  ExerciseLibraryItem,
  ExerciseRecord,
  MuscleGroup,
  StrengthExercise,
} from '../types';
import { ALL_MUSCLES, EXERCISE_LIBRARY, MUSCLE_META } from '../lib/trainingEngine';
import { BoxTimer } from './BoxTimer';
import { StrengthEmomTimer } from './StrengthEmomTimer';
import { playFinishCue, unlockAudio } from '../lib/soundEffects';

interface ActiveSessionViewProps {
  draft: ActiveWorkoutDraft;
  recordsMap: Map<string, ExerciseRecord>;
  saving: boolean;
  saveError: string | null;
  modifyingAI: boolean;
  modifyError: string | null;
  onChangeDraft: (next: ActiveWorkoutDraft) => void;
  onModifyWithAI: (instruction: string) => Promise<void>;
  onRequestAlternatives: (
    exerciseName: string,
    muscleGroup: MuscleGroup,
    reason: string,
  ) => Promise<ExerciseAlternative[]>;
  onSaveSession: () => Promise<void>;
  onDiscardDraft: () => void;
}

const QUICK_AI_PROMPTS = [
  'Pasa el básico principal a EMOM cada 2 min',
  'Cambia el bloque funcional a 4 bloques con kettlebells',
  'Pasa toda la sesión a solo mancuernas',
];

const ALTERNATIVE_REASONS = [
  'Aún no me sale / quiero una progresión técnica',
  'Siento molestia articular al hacerlo',
  'El material está ocupado ahora mismo',
];

interface NumericCellProps {
  value: number;
  min: number;
  max: number;
  step?: string;
  integer?: boolean;
  fallback: number;
  ariaLabel: string;
  widthClass: string;
  onCommit: (val: number) => void;
}

function NumericCell({
  value,
  min,
  max,
  step,
  integer,
  fallback,
  ariaLabel,
  widthClass,
  onCommit,
}: NumericCellProps) {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  return (
    <input
      type="number"
      inputMode={integer ? 'numeric' : 'decimal'}
      step={step}
      min={min}
      max={max}
      value={text}
      aria-label={ariaLabel}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (raw.trim() === '') return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          const normalized = integer ? Math.round(parsed) : parsed;
          onCommit(Math.min(max, Math.max(min, normalized)));
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = Number(text);
        const finalVal =
          text.trim() !== '' && Number.isFinite(parsed)
            ? Math.min(max, Math.max(min, integer ? Math.round(parsed) : parsed))
            : fallback;
        setText(String(finalVal));
        onCommit(finalVal);
      }}
      className={`${widthClass} min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8]`}
    />
  );
}

function makeExerciseKey(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
  return slug || `ejercicio_${Date.now()}`;
}

export function ActiveSessionView({
  draft,
  recordsMap,
  saving,
  saveError,
  modifyingAI,
  modifyError,
  onChangeDraft,
  onModifyWithAI,
  onRequestAlternatives,
  onSaveSession,
  onDiscardDraft,
}: ActiveSessionViewProps) {
  const [restSecondsLeft, setRestSecondsLeft] = useState<number>(0);
  const [confirmDiscard, setConfirmDiscard] = useState<boolean>(false);
  const [aiInstruction, setAiInstruction] = useState<string>('');
  const prevRestRef = useRef<number>(0);

  // Manual exercise add drawer
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [addMuscleFilter, setAddMuscleFilter] = useState<MuscleGroup | 'all'>('all');
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleGroup>('back_lats');
  const [customSets, setCustomSets] = useState(4);
  const [customReps, setCustomReps] = useState('8-10');

  // Per-exercise swap / AI alternatives drawer
  const [activeSwapIdx, setActiveSwapIdx] = useState<number | null>(null);
  const [swapReason, setSwapReason] = useState(ALTERNATIVE_REASONS[0]);
  const [loadingAlts, setLoadingAlts] = useState(false);
  const [altsError, setAltsError] = useState<string | null>(null);
  const [aiAlternatives, setAiAlternatives] = useState<ExerciseAlternative[]>([]);
  const [manualSwapName, setManualSwapName] = useState('');

  useEffect(() => {
    if (prevRestRef.current > 0 && restSecondsLeft === 0) {
      playFinishCue();
    }
    prevRestRef.current = restSecondsLeft;
  }, [restSecondsLeft]);

  useEffect(() => {
    if (restSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setRestSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [restSecondsLeft > 0]);

  const handleModifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiInstruction.trim();
    if (!trimmed || modifyingAI) return;
    await onModifyWithAI(trimmed);
    setAiInstruction('');
  };

  const updateSetField = (
    exIdx: number,
    setIdx: number,
    field: 'weightKg' | 'reps' | 'rpe' | 'completed' | 'isWarmup',
    value: number | boolean,
  ) => {
    const nextExercises = draft.strengthExercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const nextSets = ex.sets.map((s, j) => (j === setIdx ? { ...s, [field]: value } : s));
      return { ...ex, sets: nextSets };
    });
    onChangeDraft({ ...draft, strengthExercises: nextExercises });
  };

  const addSet = (exIdx: number, asWarmup = false) => {
    const nextExercises = draft.strengthExercises.map((ex, i) => {
      if (i !== exIdx || ex.sets.length >= 10) return ex;
      const last = ex.sets[ex.sets.length - 1];
      const baseWeight = last ? last.weightKg : ex.suggestedWeightKg ?? 0;
      const warmupWeight = baseWeight > 0 ? Math.max(0, Math.round((baseWeight * 0.5) / 2.5) * 2.5) : 0;
      const newSet = {
        setNumber: ex.sets.length + 1,
        weightKg: asWarmup ? warmupWeight : baseWeight,
        reps: asWarmup ? 8 : last ? last.reps : 8,
        rpe: asWarmup ? 5 : last ? last.rpe : 8,
        completed: false,
        isWarmup: asWarmup,
      };
      const nextSets = asWarmup
        ? [newSet, ...ex.sets].map((st, idx) => ({ ...st, setNumber: idx + 1 }))
        : [...ex.sets, newSet];
      return {
        ...ex,
        sets: nextSets,
      };
    });
    onChangeDraft({ ...draft, strengthExercises: nextExercises });
  };

  const removeLastSet = (exIdx: number) => {
    const nextExercises = draft.strengthExercises.map((ex, i) => {
      if (i !== exIdx || ex.sets.length <= 1) return ex;
      return { ...ex, sets: ex.sets.slice(0, -1) };
    });
    onChangeDraft({ ...draft, strengthExercises: nextExercises });
  };

  const moveExercise = (exIdx: number, direction: -1 | 1) => {
    const target = exIdx + direction;
    if (target < 0 || target >= draft.strengthExercises.length) return;
    const next = [...draft.strengthExercises];
    const [moved] = next.splice(exIdx, 1);
    next.splice(target, 0, moved);
    setActiveSwapIdx((curr) =>
      curr === exIdx ? target : curr === target ? exIdx : curr,
    );
    onChangeDraft({ ...draft, strengthExercises: next });
  };

  const removeExercise = (exIdx: number) => {
    if (draft.strengthExercises.length <= 1) return;
    const next = draft.strengthExercises.filter((_, i) => i !== exIdx);
    if (activeSwapIdx === exIdx) setActiveSwapIdx(null);
    onChangeDraft({ ...draft, strengthExercises: next });
  };

  const toggleExerciseFormat = (exIdx: number) => {
    const nextExercises = draft.strengthExercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const toEmom = ex.format !== 'emom_2min';
      return {
        ...ex,
        format: (toEmom ? 'emom_2min' : 'classic') as 'classic' | 'emom_2min',
        intervalSec: toEmom ? 120 : undefined,
        restSec: toEmom ? 120 : ex.restSec || 90,
      };
    });
    onChangeDraft({ ...draft, strengthExercises: nextExercises });
  };

  const buildExerciseObject = (item: {
    exerciseKey: string;
    name: string;
    muscleGroup: MuscleGroup;
    targetSets: number;
    targetReps: string;
    suggestedWeightKg?: number;
    restSec: number;
    cue?: string;
  }): StrengthExercise => {
    const rec = recordsMap.get(item.exerciseKey);
    const startWeight = rec ? rec.lastWeightKg : item.suggestedWeightKg ?? 0;
    const defaultReps = parseInt(item.targetReps, 10) || rec?.lastReps || 8;
    return {
      exerciseKey: item.exerciseKey,
      name: item.name,
      muscleGroup: item.muscleGroup,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      suggestedWeightKg: startWeight,
      restSec: item.restSec,
      cue: item.cue || '',
      sets: Array.from({ length: item.targetSets }, (_, i) => ({
        setNumber: i + 1,
        weightKg: startWeight,
        reps: defaultReps,
        rpe: 8,
        completed: false,
        isWarmup: false,
      })),
    };
  };

  const handleAddFromLibrary = (item: ExerciseLibraryItem) => {
    if (draft.strengthExercises.length >= 10) return;
    const nextEx = buildExerciseObject({
      exerciseKey: item.exerciseKey,
      name: item.name,
      muscleGroup: item.muscleGroup,
      targetSets: item.defaultSets,
      targetReps: item.defaultReps,
      restSec: item.defaultRestSec,
      cue: item.cue,
    });
    onChangeDraft({
      ...draft,
      strengthExercises: [...draft.strengthExercises, nextEx],
    });
    setShowAddPanel(false);
  };

  const handleAddCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed || draft.strengthExercises.length >= 10) return;
    const nextEx = buildExerciseObject({
      exerciseKey: makeExerciseKey(trimmed),
      name: trimmed.slice(0, 100),
      muscleGroup: customMuscle,
      targetSets: Math.min(6, Math.max(1, customSets)),
      targetReps: customReps.trim().slice(0, 24) || '8-10',
      restSec: 90,
    });
    onChangeDraft({
      ...draft,
      strengthExercises: [...draft.strengthExercises, nextEx],
    });
    setCustomName('');
    setShowAddPanel(false);
  };

  const applySwapExercise = (
    exIdx: number,
    replacement: {
      exerciseKey: string;
      name: string;
      muscleGroup: MuscleGroup;
      targetReps: string;
      suggestedWeightKg?: number;
      restSec: number;
      cue?: string;
    },
  ) => {
    const current = draft.strengthExercises[exIdx];
    const nextEx = buildExerciseObject({
      exerciseKey: replacement.exerciseKey,
      name: replacement.name,
      muscleGroup: replacement.muscleGroup,
      targetSets: current?.targetSets || 4,
      targetReps: replacement.targetReps,
      suggestedWeightKg: replacement.suggestedWeightKg,
      restSec: replacement.restSec,
      cue: replacement.cue,
    });
    const nextExercises = draft.strengthExercises.map((ex, i) => (i === exIdx ? nextEx : ex));
    onChangeDraft({ ...draft, strengthExercises: nextExercises });
    setActiveSwapIdx(null);
    setAiAlternatives([]);
    setAltsError(null);
    setManualSwapName('');
  };

  const openSwapPanel = (exIdx: number) => {
    if (activeSwapIdx === exIdx) {
      setActiveSwapIdx(null);
      return;
    }
    setActiveSwapIdx(exIdx);
    setAiAlternatives([]);
    setAltsError(null);
    setManualSwapName('');
    setSwapReason(ALTERNATIVE_REASONS[0]);
  };

  const handleFetchAiAlternatives = async (ex: StrengthExercise) => {
    setLoadingAlts(true);
    setAltsError(null);
    try {
      const results = await onRequestAlternatives(ex.name, ex.muscleGroup, swapReason);
      setAiAlternatives(results);
    } catch (err: unknown) {
      setAltsError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar las alternativas de IA ahora mismo.',
      );
    } finally {
      setLoadingAlts(false);
    }
  };

  const effectiveCompletedCount = draft.strengthExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => !s.isWarmup && s.completed).length,
    0,
  );
  const effectiveTotalCount = draft.strengthExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => !s.isWarmup).length,
    0,
  );
  const warmupCount = draft.strengthExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.isWarmup).length,
    0,
  );

  const liveVolumeKg = Math.round(
    draft.strengthExercises.reduce(
      (acc, ex) =>
        acc +
        ex.sets.reduce(
          (sAcc, s) => sAcc + (!s.isWarmup && s.completed ? s.weightKg * s.reps : 0),
          0,
        ),
      0,
    ),
  );

  const filteredLibrary =
    addMuscleFilter === 'all'
      ? EXERCISE_LIBRARY
      : EXERCISE_LIBRARY.filter((item) => item.muscleGroup === addMuscleFilter);

  return (
    <div className="space-y-6 sm:space-y-8 pb-8 sm:pb-16">
      {/* Header Summary + Inline AI Modifier */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs text-[#38BDF8] font-medium">
              {draft.source === 'ai' ? 'Generada con IA según tu fatiga' : 'Plantilla del ciclo 4D'} ·{' '}
              {draft.estimatedDurationMin} min estimados
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
              {draft.title}
            </h2>
            <p className="text-xs text-[#8FA6C4]">
              Foco primario:{' '}
              {draft.primaryMuscles.map((m) => MUSCLE_META[m]?.shortLabel || m).join(' · ')}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {confirmDiscard ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onDiscardDraft}
                  className="px-3.5 py-2 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-400 min-h-[42px] whitespace-nowrap"
                >
                  Sí, eliminar rutina
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="px-3 py-2 rounded-lg border border-[#1E2E47] text-xs text-[#8FA6C4] hover:text-[#F1F5F9] min-h-[42px]"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 hover:border-rose-400 transition-colors min-h-[42px] whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar rutina
              </button>
            )}
          </div>
        </div>

        {draft.coachRationale && (
          <div className="pt-4 border-t border-[#1E2E47] text-sm text-[#CBD5E1] leading-relaxed">
            <span className="text-xs font-semibold text-[#8FA6C4] block mb-1">
              Criterio anti-sobreentrenamiento y estado hoy
            </span>
            {draft.coachRationale}
          </div>
        )}

        {/* Modify Session via AI Instruction */}
        <form
          onSubmit={handleModifySubmit}
          className="pt-4 border-t border-[#1E2E47] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ai-modify-input"
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#38BDF8]"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              Modificar este entrenamiento con una instrucción a la IA
            </label>
            <span className="text-[11px] text-[#8FA6C4]">
              Conserva tus series ya marcadas en ejercicios que no cambien
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="ai-modify-input"
              type="text"
              maxLength={400}
              disabled={modifyingAI}
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder="Ej. Cambia el bloque funcional a 4 bloques, mete cleans, usa solo kettlebells o evita impacto..."
              className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#060A12] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
            />
            <button
              type="submit"
              disabled={modifyingAI || !aiInstruction.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0EA5E9] text-[#03111F] text-sm font-bold hover:bg-[#38BDF8] disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
            >
              {modifyingAI ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Ajustando...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Aplicar ajuste
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {QUICK_AI_PROMPTS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={modifyingAI}
                onClick={() => setAiInstruction(preset)}
                className="px-3 py-1.5 rounded-md bg-[#060A12] border border-[#1E2E47] text-xs text-left text-[#8FA6C4] hover:text-[#F1F5F9] hover:border-[#38BDF8]/60 transition-colors min-h-[36px]"
              >
                {preset}
              </button>
            ))}
          </div>

          {modifyError && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#131E31] border border-[#38BDF8]/50 text-xs text-[#BAE6FD]">
              <AlertCircle className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
              <span>{modifyError}</span>
            </div>
          )}
        </form>

        <div className="pt-4 border-t border-[#1E2E47] flex flex-wrap items-center justify-between gap-4 text-xs font-mono-tabular">
          <span className="text-[#8FA6C4]">
            Efectivas:{' '}
            <strong className="text-[#F1F5F9]">
              {effectiveCompletedCount}/{effectiveTotalCount}
            </strong>
            {warmupCount > 0 && <span className="text-[#7DD3FC]"> · {warmupCount} calent.</span>}
          </span>
          <span className="text-[#8FA6C4]">
            Volumen efectivo:{' '}
            <strong className="text-[#F1F5F9]">{liveVolumeKg.toLocaleString('es-ES')} kg</strong>
          </span>
          {restSecondsLeft > 0 ? (
            <div className="inline-flex items-center gap-2 text-[#38BDF8] font-semibold">
              <Clock className="w-3.5 h-3.5" />
              <span>
                Descanso: {Math.floor(restSecondsLeft / 60)}:
                {String(restSecondsLeft % 60).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => {
                  prevRestRef.current = 0;
                  setRestSecondsLeft(0);
                }}
                className="text-[#8FA6C4] hover:text-[#F1F5F9] underline ml-1"
              >
                Omitir
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[#8FA6C4]">Descanso rápido:</span>
              {[60, 90, 120].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setRestSecondsLeft(sec);
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#060A12] border border-[#1E2E47] text-[#F1F5F9] hover:border-[#38BDF8] transition-colors min-h-[36px]"
                >
                  {sec}s
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Block 01: Warmup */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-4 sm:p-6 space-y-2">
        <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
          01. Calentamiento y activación
        </h3>
        <p className="text-sm text-[#CBD5E1] leading-relaxed">{draft.warmupSummary}</p>
      </section>

      {/* Block 02: Strength Progressive Overload + Manual Controls + AI Alternatives */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Dumbbell className="w-5 h-5 text-[#38BDF8]" />
            <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
              02. Bloque de fuerza progresiva
            </h3>
          </div>
          <button
            type="button"
            disabled={draft.strengthExercises.length >= 10}
            onClick={() => setShowAddPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#38BDF8]/50 bg-[#0C1320] text-xs font-semibold text-[#38BDF8] hover:bg-[#131E31] disabled:opacity-40 transition-colors min-h-[40px] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddPanel ? 'Cerrar catálogo' : 'Añadir ejercicio manual'}
          </button>
        </div>

        {/* Manual Add Exercise Drawer */}
        {showAddPanel && (
          <div className="bg-[#0C1320] border border-[#38BDF8]/50 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#F1F5F9]">
                Añadir ejercicio a esta sesión (sin esperar a la IA)
              </p>
              <button
                type="button"
                onClick={() => setShowAddPanel(false)}
                className="text-xs text-[#8FA6C4] hover:text-[#F1F5F9]"
              >
                Cerrar
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setAddMuscleFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap min-h-[34px] ${
                  addMuscleFilter === 'all'
                    ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                    : 'bg-[#060A12] border border-[#1E2E47] text-[#8FA6C4] hover:text-[#F1F5F9]'
                }`}
              >
                Todos
              </button>
              {ALL_MUSCLES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setAddMuscleFilter(m)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap min-h-[34px] ${
                    addMuscleFilter === m
                      ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                      : 'bg-[#060A12] border border-[#1E2E47] text-[#8FA6C4] hover:text-[#F1F5F9]'
                  }`}
                >
                  {MUSCLE_META[m].shortLabel}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
              {filteredLibrary.map((item) => (
                <button
                  key={item.exerciseKey}
                  type="button"
                  onClick={() => handleAddFromLibrary(item)}
                  className="text-left p-3 rounded-lg bg-[#060A12] border border-[#1E2E47] hover:border-[#38BDF8] transition-colors space-y-0.5"
                >
                  <p className="text-xs font-semibold text-[#F1F5F9] line-clamp-1">{item.name}</p>
                  <p className="text-[11px] font-mono-tabular text-[#8FA6C4]">
                    {MUSCLE_META[item.muscleGroup].shortLabel} · {item.defaultSets}×{item.defaultReps}
                  </p>
                </button>
              ))}
            </div>

            <form
              onSubmit={handleAddCustomExercise}
              className="pt-3 border-t border-[#1E2E47] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-5 space-y-1">
                <label className="block text-[11px] text-[#8FA6C4]">
                  O escribe un ejercicio propio
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Ej. Remo Gironda agarre estrecho"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] text-xs text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-[11px] text-[#8FA6C4]">Grupo</label>
                <select
                  value={customMuscle}
                  onChange={(e) => setCustomMuscle(e.target.value as MuscleGroup)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#060A12] border border-[#1E2E47] text-xs text-[#F1F5F9]"
                >
                  {ALL_MUSCLES.map((m) => (
                    <option key={m} value={m}>
                      {MUSCLE_META[m].shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-[11px] text-[#8FA6C4]">Series / Reps</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={customSets}
                    onChange={(e) => setCustomSets(Math.min(6, Math.max(1, Number(e.target.value) || 3)))}
                    className="w-12 min-h-[40px] px-2 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-xs text-[#F1F5F9] text-center"
                  />
                  <input
                    type="text"
                    maxLength={16}
                    value={customReps}
                    onChange={(e) => setCustomReps(e.target.value)}
                    className="flex-1 min-w-0 min-h-[40px] px-2 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-xs text-[#F1F5F9]"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={!customName.trim()}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#38BDF8] text-[#03111F] text-xs font-bold hover:bg-[#7DD3FC] disabled:opacity-40 whitespace-nowrap"
                >
                  Añadir
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="space-y-4">
          {draft.strengthExercises.map((ex, exIdx) => {
            const prevRecord = recordsMap.get(ex.exerciseKey);
            const isSwapOpen = activeSwapIdx === exIdx;
            const isPrimary = ex.role === 'primary' || exIdx === 0;
            const isEmom = ex.format === 'emom_2min';
            const workingSetsCount = Math.max(
              1,
              ex.sets.filter((st) => !st.isWarmup).length || ex.targetSets,
            );
            const sameMuscleLibrary = EXERCISE_LIBRARY.filter(
              (item) => item.muscleGroup === ex.muscleGroup && item.exerciseKey !== ex.exerciseKey,
            );

            return (
              <div
                key={`${ex.exerciseKey}_${exIdx}`}
                className={`bg-[#0C1320] border rounded-xl p-4 sm:p-5 space-y-4 ${
                  isPrimary ? 'border-[#38BDF8]/45' : 'border-[#1E2E47]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          isPrimary ? 'text-[#38BDF8]' : 'text-[#8FA6C4]'
                        }`}
                      >
                        {isPrimary ? 'Básico principal' : 'Accesorio'}
                      </span>
                      <span className="text-[#1E2E47]">·</span>
                      <span className="font-mono-tabular text-[#7DD3FC]">
                        {isEmom
                          ? `E2MOM ${workingSetsCount * 2}' (${workingSetsCount} rondas cada 2:00)`
                          : 'Series clásicas'}
                      </span>
                    </div>
                    <h4 className="text-base font-semibold text-[#F1F5F9]">{ex.name}</h4>
                    <p className="text-xs text-[#8FA6C4] font-mono-tabular">
                      {MUSCLE_META[ex.muscleGroup]?.shortLabel || ex.muscleGroup} · Objetivo{' '}
                      {ex.targetSets} × {ex.targetReps}
                      {isEmom ? ' · Salida cada 2:00' : ` · Descanso ${ex.restSec}s`}
                    </p>
                    {ex.cue && <p className="text-xs text-[#A5B8D0] pt-0.5">{ex.cue}</p>}
                  </div>

                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => toggleExerciseFormat(exIdx)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap ${
                          isEmom
                            ? 'bg-[#131E31] border-[#38BDF8] text-[#38BDF8] font-semibold'
                            : 'bg-[#060A12] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8] hover:text-[#F1F5F9]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {isEmom ? 'Pasar a Series' : 'Modo E2MOM 2\''}
                      </button>
                      <button
                        type="button"
                        onClick={() => openSwapPanel(exIdx)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap ${
                          isSwapOpen
                            ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F] font-semibold'
                            : 'bg-[#060A12] border-[#1E2E47] text-[#38BDF8] hover:border-[#38BDF8]'
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Alternativas / Cambiar
                      </button>
                      <button
                        type="button"
                        disabled={exIdx === 0}
                        onClick={() => moveExercise(exIdx, -1)}
                        aria-label={`Subir ${ex.name}`}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#060A12] border border-[#1E2E47] text-[#8FA6C4] hover:text-[#38BDF8] hover:border-[#38BDF8] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={exIdx === draft.strengthExercises.length - 1}
                        onClick={() => moveExercise(exIdx, 1)}
                        aria-label={`Bajar ${ex.name}`}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#060A12] border border-[#1E2E47] text-[#8FA6C4] hover:text-[#38BDF8] hover:border-[#38BDF8] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {draft.strengthExercises.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeExercise(exIdx)}
                          aria-label={`Eliminar ${ex.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#060A12] border border-[#1E2E47] text-[#8FA6C4] hover:text-[#38BDF8] hover:border-[#38BDF8]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="text-xs font-mono-tabular text-left sm:text-right">
                      {prevRecord ? (
                        <div className="space-y-0.5">
                          <p className="text-[#38BDF8]">
                            Última vez: {prevRecord.lastWeightKg} kg × {prevRecord.lastReps}
                          </p>
                          {prevRecord.bestEstimated1RM > 0 && (
                            <p className="text-[#8FA6C4]">
                              Mejor 1RM est: {prevRecord.bestEstimated1RM} kg
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-[#8FA6C4]">
                          {ex.suggestedWeightKg && ex.suggestedWeightKg > 0
                            ? `Sugerido: ${ex.suggestedWeightKg} kg`
                            : 'Peso corporal / Primera marca'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {isEmom && (
                  <StrengthEmomTimer
                    totalRounds={workingSetsCount}
                    intervalSec={ex.intervalSec || 120}
                  />
                )}

                {/* Inline Swap + AI Alternatives / Progressions Drawer */}
                {isSwapOpen && (
                  <div className="p-4 rounded-lg bg-[#060A12] border border-[#38BDF8]/40 space-y-4">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#38BDF8]">
                        ¿No te sale este ejercicio o prefieres cambiarlo?
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ALTERNATIVE_REASONS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setSwapReason(r)}
                            className={`px-2.5 py-1.5 rounded-md text-[11px] transition-colors min-h-[32px] ${
                              swapReason === r
                                ? 'bg-[#131E31] border border-[#38BDF8] text-[#F1F5F9]'
                                : 'bg-[#0C1320] border border-[#1E2E47] text-[#8FA6C4] hover:text-[#F1F5F9]'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={220}
                          value={swapReason}
                          onChange={(e) => setSwapReason(e.target.value)}
                          placeholder="Describe tu motivo (ej. me cuesta la dominada estricta, molestia de muñeca...)"
                          className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#0C1320] border border-[#1E2E47] text-xs text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
                        />
                        <button
                          type="button"
                          disabled={loadingAlts}
                          onClick={() => void handleFetchAiAlternatives(ex)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#38BDF8] text-[#03111F] text-xs font-bold hover:bg-[#7DD3FC] disabled:opacity-50 min-h-[40px] whitespace-nowrap shrink-0"
                        >
                          {loadingAlts ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Buscando...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Pedir 3 alternativas IA
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {altsError && (
                      <p className="text-xs text-[#BAE6FD] bg-[#131E31] border border-[#38BDF8]/40 rounded-lg px-3 py-2">
                        {altsError}
                      </p>
                    )}

                    {aiAlternatives.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-[#8FA6C4]">
                          Opciones recomendadas por la IA (pulsa para sustituir):
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {aiAlternatives.map((alt) => (
                            <div
                              key={alt.exerciseKey}
                              className="p-3 rounded-lg bg-[#0C1320] border border-[#1E2E47] flex flex-col justify-between gap-2.5"
                            >
                              <div className="space-y-1">
                                <span className="text-[11px] font-semibold text-[#38BDF8]">
                                  {alt.categoryLabel}
                                </span>
                                <p className="text-xs font-semibold text-[#F1F5F9]">{alt.name}</p>
                                <p className="text-[11px] text-[#8FA6C4] leading-relaxed">
                                  {alt.reason}
                                </p>
                                <p className="text-[11px] font-mono-tabular text-[#7DD3FC]">
                                  {alt.targetReps} reps · Descanso {alt.restSec}s
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => applySwapExercise(exIdx, alt)}
                                className="w-full py-2 rounded-md bg-[#0EA5E9] text-[#03111F] text-xs font-bold hover:bg-[#38BDF8] min-h-[36px]"
                              >
                                Usar esta alternativa
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Instant manual swap without waiting for AI */}
                    <div className="pt-3 border-t border-[#1E2E47] space-y-2.5">
                      <p className="text-[11px] font-semibold text-[#8FA6C4]">
                        Sustitución manual instantánea ({MUSCLE_META[ex.muscleGroup]?.shortLabel}):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {sameMuscleLibrary.map((lib) => (
                          <button
                            key={lib.exerciseKey}
                            type="button"
                            onClick={() =>
                              applySwapExercise(exIdx, {
                                exerciseKey: lib.exerciseKey,
                                name: lib.name,
                                muscleGroup: lib.muscleGroup,
                                targetReps: lib.defaultReps,
                                restSec: lib.defaultRestSec,
                                cue: lib.cue,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-md bg-[#0C1320] border border-[#1E2E47] text-xs text-[#F1F5F9] hover:border-[#38BDF8] min-h-[34px]"
                          >
                            {lib.name}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={100}
                          value={manualSwapName}
                          onChange={(e) => setManualSwapName(e.target.value)}
                          placeholder="O escribe el nombre exacto de otro ejercicio..."
                          className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#0C1320] border border-[#1E2E47] text-xs text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
                        />
                        <button
                          type="button"
                          disabled={!manualSwapName.trim()}
                          onClick={() =>
                            applySwapExercise(exIdx, {
                              exerciseKey: makeExerciseKey(manualSwapName.trim()),
                              name: manualSwapName.trim(),
                              muscleGroup: ex.muscleGroup,
                              targetReps: ex.targetReps,
                              restSec: ex.restSec,
                              cue: '',
                            })
                          }
                          className="px-3.5 rounded-lg border border-[#38BDF8]/60 text-xs font-semibold text-[#38BDF8] hover:bg-[#131E31] disabled:opacity-40 min-h-[38px] whitespace-nowrap"
                        >
                          Cambiar ahora
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Mobile Sets Cards (<640px, zero horizontal scroll for iPhone) */}
                <div className="sm:hidden space-y-2.5">
                  {ex.sets.map((s, setIdx) => (
                    <div
                      key={s.setNumber}
                      className={`rounded-lg border p-3 space-y-2.5 transition-colors ${
                        s.isWarmup
                          ? 'bg-[#060A12]/70 border-[#1E2E47]'
                          : s.completed
                          ? 'bg-[#0EA5E9]/10 border-[#38BDF8]/60'
                          : 'bg-[#060A12] border-[#1E2E47]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-xs font-semibold text-[#8FA6C4] w-7">
                            {s.isWarmup ? 'C' : `#${s.setNumber}`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSetField(exIdx, setIdx, 'isWarmup', !s.isWarmup)
                            }
                            className={`min-h-[38px] px-3 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                              s.isWarmup
                                ? 'bg-[#131E31] border-[#1E2E47] text-[#8FA6C4]'
                                : 'bg-[#0C1320] border-[#38BDF8]/50 text-[#38BDF8]'
                            }`}
                          >
                            {s.isWarmup ? 'Calent.' : 'Efectiva'}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            unlockAudio();
                            const nextDone = !s.completed;
                            updateSetField(exIdx, setIdx, 'completed', nextDone);
                            if (nextDone && !s.isWarmup) {
                              setRestSecondsLeft(ex.restSec || 90);
                            }
                          }}
                          aria-label={`Marcar serie ${s.setNumber} completada`}
                          className={`min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                            s.completed
                              ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F]'
                              : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4]'
                          }`}
                        >
                          <Check className="w-4 h-4 stroke-[2.5]" />
                          <span>{s.completed ? 'Hecha' : 'Marcar'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <span className="block text-[11px] text-[#8FA6C4]">Peso (kg)</span>
                          <NumericCell
                            value={s.weightKg}
                            min={0}
                            max={600}
                            step="0.5"
                            fallback={0}
                            widthClass="w-full text-center"
                            ariaLabel={`Peso serie ${s.setNumber} de ${ex.name}`}
                            onCommit={(val) => updateSetField(exIdx, setIdx, 'weightKg', val)}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="block text-[11px] text-[#8FA6C4]">Reps</span>
                          <NumericCell
                            value={s.reps}
                            min={0}
                            max={200}
                            integer
                            fallback={0}
                            widthClass="w-full text-center"
                            ariaLabel={`Repeticiones serie ${s.setNumber} de ${ex.name}`}
                            onCommit={(val) => updateSetField(exIdx, setIdx, 'reps', val)}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="block text-[11px] text-[#8FA6C4]">RPE</span>
                          <NumericCell
                            value={s.rpe}
                            min={1}
                            max={10}
                            step="0.5"
                            fallback={8}
                            widthClass="w-full text-center"
                            ariaLabel={`RPE serie ${s.setNumber} de ${ex.name}`}
                            onCommit={(val) => updateSetField(exIdx, setIdx, 'rpe', val)}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop / Tablet Sets Table (>=640px) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#1E2E47] text-[11px] text-[#8FA6C4] font-medium">
                        <th className="py-2 pr-2 w-10">Serie</th>
                        <th className="py-2 px-2 w-24">Tipo</th>
                        <th className="py-2 px-2">Peso (kg)</th>
                        <th className="py-2 px-2">Reps</th>
                        <th className="py-2 px-2">RPE</th>
                        <th className="py-2 pl-2 text-right w-20">Hecha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2E47]/60">
                      {ex.sets.map((s, setIdx) => (
                        <tr
                          key={s.setNumber}
                          className={
                            s.isWarmup
                              ? 'bg-[#060A12]/60'
                              : s.completed
                              ? 'bg-[#0EA5E9]/10'
                              : undefined
                          }
                        >
                          <td className="py-2.5 pr-2 font-mono-tabular text-xs text-[#8FA6C4]">
                            {s.isWarmup ? 'C' : `#${s.setNumber}`}
                          </td>
                          <td className="py-2 px-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateSetField(exIdx, setIdx, 'isWarmup', !s.isWarmup)
                              }
                              title="Alternar entre serie de calentamiento y serie efectiva"
                              className={`min-h-[36px] px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                                s.isWarmup
                                  ? 'bg-[#131E31] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]'
                                  : 'bg-[#060A12] border-[#38BDF8]/50 text-[#38BDF8] hover:border-[#7DD3FC]'
                              }`}
                            >
                              {s.isWarmup ? 'Calent.' : 'Efectiva'}
                            </button>
                          </td>
                          <td className="py-2 px-2">
                            <NumericCell
                              value={s.weightKg}
                              min={0}
                              max={600}
                              step="0.5"
                              fallback={0}
                              widthClass="w-24"
                              ariaLabel={`Peso serie ${s.setNumber} de ${ex.name}`}
                              onCommit={(val) => updateSetField(exIdx, setIdx, 'weightKg', val)}
                            />
                          </td>
                          <td className="py-2 px-2">
                            <NumericCell
                              value={s.reps}
                              min={0}
                              max={200}
                              integer
                              fallback={0}
                              widthClass="w-20"
                              ariaLabel={`Repeticiones serie ${s.setNumber} de ${ex.name}`}
                              onCommit={(val) => updateSetField(exIdx, setIdx, 'reps', val)}
                            />
                          </td>
                          <td className="py-2 px-2">
                            <NumericCell
                              value={s.rpe}
                              min={1}
                              max={10}
                              step="0.5"
                              fallback={8}
                              widthClass="w-16"
                              ariaLabel={`RPE serie ${s.setNumber} de ${ex.name}`}
                              onCommit={(val) => updateSetField(exIdx, setIdx, 'rpe', val)}
                            />
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                unlockAudio();
                                const nextDone = !s.completed;
                                updateSetField(exIdx, setIdx, 'completed', nextDone);
                                if (nextDone && !s.isWarmup) {
                                  setRestSecondsLeft(ex.restSec || 90);
                                }
                              }}
                              aria-label={`Marcar serie ${s.setNumber} completada`}
                              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border transition-colors ${
                                s.completed
                                  ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F]'
                                  : 'bg-[#060A12] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]'
                              }`}
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E2E47]/70">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addSet(exIdx, false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-[#F1F5F9] bg-[#060A12] border border-[#1E2E47] hover:border-[#38BDF8] min-h-[36px] whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Serie efectiva
                    </button>
                    <button
                      type="button"
                      onClick={() => addSet(exIdx, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-[#8FA6C4] bg-[#060A12] border border-[#1E2E47] hover:text-[#38BDF8] hover:border-[#38BDF8] min-h-[36px] whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Calentamiento
                    </button>
                    {ex.sets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLastSet(exIdx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-[#8FA6C4] hover:text-[#38BDF8] min-h-[36px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Quitar
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      setRestSecondsLeft(ex.restSec || 90);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#8FA6C4] hover:text-[#38BDF8] font-mono-tabular min-h-[36px]"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Descanso {ex.restSec}s
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Block 03: Flexible Functional Block + Integrated Box Timer */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Flame className="w-5 h-5 text-[#38BDF8]" />
              <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
                03. Bloque funcional · {draft.metcon.title}
              </h3>
            </div>
            <p className="text-xs font-mono-tabular text-[#8FA6C4]">
              Cronómetro {draft.metcon.format} · {draft.metcon.durationMin} minutos
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#F1F5F9] cursor-pointer min-h-[40px]">
            <input
              type="checkbox"
              checked={draft.metcon.completed}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  metcon: { ...draft.metcon, completed: e.target.checked },
                })
              }
              className="accent-[#38BDF8] w-4 h-4"
            />
            Bloque funcional completado
          </label>
        </div>

        <p className="text-sm text-[#CBD5E1] leading-relaxed">{draft.metcon.description}</p>

        {draft.metcon.movements.length > 0 && (
          <ul className="space-y-2 py-3 border-y border-[#1E2E47]">
            {draft.metcon.movements.map((mov, idx) => (
              <li key={idx} className="text-sm text-[#F1F5F9] flex items-baseline gap-3">
                <span className="font-mono-tabular text-xs text-[#38BDF8] shrink-0">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span>{mov}</span>
              </li>
            ))}
          </ul>
        )}

        <BoxTimer
          initialFormat={draft.metcon.format}
          initialDurationMin={draft.metcon.durationMin}
          onCaptureTime={(formatted) =>
            onChangeDraft({
              ...draft,
              metcon: { ...draft.metcon, resultScore: formatted, completed: true },
            })
          }
        />

        <div className="space-y-2">
          <label htmlFor="wod-score" className="block text-xs font-medium text-[#8FA6C4]">
            Resultado del bloque funcional (rondas, bloques completados, tiempo o carga)
          </label>
          <input
            id="wod-score"
            type="text"
            maxLength={120}
            value={draft.metcon.resultScore}
            onChange={(e) =>
              onChangeDraft({
                ...draft,
                metcon: { ...draft.metcon, resultScore: e.target.value },
              })
            }
            placeholder="Ej. 4 bloques completos · KB 20 kg o 5 rondas + 12 reps"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#060A12] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
          />
        </div>
      </section>

      {/* Block 04: Core Finisher + Wrap-up */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="space-y-1.5">
          <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
            04. Finisher de Core y cierre
          </h3>
          <p className="text-sm text-[#CBD5E1] leading-relaxed">{draft.coreFinisher}</p>
        </div>

        <div className="pt-4 border-t border-[#1E2E47] grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#8FA6C4]">Esfuerzo percibido global (RPE)</span>
              <span className="font-mono-tabular font-semibold text-[#38BDF8]">{draft.rpe}/10</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={draft.rpe}
              onChange={(e) => onChangeDraft({ ...draft, rpe: Number(e.target.value) })}
              className="w-full accent-[#38BDF8] h-10 cursor-pointer"
            />
            <p className="text-[11px] text-[#8FA6C4]">
              Influye directamente en las horas de recuperación calculadas para mañana.
            </p>
          </div>

          <div className="md:col-span-7 space-y-2">
            <label htmlFor="session-notes" className="block text-xs font-medium text-[#8FA6C4]">
              Notas de la sesión (sensaciones, técnica o molestias)
            </label>
            <textarea
              id="session-notes"
              rows={2}
              maxLength={600}
              value={draft.notes}
              onChange={(e) => onChangeDraft({ ...draft, notes: e.target.value })}
              placeholder="Ej. Dominadas muy sólidas, subir +2.5 kg en la próxima sesión."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#060A12] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
        </div>

        {saveError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#131E31] border border-[#38BDF8]/50 text-xs text-[#BAE6FD]">
            <AlertCircle className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <span>{saveError}</span>
          </div>
        )}

        <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {confirmDiscard ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDiscardDraft}
                className="flex-1 sm:flex-none px-4 py-3 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-400 min-h-[48px] whitespace-nowrap"
              >
                Sí, eliminar rutina
              </button>
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-4 py-3 rounded-lg border border-[#1E2E47] text-xs text-[#8FA6C4] hover:text-[#F1F5F9] min-h-[48px]"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={saving || modifyingAI}
              onClick={() => setConfirmDiscard(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 text-sm font-semibold hover:bg-rose-500/20 hover:border-rose-400 disabled:opacity-50 transition-colors min-h-[48px] whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              Eliminar rutina
            </button>
          )}

          <button
            type="button"
            disabled={saving || modifyingAI}
            onClick={onSaveSession}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-bold hover:bg-[#7DD3FC] disabled:opacity-60 transition-colors min-h-[48px] whitespace-nowrap"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Guardando en la nube...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Finalizar y guardar sesión
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
