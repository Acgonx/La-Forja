import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarCheck,
  Dumbbell,
  Home,
  Loader2,
  Moon,
  Play,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  BodyMetric,
  ConsistencyStats,
  DayType,
  FunctionalStyle,
  HomeEquipmentConfig,
  MuscleRecoveryStatus,
  StrengthFormat,
  TrainingLocation,
  WorkoutSession,
} from '../types';
import {
  calculateBodyCompositionMass,
  FOUR_DAY_ROUTINE,
  getDayTemplate,
} from '../lib/trainingEngine';

interface TodayDashboardProps {
  consistency: ConsistencyStats;
  recoveryList: MuscleRecoveryStatus[];
  recommendation: { dayType: DayType; reason: string; readinessScore: number };
  recentSessions: WorkoutSession[];
  latestMetric?: BodyMetric;
  hasActiveDraft: boolean;
  activeDraftTitle?: string;
  homeEquipment: HomeEquipmentConfig;
  onChangeHomeEquipment: (next: HomeEquipmentConfig) => void;
  generatingAI: boolean;
  aiError: string | null;
  onGenerateAI: (
    dayType: DayType,
    durationMin: number,
    sorenessNotes: string,
    sleepScore: number,
    energyScore: number,
    functionalStyle: FunctionalStyle,
    specificRequests: string,
    trainingLocation: TrainingLocation,
    homeEquipment: HomeEquipmentConfig,
    strengthFormat: StrengthFormat,
  ) => Promise<void>;
  onStartTemplate: (dayType: DayType, strengthFormat: StrengthFormat) => void;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
  onOpenHistory: () => void;
  onOpenProgress: () => void;
}

const WEEKDAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const SLEEP_LABELS: Record<number, string> = {
  1: 'Muy mal',
  2: 'Corto',
  3: 'Regular',
  4: 'Bien',
  5: 'Óptimo',
};

const ENERGY_LABELS: Record<number, string> = {
  1: 'Muy baja',
  2: 'Baja',
  3: 'Media',
  4: 'Alta',
  5: 'A tope',
};

const HOME_EQUIPMENT_OPTIONS = [
  'Mancuernas',
  'Kettlebells',
  'Barra de dominadas',
  'Bandas elásticas',
  'Anillas / TRX',
  'Banco',
  'Barra olímpica',
  'Comba',
];

const FUNCTIONAL_STYLES: { id: FunctionalStyle; label: string; hint: string }[] = [
  { id: 'auto', label: 'Libre (IA)', hint: 'Varía cada semana según tu historial y fatiga' },
  { id: 'metabolic', label: 'Metabólico / WOD', hint: 'AMRAP, EMOM, For Time o Tabata' },
  { id: 'four_blocks', label: '4 Bloques', hint: '4 estaciones rotativas de trabajo funcional' },
  { id: 'kettlebell_only', label: 'Solo Kettlebells', hint: 'Swings, cleans, presses y complejos KB' },
  { id: 'dumbbell_only', label: 'Solo Mancuernas', hint: 'Unilateral y flujo solo con mancuernas' },
  { id: 'olympic_skill', label: 'Cleans / Haltero', hint: 'Power cleans, hang cleans y complejos' },
  { id: 'core_stability', label: 'Core & Estabilidad', hint: 'Carries, anti-rotación y control' },
];

const STRENGTH_FORMATS: { id: StrengthFormat; label: string; hint: string }[] = [
  { id: 'auto', label: 'Automático', hint: 'La IA elige entre series clásicas o E2MOM según tu energía' },
  { id: 'classic', label: 'Series clásicas', hint: '1 básico principal + 1–2 accesorios con descanso libre' },
  { id: 'emom_2min', label: 'EMOM cada 2 min', hint: 'Básico principal en E2MOM 10\' (5 rondas cada 2:00) + accesorios' },
];

const QUICK_SPECIFICS = [
  'Meter cleans',
  'Solo mancuernas',
  'Solo kettlebells',
  'Dividir en 4 bloques',
  'Estabilidad de core',
  'Sin saltos ni impacto',
];

export function TodayDashboard({
  consistency,
  recoveryList,
  recommendation,
  recentSessions,
  latestMetric,
  hasActiveDraft,
  activeDraftTitle,
  homeEquipment,
  onChangeHomeEquipment,
  generatingAI,
  aiError,
  onGenerateAI,
  onStartTemplate,
  onResumeDraft,
  onDiscardDraft,
  onOpenHistory,
  onOpenProgress,
}: TodayDashboardProps) {
  const [selectedDay, setSelectedDay] = useState<DayType>(recommendation.dayType);
  const [strengthFormat, setStrengthFormat] = useState<StrengthFormat>('auto');
  const [trainingLocation, setTrainingLocation] = useState<TrainingLocation>('box');
  const [durationMin, setDurationMin] = useState<number>(55);
  const [sorenessNotes, setSorenessNotes] = useState<string>('');
  const [sleepScore, setSleepScore] = useState<number>(4);
  const [energyScore, setEnergyScore] = useState<number>(4);
  const [functionalStyle, setFunctionalStyle] = useState<FunctionalStyle>('auto');
  const [specificRequests, setSpecificRequests] = useState<string>('');
  const [confirmDeleteDraft, setConfirmDeleteDraft] = useState<boolean>(false);

  useEffect(() => {
    setSelectedDay(recommendation.dayType);
  }, [recommendation.dayType]);

  const activeTemplate = getDayTemplate(selectedDay);
  const selectedStyleObj =
    FUNCTIONAL_STYLES.find((s) => s.id === functionalStyle) || FUNCTIONAL_STYLES[0];
  const selectedStrengthFormatObj =
    STRENGTH_FORMATS.find((f) => f.id === strengthFormat) || STRENGTH_FORMATS[0];
  const latestComp = calculateBodyCompositionMass(
    latestMetric?.weightKg,
    latestMetric?.estimatedBodyFatPct,
  );

  const avgCheckIn = (sleepScore + energyScore) / 2;
  const checkInHint =
    avgCheckIn <= 2.5
      ? 'Descarga suave: 1 básico técnico + 1 accesorio ligero y bloque funcional controlado.'
      : avgCheckIn <= 3.5
      ? 'Carga moderada: 1 básico + 1–2 accesorios limpios y bloque funcional sostenible (RPE 7–8).'
      : 'Estado óptimo: fuerza compacta (1 básico + 1–2 accesorios) y bloque funcional protagonista.';

  const toggleQuickSpecific = (chip: string) => {
    const parts = specificRequests
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const existsIdx = parts.findIndex((p) => p.toLowerCase() === chip.toLowerCase());
    if (existsIdx >= 0) {
      parts.splice(existsIdx, 1);
    } else {
      parts.push(chip);
    }
    setSpecificRequests(parts.join(', ').slice(0, 320));
  };

  const toggleHomeItem = (item: string) => {
    const exists = homeEquipment.items.includes(item);
    const nextItems = exists
      ? homeEquipment.items.filter((x) => x !== item)
      : [...homeEquipment.items, item];
    onChangeHomeEquipment({ ...homeEquipment, items: nextItems });
  };

  return (
    <div className="space-y-8">
      {hasActiveDraft && (
        <div className="bg-[#0C1320] border border-[#38BDF8]/50 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-[#38BDF8]">Sesión en curso sin guardar</p>
            <p className="text-sm font-medium text-[#F1F5F9] truncate">
              {activeDraftTitle || 'Tienes una sesión activa abierta en el modo Box.'}
            </p>
            <p className="text-xs text-[#8FA6C4]">
              Puedes retomarla donde la dejaste o eliminarla si prefieres generar otra.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResumeDraft}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-semibold hover:bg-[#7DD3FC] transition-colors min-h-[44px] whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              Retomar sesión
            </button>
            {confirmDeleteDraft ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteDraft(false);
                    onDiscardDraft();
                  }}
                  className="px-3.5 py-2.5 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-400 transition-colors min-h-[44px] whitespace-nowrap"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteDraft(false)}
                  className="px-3 py-2.5 rounded-lg border border-[#1E2E47] text-xs text-[#8FA6C4] hover:text-[#F1F5F9] min-h-[44px]"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteDraft(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs font-semibold hover:bg-rose-500/20 hover:border-rose-400 transition-colors min-h-[44px] whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar rutina
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4-column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#8FA6C4]">
            <span>Consistencia semanal</span>
            <span className="font-mono-tabular">Meta {consistency.weeklyTarget}d</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display font-mono-tabular text-4xl font-bold text-[#F1F5F9]">
              {consistency.sessionsThisWeek}/{consistency.weeklyTarget}
            </span>
            <span className="text-xs text-[#8FA6C4]">sesiones</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 pt-1">
            {WEEKDAY_LABELS.map((label, idx) => {
              const trained = consistency.weekDaysTrained[idx];
              return (
                <div
                  key={label}
                  className={`h-7 rounded flex items-center justify-center font-mono-tabular text-[11px] font-semibold border ${
                    trained
                      ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8]'
                      : 'bg-[#060A12] border-[#1E2E47] text-[#8FA6C4]'
                  }`}
                >
                  {label}
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 flex flex-col justify-between space-y-3">
          <span className="text-xs text-[#8FA6C4]">Racha de semanas cumplidas</span>
          <div className="flex items-baseline gap-2">
            <span className="font-display font-mono-tabular text-4xl font-bold text-[#F1F5F9]">
              {consistency.currentWeekStreak}
            </span>
            <span className="text-xs text-[#8FA6C4]">
              {consistency.currentWeekStreak === 1 ? 'semana consecutiva' : 'semanas consecutivas'}
            </span>
          </div>
          <p className="text-xs text-[#8FA6C4] font-mono-tabular">
            {consistency.totalSessions} sesiones totales guardadas
          </p>
        </div>

        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 flex flex-col justify-between space-y-3">
          <span className="text-xs text-[#8FA6C4]">Volumen efectivo (30 días)</span>
          <div className="flex items-baseline gap-2">
            <span className="font-display font-mono-tabular text-4xl font-bold text-[#F1F5F9]">
              {consistency.totalVolume30dKg.toLocaleString('es-ES')}
            </span>
            <span className="text-xs text-[#8FA6C4]">kg</span>
          </div>
          <p className="text-xs text-[#8FA6C4]">Suma de series efectivas en fuerza</p>
        </div>

        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs text-[#8FA6C4]">
            <span>Composición actual</span>
            <button
              type="button"
              onClick={onOpenProgress}
              className="text-[#38BDF8] hover:underline whitespace-nowrap font-medium"
            >
              Registrar
            </button>
          </div>
          {latestMetric ? (
            <>
              <div className="flex items-baseline gap-3">
                <span className="font-display font-mono-tabular text-4xl font-bold text-[#F1F5F9]">
                  {latestMetric.weightKg.toFixed(1)}
                  <span className="text-base font-normal text-[#8FA6C4] ml-1">kg</span>
                </span>
                {latestMetric.waistCm && (
                  <span className="font-mono-tabular text-sm text-[#8FA6C4]">
                    Cintura {latestMetric.waistCm} cm
                  </span>
                )}
              </div>
              <p className="text-xs text-[#8FA6C4] font-mono-tabular">
                {latestComp
                  ? `Magra ${latestComp.leanMassKg.toFixed(1)} kg · Grasa ${latestComp.fatMassKg.toFixed(1)} kg`
                  : `Registro del ${latestMetric.dateIso}`}
              </p>
            </>
          ) : (
            <>
              <div className="font-display text-2xl font-bold text-[#8FA6C4]">Sin check-in</div>
              <p className="text-xs text-[#8FA6C4]">
                Añade peso, cintura y cuello para seguir tu masa magra y pérdida de grasa.
              </p>
            </>
          )}
        </div>
      </section>

      {/* Main 2-column grid: Smart Session Builder + Muscle Recovery Map */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Session Builder */}
        <div className="lg:col-span-7 bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8FA6C4]">
              <span>Clase CrossFit · Recomposición Full-Body · 1 básico + 1–2 accesorios</span>
              <span className="font-mono-tabular text-[#38BDF8] font-medium">
                Preparación muscular {recommendation.readinessScore}%
              </span>
            </div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9]">
              Pedir sesión de hoy
            </h2>
            <p className="text-sm text-[#8FA6C4] leading-relaxed">{recommendation.reason}</p>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-[#8FA6C4]">
              Reparto equilibrado de 4 días (sugerido automáticamente según tu fatiga)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FOUR_DAY_ROUTINE.map((tpl) => {
                const isSelected = selectedDay === tpl.dayType;
                const isSuggested = recommendation.dayType === tpl.dayType;
                return (
                  <button
                    key={tpl.dayType}
                    type="button"
                    onClick={() => setSelectedDay(tpl.dayType)}
                    className={`text-left p-3.5 rounded-lg border transition-colors min-h-[64px] ${
                      isSelected
                        ? 'bg-[#131E31] border-[#38BDF8] text-[#F1F5F9]'
                        : 'bg-[#060A12] border-[#1E2E47] text-[#8FA6C4] hover:border-[#2E4870] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono-tabular font-semibold text-[#F1F5F9]">
                        {tpl.dayCode}
                      </span>
                      {isSuggested && (
                        <span className="text-[#38BDF8] font-medium">Recomendado</span>
                      )}
                    </div>
                    <p className="text-sm font-semibold mt-0.5 text-[#F1F5F9]">{tpl.shortTitle}</p>
                    <p className="text-xs text-[#8FA6C4] truncate mt-0.5">{tpl.focusTag}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Strength Block Format: Auto / Classic Sets / EMOM every 2 min */}
          <div className="p-4 rounded-xl bg-[#060A12] border border-[#1E2E47] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
                <Dumbbell className="w-3.5 h-3.5 text-[#38BDF8]" />
                Formato del bloque de fuerza (previo al WOD)
              </span>
              <span className="text-[11px] text-[#7DD3FC]">{selectedStrengthFormatObj.hint}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {STRENGTH_FORMATS.map((fmt) => {
                const active = strengthFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setStrengthFormat(fmt.id)}
                    className={`px-2.5 py-2 rounded-lg text-xs border transition-colors min-h-[42px] text-center whitespace-nowrap ${
                      active
                        ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F] font-semibold'
                        : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Where are you training today: Box vs Home with saved equipment */}
          <div className="p-4 rounded-xl bg-[#060A12] border border-[#1E2E47] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F1F5F9]">¿Dónde entrenas hoy?</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0C1320] border border-[#1E2E47] rounded-lg">
                <button
                  type="button"
                  onClick={() => setTrainingLocation('box')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[34px] whitespace-nowrap ${
                    trainingLocation === 'box'
                      ? 'bg-[#38BDF8] text-[#03111F]'
                      : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Box / Gimnasio
                </button>
                <button
                  type="button"
                  onClick={() => setTrainingLocation('home')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[34px] whitespace-nowrap ${
                    trainingLocation === 'home'
                      ? 'bg-[#38BDF8] text-[#03111F]'
                      : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Home className="w-3.5 h-3.5" />
                  En casa
                </button>
              </div>
            </div>

            {trainingLocation === 'home' && (
              <div className="pt-2 border-t border-[#1E2E47] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#8FA6C4]">
                    Marca el material que tienes en casa (se guarda automáticamente):
                  </span>
                  <span className="text-[11px] font-mono-tabular text-[#7DD3FC]">
                    {homeEquipment.items.length === 0
                      ? 'Solo peso corporal'
                      : `${homeEquipment.items.length} seleccionados`}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {HOME_EQUIPMENT_OPTIONS.map((item) => {
                    const checked = homeEquipment.items.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleHomeItem(item)}
                        className={`px-3 py-1.5 rounded-lg text-xs border transition-colors min-h-[34px] whitespace-nowrap ${
                          checked
                            ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F] font-semibold'
                            : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]'
                        }`}
                      >
                        {checked ? `✓ ${item}` : item}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onChangeHomeEquipment({ ...homeEquipment, items: [] })}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors min-h-[34px] whitespace-nowrap ${
                      homeEquipment.items.length === 0
                        ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F] font-semibold'
                        : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]'
                    }`}
                  >
                    Sin material (peso corporal)
                  </button>
                </div>

                <input
                  type="text"
                  maxLength={200}
                  value={homeEquipment.notes}
                  onChange={(e) =>
                    onChangeHomeEquipment({ ...homeEquipment, notes: e.target.value })
                  }
                  placeholder="Opcional: pesos o detalles (ej. 2 mancuernas hasta 20 kg, KB de 16 kg, poco espacio...)"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#0C1320] border border-[#1E2E47] text-xs text-[#F1F5F9] placeholder:text-[#556B8A] focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
            )}
          </div>

          {/* Functional Block Style & Specific Requests */}
          <div className="p-4 rounded-xl bg-[#060A12] border border-[#1E2E47] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#38BDF8]" />
                Bloque funcional y especificidades para hoy
              </span>
              <span className="text-[11px] text-[#7DD3FC]">{selectedStyleObj.hint}</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FUNCTIONAL_STYLES.map((st) => {
                const active = functionalStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setFunctionalStyle(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors min-h-[36px] whitespace-nowrap ${
                      active
                        ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F] font-semibold'
                        : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="specific-requests-input"
                className="block text-xs font-medium text-[#8FA6C4]"
              >
                Peticiones concretas para la IA (ejercicios, material o estructura)
              </label>
              <input
                id="specific-requests-input"
                type="text"
                maxLength={320}
                value={specificRequests}
                onChange={(e) => setSpecificRequests(e.target.value)}
                placeholder="Ej. Hoy quiero meter cleans, usar solo mancuernas, trabajar estabilidad en el core o dividir en 4 bloques..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0C1320] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#556B8A] focus:outline-none focus:border-[#38BDF8]"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {QUICK_SPECIFICS.map((chip) => {
                  const selected = specificRequests
                    .toLowerCase()
                    .includes(chip.toLowerCase());
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleQuickSpecific(chip)}
                      className={`px-2.5 py-1 rounded-md text-[11px] border transition-colors min-h-[30px] whitespace-nowrap ${
                        selected
                          ? 'bg-[#131E31] border-[#38BDF8] text-[#38BDF8] font-medium'
                          : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:text-[#F1F5F9] hover:border-[#38BDF8]/50'
                      }`}
                    >
                      {selected ? `✓ ${chip}` : `+ ${chip}`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2-second Sleep & Energy Check-in */}
          <div className="p-4 rounded-xl bg-[#060A12] border border-[#1E2E47] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F1F5F9]">
                Check-in rápido previo (1–5)
              </span>
              <span className="text-[11px] text-[#7DD3FC] font-mono-tabular">
                Sueño {sleepScore}/5 · Energía {energyScore}/5
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#8FA6C4]">
                    <Moon className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Sueño anoche
                  </span>
                  <span className="text-[#F1F5F9] font-medium">{SLEEP_LABELS[sleepScore]}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setSleepScore(score)}
                      aria-label={`Sueño ${score} de 5`}
                      className={`min-h-[38px] rounded-md font-mono-tabular text-xs font-semibold border transition-colors ${
                        sleepScore === score
                          ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F]'
                          : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]'
                      }`}
                    >
                      {score}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#8FA6C4]">
                    <Zap className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Energía hoy
                  </span>
                  <span className="text-[#F1F5F9] font-medium">{ENERGY_LABELS[energyScore]}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setEnergyScore(score)}
                      aria-label={`Energía ${score} de 5`}
                      className={`min-h-[38px] rounded-md font-mono-tabular text-xs font-semibold border transition-colors ${
                        energyScore === score
                          ? 'bg-[#38BDF8] border-[#38BDF8] text-[#03111F]'
                          : 'bg-[#0C1320] border-[#1E2E47] text-[#8FA6C4] hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]'
                      }`}
                    >
                      {score}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-[#8FA6C4] leading-relaxed">{checkInHint}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-4 space-y-2">
              <label className="block text-xs font-medium text-[#8FA6C4]">Duración objetivo</label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#060A12] border border-[#1E2E47] rounded-lg">
                {[45, 55, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDurationMin(mins)}
                    className={`py-2 text-xs font-mono-tabular font-semibold rounded-md transition-colors min-h-[38px] ${
                      durationMin === mins
                        ? 'bg-[#38BDF8] text-[#03111F]'
                        : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-8 space-y-2">
              <label
                htmlFor="soreness-input"
                className="block text-xs font-medium text-[#8FA6C4]"
              >
                Molestias o fatiga extra hoy (opcional)
              </label>
              <input
                id="soreness-input"
                type="text"
                maxLength={200}
                value={sorenessNotes}
                onChange={(e) => setSorenessNotes(e.target.value)}
                placeholder="Ej. Lumbar cargado, hombro derecho tenso, antebrazos fatigados..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#060A12] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#556B8A] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
          </div>

          {aiError && (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#131E31] border border-[#38BDF8]/50 text-sm text-[#BAE6FD]">
              <AlertCircle className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>{aiError}</p>
                <p className="text-xs text-[#8FA6C4]">
                  También puedes iniciar inmediatamente la plantilla estructurada de{' '}
                  {activeTemplate.dayCode}.
                </p>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-[#1E2E47] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              disabled={generatingAI}
              onClick={() =>
                onGenerateAI(
                  selectedDay,
                  durationMin,
                  sorenessNotes,
                  sleepScore,
                  energyScore,
                  functionalStyle,
                  specificRequests,
                  trainingLocation,
                  homeEquipment,
                  strengthFormat,
                )
              }
              className="flex-1 inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-semibold hover:bg-[#7DD3FC] disabled:opacity-60 transition-colors min-h-[48px] whitespace-nowrap"
            >
              {generatingAI ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Diseñando sesión {trainingLocation === 'home' ? 'en casa' : 'a medida'}...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {trainingLocation === 'home'
                    ? 'Generar sesión en casa con IA'
                    : 'Generar sesión adaptada con IA'}
                </>
              )}
            </button>

            <button
              type="button"
              disabled={generatingAI}
              onClick={() => onStartTemplate(selectedDay, strengthFormat)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-[#1E2E47] bg-[#060A12] text-[#F1F5F9] hover:border-[#38BDF8] text-sm font-medium transition-colors min-h-[48px] whitespace-nowrap"
            >
              <Dumbbell className="w-4 h-4 text-[#38BDF8]" />
              Plantilla de box
            </button>
          </div>
        </div>

        {/* Muscle Recovery Matrix */}
        <div className="lg:col-span-5 bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">
              Recuperación muscular
            </h2>
            <p className="text-xs text-[#8FA6C4]">
              Calculada con tus sesiones reales de los últimos 7 días (volumen y RPE).
            </p>
          </div>

          <div className="divide-y divide-[#1E2E47]">
            {recoveryList.map((m) => {
              const barColor =
                m.status === 'ready'
                  ? 'bg-[#38BDF8]'
                  : m.status === 'recovering'
                  ? 'bg-[#0EA5E9]'
                  : 'bg-[#475569]';
              const textColor =
                m.status === 'ready'
                  ? 'text-[#38BDF8]'
                  : m.status === 'recovering'
                  ? 'text-[#7DD3FC]'
                  : 'text-[#8FA6C4]';

              return (
                <div key={m.group} className="py-3 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-[#F1F5F9]">{m.label}</span>
                    <div className="flex items-center gap-2 text-xs font-mono-tabular shrink-0">
                      <span className={textColor}>{m.statusLabel}</span>
                      <span className="text-[#8FA6C4]">·</span>
                      <span className="text-[#F1F5F9] font-semibold">{m.recoveryPct}%</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-1.5 bg-[#060A12] rounded-full overflow-hidden">
                      <div
                        className={`h-full ${barColor} rounded-full transition-all duration-300`}
                        style={{ width: `${m.recoveryPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono-tabular text-[#8FA6C4] w-20 text-right shrink-0">
                      {m.hoursSinceLast === null ? 'Sin registro' : `hace ${m.hoursSinceLast}h`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Sessions Strip */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">
              Últimas sesiones registradas
            </h2>
            <p className="text-xs text-[#8FA6C4]">
              La IA revisa tu historial para proteger tu recuperación y variar el bloque funcional
              cada semana.
            </p>
          </div>
          {recentSessions.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline whitespace-nowrap shrink-0"
            >
              Ver historial completo
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentSessions.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-[#1E2E47] rounded-lg space-y-2">
            <CalendarCheck className="w-6 h-6 text-[#8FA6C4] mx-auto" />
            <p className="text-sm font-medium text-[#F1F5F9]">Aún no has completado ninguna sesión</p>
            <p className="text-xs text-[#8FA6C4] max-w-md mx-auto">
              Genera tu primera sesión arriba para registrar pesos, el bloque funcional y activar el
              mapa de recuperación muscular.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E2E47]">
            {recentSessions.slice(0, 3).map((s) => (
              <div
                key={s.id}
                className="py-3.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-[#F1F5F9]">{s.title}</p>
                  <p className="text-xs text-[#8FA6C4] font-mono-tabular">
                    {s.dateIso} · {s.durationMin} min · RPE {s.rpe}/10 · Funcional {s.metcon.format}
                    {s.metcon.resultScore ? ` (${s.metcon.resultScore})` : ''}
                  </p>
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-[#F1F5F9] shrink-0">
                  {s.totalVolumeKg.toLocaleString('es-ES')} kg
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
