import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Loader2, Plus, Ruler, Save, Trash2, TrendingUp, Trophy } from 'lucide-react';
import type { BodyMetric, ExerciseRecord, UserProfile, WorkoutSession } from '../types';
import type { NewBodyMetricInput } from '../lib/firestoreService';
import {
  calculateBodyCompositionMass,
  calculateUsNavyBodyFat,
  computeExerciseProgression,
  computeMonthlyComparison,
  computeTrainingRadar,
  exportMetricsToCsv,
  exportSessionsToCsv,
  getLoggedExerciseOptions,
  getTodayIso,
  MUSCLE_META,
} from '../lib/trainingEngine';

interface ProgressViewProps {
  profile: UserProfile;
  sessions: WorkoutSession[];
  metrics: BodyMetric[];
  records: ExerciseRecord[];
  savingMetric: boolean;
  onAddMetric: (input: NewBodyMetricInput) => Promise<boolean>;
  onDeleteMetric: (metricId: string) => Promise<void>;
  onUpdateProfile: (updates: {
    heightCm: number;
    sex: 'male' | 'female';
    weeklyTarget: number;
  }) => Promise<void>;
}

export function ProgressView({
  profile,
  sessions,
  metrics,
  records,
  savingMetric,
  onAddMetric,
  onDeleteMetric,
  onUpdateProfile,
}: ProgressViewProps) {
  const [dateIso, setDateIso] = useState(getTodayIso());
  const [weightKg, setWeightKg] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [shouldersCm, setShouldersCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [neckCm, setNeckCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [thighCm, setThighCm] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [sex, setSex] = useState<'male' | 'female'>(profile.sex);
  const [weeklyTarget, setWeeklyTarget] = useState(String(profile.weeklyTarget));
  const [savingProfile, setSavingProfile] = useState(false);

  // Analytics controls
  const [radarWindow, setRadarWindow] = useState<30 | null>(30);
  const [trendMode, setTrendMode] = useState<'weight_waist' | 'lean_fat'>('weight_waist');
  const exerciseOptions = useMemo(
    () => getLoggedExerciseOptions(sessions, records),
    [sessions, records],
  );
  const [selectedExerciseKey, setSelectedExerciseKey] = useState<string>(
    exerciseOptions[0]?.exerciseKey || '',
  );

  useEffect(() => {
    if (
      exerciseOptions.length > 0 &&
      !exerciseOptions.some((o) => o.exerciseKey === selectedExerciseKey)
    ) {
      setSelectedExerciseKey(exerciseOptions[0].exerciseKey);
    }
  }, [exerciseOptions, selectedExerciseKey]);

  useEffect(() => {
    setHeightCm(String(profile.heightCm));
    setSex(profile.sex);
    setWeeklyTarget(String(profile.weeklyTarget));
  }, [profile.heightCm, profile.sex, profile.weeklyTarget]);

  const radarData = useMemo(
    () => computeTrainingRadar(sessions, radarWindow),
    [sessions, radarWindow],
  );
  const exerciseProgress = useMemo(
    () => computeExerciseProgression(sessions, selectedExerciseKey),
    [sessions, selectedExerciseKey],
  );
  const monthly = useMemo(
    () => computeMonthlyComparison(sessions, metrics),
    [sessions, metrics],
  );

  const parseOpt = (val: string) => {
    const n = Number(val);
    return val.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined;
  };

  const previewBf = calculateUsNavyBodyFat(
    profile.sex,
    profile.heightCm,
    parseOpt(waistCm),
    parseOpt(neckCm),
  );
  const previewComp = calculateBodyCompositionMass(parseOpt(weightKg), previewBf);

  const handleSubmitMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const w = Number(weightKg);
    if (!Number.isFinite(w) || w < 30 || w > 250) {
      setFormError('Introduce un peso corporal válido entre 30 y 250 kg.');
      return;
    }

    const waist = parseOpt(waistCm);
    const shoulders = parseOpt(shouldersCm);
    const chest = parseOpt(chestCm);
    const neck = parseOpt(neckCm);
    const arm = parseOpt(armCm);
    const thigh = parseOpt(thighCm);

    if (waist !== undefined && (waist < 40 || waist > 200)) {
      setFormError('La cintura debe estar entre 40 y 200 cm.');
      return;
    }
    if (shoulders !== undefined && (shoulders < 60 || shoulders > 220)) {
      setFormError('Los hombros deben estar entre 60 y 220 cm.');
      return;
    }
    if (chest !== undefined && (chest < 50 || chest > 200)) {
      setFormError('El pecho debe estar entre 50 y 200 cm.');
      return;
    }
    if (neck !== undefined && (neck < 20 || neck > 70)) {
      setFormError('El cuello debe estar entre 20 y 70 cm.');
      return;
    }
    if (arm !== undefined && (arm < 15 || arm > 75)) {
      setFormError('El brazo debe estar entre 15 y 75 cm.');
      return;
    }
    if (thigh !== undefined && (thigh < 30 || thigh > 110)) {
      setFormError('El muslo debe estar entre 30 y 110 cm.');
      return;
    }

    const saved = await onAddMetric({
      dateIso,
      weightKg: w,
      waistCm: waist,
      shouldersCm: shoulders,
      chestCm: chest,
      neckCm: neck,
      armCm: arm,
      thighCm: thigh,
      notes,
    });

    if (saved) {
      setWeightKg('');
      setWaistCm('');
      setShouldersCm('');
      setChestCm('');
      setNeckCm('');
      setArmCm('');
      setThighCm('');
      setNotes('');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        heightCm: Math.min(250, Math.max(100, Number(heightCm) || 176)),
        sex,
        weeklyTarget: Math.min(7, Math.max(1, Math.round(Number(weeklyTarget) || 4))),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  // Chronological order for recomposition charts
  const chartData = [...metrics]
    .sort((a, b) => a.recordedAtMs - b.recordedAtMs)
    .map((m) => {
      const comp = calculateBodyCompositionMass(m.weightKg, m.estimatedBodyFatPct);
      return {
        date: m.dateIso.slice(5),
        weightKg: m.weightKg,
        waistCm: m.waistCm ?? null,
        leanMassKg: comp?.leanMassKg ?? null,
        fatMassKg: comp?.fatMassKg ?? null,
      };
    });

  const leanFatChartData = chartData.filter(
    (pt) => pt.leanMassKg !== null && pt.fatMassKg !== null,
  );

  const latest = metrics[0];
  const oldest = metrics.length > 1 ? metrics[metrics.length - 1] : undefined;
  const weightDelta =
    latest && oldest ? Math.round((latest.weightKg - oldest.weightKg) * 10) / 10 : null;
  const waistDelta =
    latest?.waistCm && oldest?.waistCm
      ? Math.round((latest.waistCm - oldest.waistCm) * 10) / 10
      : null;

  const latestComp = latest
    ? calculateBodyCompositionMass(latest.weightKg, latest.estimatedBodyFatPct)
    : undefined;
  const metricsWithBf = metrics.filter(
    (m) => typeof m.estimatedBodyFatPct === 'number' && m.estimatedBodyFatPct > 0,
  );
  const oldestWithBf =
    metricsWithBf.length > 1 ? metricsWithBf[metricsWithBf.length - 1] : undefined;
  const oldestComp = oldestWithBf
    ? calculateBodyCompositionMass(oldestWithBf.weightKg, oldestWithBf.estimatedBodyFatPct)
    : undefined;
  const leanDelta =
    latestComp && oldestComp
      ? Math.round((latestComp.leanMassKg - oldestComp.leanMassKg) * 10) / 10
      : null;
  const fatDelta =
    latestComp && oldestComp
      ? Math.round((latestComp.fatMassKg - oldestComp.fatMassKg) * 10) / 10
      : null;

  const firstExPt = exerciseProgress[0];
  const lastExPt = exerciseProgress[exerciseProgress.length - 1];
  const ex1RmDelta =
    firstExPt && lastExPt && exerciseProgress.length > 1 && firstExPt.best1RM > 0
      ? Math.round((lastExPt.best1RM - firstExPt.best1RM) * 10) / 10
      : null;

  const formatDelta = (curr: number | null, prev: number | null, suffix = '') => {
    if (curr === null || prev === null) return '—';
    const d = Math.round((curr - prev) * 10) / 10;
    return `${d > 0 ? '+' : ''}${d.toLocaleString('es-ES')}${suffix}`;
  };

  return (
    <div className="space-y-8">
      {/* Top Export Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9]">
            Analítica de recomposición y fuerza
          </h2>
          <p className="text-xs text-[#8FA6C4]">
            Perfil de estímulos, progresión por ejercicio, comparativa mensual y medidas corporales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={sessions.length === 0}
            onClick={() => exportSessionsToCsv(sessions)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#38BDF8]/50 bg-[#0C1320] text-xs font-semibold text-[#38BDF8] hover:bg-[#131E31] disabled:opacity-40 transition-colors min-h-[40px] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar sesiones (CSV)
          </button>
          <button
            type="button"
            disabled={metrics.length === 0}
            onClick={() => exportMetricsToCsv(metrics)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#1E2E47] bg-[#0C1320] text-xs font-medium text-[#F1F5F9] hover:border-[#38BDF8] disabled:opacity-40 transition-colors min-h-[40px] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            Exportar medidas (CSV)
          </button>
        </div>
      </section>

      {/* Top Recomposition Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 space-y-1.5">
          <span className="text-xs text-[#8FA6C4]">Peso corporal actual</span>
          <div className="font-display font-mono-tabular text-3xl font-bold text-[#F1F5F9]">
            {latest ? `${latest.weightKg.toFixed(1)} kg` : '—'}
          </div>
          <p className="text-xs font-mono-tabular text-[#8FA6C4]">
            {weightDelta !== null
              ? `${weightDelta > 0 ? '+' : ''}${weightDelta} kg desde inicio`
              : 'Registra al menos 2 fechas'}
          </p>
        </div>

        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 space-y-1.5">
          <span className="text-xs text-[#8FA6C4]">Perímetro de cintura</span>
          <div className="font-display font-mono-tabular text-3xl font-bold text-[#F1F5F9]">
            {latest?.waistCm ? `${latest.waistCm.toFixed(1)} cm` : '—'}
          </div>
          <p className="text-xs font-mono-tabular text-[#8FA6C4]">
            {waistDelta !== null
              ? `${waistDelta > 0 ? '+' : ''}${waistDelta} cm desde inicio`
              : 'Indicador clave de pérdida de grasa'}
          </p>
        </div>

        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 space-y-1.5">
          <span className="text-xs text-[#8FA6C4]">Masa magra estimada</span>
          <div className="font-display font-mono-tabular text-3xl font-bold text-[#38BDF8]">
            {latestComp ? `${latestComp.leanMassKg.toFixed(1)} kg` : '—'}
          </div>
          <p className="text-xs font-mono-tabular text-[#8FA6C4]">
            {leanDelta !== null
              ? `${leanDelta > 0 ? '+' : ''}${leanDelta} kg desde inicio · Músculo + estructura`
              : 'Añade cintura y cuello (US Navy)'}
          </p>
        </div>

        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-5 space-y-1.5">
          <span className="text-xs text-[#8FA6C4]">Masa grasa estimada</span>
          <div className="font-display font-mono-tabular text-3xl font-bold text-[#F1F5F9]">
            {latestComp ? `${latestComp.fatMassKg.toFixed(1)} kg` : '—'}
          </div>
          <p className="text-xs font-mono-tabular text-[#8FA6C4]">
            {latest?.estimatedBodyFatPct
              ? `${latest.estimatedBodyFatPct.toFixed(1)}% grasa${
                  fatDelta !== null ? ` · ${fatDelta > 0 ? '+' : ''}${fatDelta} kg` : ' (US Navy)'
                }`
              : 'Estimación por cintura, cuello y altura'}
          </p>
        </div>
      </section>

      {/* NEW: Training Stimulus Spider/Radar Chart + Per-Exercise Strength Progression */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Spider / Radar Chart */}
        <div className="lg:col-span-5 bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
                Perfil de estímulo (Araña)
              </h3>
              <p className="text-xs text-[#8FA6C4]">
                Equilibrio real entre fuerza, tono magro, potencia, resistencia, core y cobertura
                Full-Body.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#060A12] border border-[#1E2E47] rounded-lg">
              <button
                type="button"
                onClick={() => setRadarWindow(30)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  radarWindow === 30
                    ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                    : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                }`}
              >
                30 días
              </button>
              <button
                type="button"
                onClick={() => setRadarWindow(null)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  radarWindow === null
                    ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                    : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                }`}
              >
                Todo
              </button>
            </div>
          </div>

          {radarData.axes.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex items-center justify-center border border-dashed border-[#1E2E47] rounded-lg text-center px-6">
              <p className="text-xs text-[#8FA6C4]">
                Completa tus primeras sesiones para calcular tu perfil real en la gráfica de araña.
              </p>
            </div>
          ) : (
            <>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
                  <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarData.axes}>
                    <PolarGrid stroke="#1E2E47" />
                    <PolarAngleAxis
                      dataKey="axis"
                      tick={{ fill: '#CBD5E1', fontSize: 11 }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 100]}
                      tick={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#060A12',
                        borderColor: '#1E2E47',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown, _name: unknown, props: { payload?: { detail?: string } }) => [
                        `${val}/100 (${props?.payload?.detail || ''})`,
                        'Índice',
                      ]}
                    />
                    <Radar
                      name="Estímulo"
                      dataKey="score"
                      stroke="#38BDF8"
                      fill="#0EA5E9"
                      fillOpacity={0.32}
                      strokeWidth={2}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              <div className="pt-3 border-t border-[#1E2E47] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#8FA6C4]">
                  Más trabajado:{' '}
                  <strong className="text-[#38BDF8]">{radarData.dominant}</strong>
                </span>
                <span className="text-[#8FA6C4]">
                  Menor volumen:{' '}
                  <strong className="text-[#7DD3FC]">{radarData.lagging}</strong>
                </span>
              </div>
            </>
          )}
        </div>

        {/* Per-Exercise Progression Chart */}
        <div className="lg:col-span-7 bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#38BDF8]" />
                <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
                  Progresión por ejercicio
                </h3>
              </div>
              <p className="text-xs text-[#8FA6C4]">
                Evolución sesión a sesión usando únicamente tus series efectivas (sin calentamiento).
              </p>
            </div>
            {exerciseOptions.length > 0 && (
              <select
                value={selectedExerciseKey}
                onChange={(e) => setSelectedExerciseKey(e.target.value)}
                aria-label="Seleccionar ejercicio para ver progresión"
                className="min-h-[40px] max-w-full sm:max-w-[260px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] text-xs font-medium text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8]"
              >
                {exerciseOptions.map((opt) => (
                  <option key={opt.exerciseKey} value={opt.exerciseKey}>
                    {opt.name} ({opt.count})
                  </option>
                ))}
              </select>
            )}
          </div>

          {exerciseProgress.length < 2 ? (
            <div className="flex-1 min-h-[240px] flex items-center justify-center border border-dashed border-[#1E2E47] rounded-lg text-center px-6">
              <p className="text-xs text-[#8FA6C4]">
                {exerciseOptions.length === 0
                  ? 'Registra sesiones con series efectivas para desbloquear la curva de fuerza por ejercicio.'
                  : 'Registra este ejercicio en al menos 2 sesiones distintas para trazar su curva de progreso.'}
              </p>
            </div>
          ) : (
            <>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                  <LineChart
                    data={exerciseProgress}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#1E2E47" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="dateLabel" stroke="#8FA6C4" fontSize={11} />
                    <YAxis stroke="#38BDF8" fontSize={11} domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#060A12',
                        borderColor: '#1E2E47',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="best1RM"
                      name="1RM est. (kg)"
                      stroke="#38BDF8"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#38BDF8' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="maxWeightKg"
                      name="Peso máx. (kg)"
                      stroke="#7DD3FC"
                      strokeWidth={2}
                      strokeDasharray="5 3"
                      dot={{ r: 3, fill: '#7DD3FC' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="pt-3 border-t border-[#1E2E47] flex flex-wrap items-center justify-between gap-3 text-xs font-mono-tabular">
                <span className="text-[#8FA6C4]">
                  Última sesión:{' '}
                  <strong className="text-[#F1F5F9]">
                    {lastExPt.maxWeightKg > 0
                      ? `${lastExPt.maxWeightKg} kg (1RM est. ${lastExPt.best1RM} kg)`
                      : `BW × ${lastExPt.bestReps} reps`}
                  </strong>
                </span>
                <span className="text-[#38BDF8] font-semibold">
                  {ex1RmDelta !== null
                    ? `${ex1RmDelta >= 0 ? '+' : ''}${ex1RmDelta} kg en 1RM est.`
                    : `${exerciseProgress.length} sesiones registradas`}
                </span>
              </div>
            </>
          )}
        </div>
      </section>

      {/* NEW: Monthly Comparison */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-4">
        <div className="space-y-0.5">
          <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
            Comparativa mensual ({monthly.current.label} vs. {monthly.previous.label})
          </h3>
          <p className="text-xs text-[#8FA6C4]">
            Contrasta tu consistencia, volumen efectivo de fuerza, bloque funcional y medidas mes a
            mes.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#1E2E47] text-xs text-[#8FA6C4]">
                <th className="py-2.5 pr-4 font-medium">Indicador</th>
                <th className="py-2.5 px-3 font-medium text-right">{monthly.previous.label}</th>
                <th className="py-2.5 px-3 font-medium text-right text-[#38BDF8]">
                  {monthly.current.label}
                </th>
                <th className="py-2.5 pl-3 font-medium text-right">Variación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2E47]/70 font-mono-tabular">
              <tr>
                <td className="py-3 pr-4 font-sans text-[#F1F5F9]">Sesiones completadas</td>
                <td className="py-3 px-3 text-right text-[#8FA6C4]">
                  {monthly.previous.sessionsCount}
                </td>
                <td className="py-3 px-3 text-right font-semibold text-[#F1F5F9]">
                  {monthly.current.sessionsCount}
                </td>
                <td className="py-3 pl-3 text-right text-[#38BDF8]">
                  {formatDelta(monthly.current.sessionsCount, monthly.previous.sessionsCount)}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-sans text-[#F1F5F9]">Volumen efectivo fuerza</td>
                <td className="py-3 px-3 text-right text-[#8FA6C4]">
                  {monthly.previous.totalVolumeKg.toLocaleString('es-ES')} kg
                </td>
                <td className="py-3 px-3 text-right font-semibold text-[#F1F5F9]">
                  {monthly.current.totalVolumeKg.toLocaleString('es-ES')} kg
                </td>
                <td className="py-3 pl-3 text-right text-[#38BDF8]">
                  {formatDelta(
                    monthly.current.totalVolumeKg,
                    monthly.previous.totalVolumeKg,
                    ' kg',
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-sans text-[#F1F5F9]">Minutos bloque funcional</td>
                <td className="py-3 px-3 text-right text-[#8FA6C4]">
                  {monthly.previous.metconMinutes} min
                </td>
                <td className="py-3 px-3 text-right font-semibold text-[#F1F5F9]">
                  {monthly.current.metconMinutes} min
                </td>
                <td className="py-3 pl-3 text-right text-[#38BDF8]">
                  {formatDelta(
                    monthly.current.metconMinutes,
                    monthly.previous.metconMinutes,
                    ' min',
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-sans text-[#F1F5F9]">RPE medio por sesión</td>
                <td className="py-3 px-3 text-right text-[#8FA6C4]">
                  {monthly.previous.avgRpe !== null ? `${monthly.previous.avgRpe}/10` : '—'}
                </td>
                <td className="py-3 px-3 text-right font-semibold text-[#F1F5F9]">
                  {monthly.current.avgRpe !== null ? `${monthly.current.avgRpe}/10` : '—'}
                </td>
                <td className="py-3 pl-3 text-right text-[#7DD3FC]">
                  {formatDelta(monthly.current.avgRpe, monthly.previous.avgRpe)}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-sans text-[#F1F5F9]">Peso medio / Cintura media</td>
                <td className="py-3 px-3 text-right text-[#8FA6C4]">
                  {monthly.previous.avgWeightKg !== null
                    ? `${monthly.previous.avgWeightKg} kg`
                    : '—'}{' '}
                  /{' '}
                  {monthly.previous.avgWaistCm !== null
                    ? `${monthly.previous.avgWaistCm} cm`
                    : '—'}
                </td>
                <td className="py-3 px-3 text-right font-semibold text-[#F1F5F9]">
                  {monthly.current.avgWeightKg !== null
                    ? `${monthly.current.avgWeightKg} kg`
                    : '—'}{' '}
                  /{' '}
                  {monthly.current.avgWaistCm !== null
                    ? `${monthly.current.avgWaistCm} cm`
                    : '—'}
                </td>
                <td className="py-3 pl-3 text-right text-[#7DD3FC]">
                  {formatDelta(monthly.current.avgWaistCm, monthly.previous.avgWaistCm, ' cm')}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Check-in Form + Recomposition Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmitMetric}
          className="lg:col-span-5 bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-5"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Ruler className="w-4 h-4 text-[#38BDF8]" />
              <h2 className="font-display text-2xl font-bold text-[#F1F5F9]">
                Nuevo check-in de medidas
              </h2>
            </div>
            <p className="text-xs text-[#8FA6C4]">
              Mídete en ayunas cada 7–14 días. Solo el peso es obligatorio; añade cintura y cuello
              para estimar tu masa magra y masa grasa (US Navy).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Fecha</label>
              <input
                type="date"
                required
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Peso (kg) *</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={30}
                max={250}
                required
                placeholder="78.5"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Cintura (cm)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={40}
                max={200}
                placeholder="82.0"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Hombros (cm)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={60}
                max={220}
                placeholder="122.0"
                value={shouldersCm}
                onChange={(e) => setShouldersCm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Pecho (cm)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={50}
                max={200}
                placeholder="102.0"
                value={chestCm}
                onChange={(e) => setChestCm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Cuello (cm · US Navy)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={20}
                max={70}
                placeholder="39.0"
                value={neckCm}
                onChange={(e) => setNeckCm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Brazo (cm)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={15}
                max={75}
                placeholder="36.5"
                value={armCm}
                onChange={(e) => setArmCm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8FA6C4]">Muslo (cm)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={30}
                max={110}
                placeholder="58.0"
                value={thighCm}
                onChange={(e) => setThighCm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
          </div>

          {(previewBf || previewComp) && (
            <div className="p-3 rounded-lg bg-[#060A12] border border-[#1E2E47] flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
              {previewComp && (
                <span className="text-[#38BDF8]">
                  Masa magra est.: {previewComp.leanMassKg.toFixed(1)} kg
                </span>
              )}
              {previewComp && (
                <span className="text-[#7DD3FC]">
                  Masa grasa est.: {previewComp.fatMassKg.toFixed(1)} kg
                </span>
              )}
              {previewBf && (
                <span className="text-[#F1F5F9]">% Grasa (Navy): {previewBf.toFixed(1)}%</span>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs text-[#8FA6C4]">Notas (opcional)</label>
            <input
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Medición en ayunas tras semana 4"
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#5B708E] focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          {formError && (
            <p className="text-xs text-[#BAE6FD] bg-[#131E31] border border-[#38BDF8]/50 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={savingMetric}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-bold hover:bg-[#7DD3FC] disabled:opacity-60 transition-colors min-h-[46px]"
          >
            {savingMetric ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Guardar registro corporal
          </button>
        </form>

        {/* Charts Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
                  {trendMode === 'weight_waist'
                    ? 'Tendencia de recomposición (Peso vs. Cintura)'
                    : 'Tendencia de composición (Masa Magra vs. Grasa)'}
                </h3>
                <p className="text-xs text-[#8FA6C4]">
                  {trendMode === 'weight_waist'
                    ? 'En recomposición real la cintura desciende mientras el peso se mantiene o baja limpio.'
                    : 'Estimación US Navy: busca mantener o subir masa magra mientras baja la masa grasa.'}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#060A12] border border-[#1E2E47] rounded-lg">
                <button
                  type="button"
                  onClick={() => setTrendMode('weight_waist')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    trendMode === 'weight_waist'
                      ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                      : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                  }`}
                >
                  Peso / Cintura
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('lean_fat')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    trendMode === 'lean_fat'
                      ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                      : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
                  }`}
                >
                  Magra / Grasa
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono-tabular">
              {trendMode === 'weight_waist' ? (
                <>
                  <span className="text-[#38BDF8]">— Peso (kg)</span>
                  <span className="text-[#7DD3FC]">-- Cintura (cm)</span>
                </>
              ) : (
                <>
                  <span className="text-[#38BDF8]">— Masa magra est. (kg)</span>
                  <span className="text-[#7DD3FC]">-- Masa grasa est. (kg)</span>
                </>
              )}
            </div>

            {trendMode === 'weight_waist' ? (
              chartData.length < 2 ? (
                <div className="h-56 flex items-center justify-center border border-dashed border-[#1E2E47] rounded-lg text-center px-6">
                  <p className="text-xs text-[#8FA6C4]">
                    Registra al menos 2 check-ins en fechas distintas para visualizar tu curva de
                    peso y cintura.
                  </p>
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                    <LineChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid stroke="#1E2E47" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" stroke="#8FA6C4" fontSize={11} />
                      <YAxis yAxisId="left" stroke="#38BDF8" fontSize={11} domain={['auto', 'auto']} />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        stroke="#7DD3FC"
                        fontSize={11}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#060A12',
                          borderColor: '#1E2E47',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="weightKg"
                        name="Peso (kg)"
                        stroke="#38BDF8"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: '#38BDF8' }}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="waistCm"
                        name="Cintura (cm)"
                        stroke="#7DD3FC"
                        strokeWidth={2.5}
                        strokeDasharray="5 3"
                        connectNulls
                        dot={{ r: 3, fill: '#7DD3FC' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )
            ) : leanFatChartData.length < 2 ? (
              <div className="h-56 flex items-center justify-center border border-dashed border-[#1E2E47] rounded-lg text-center px-6">
                <p className="text-xs text-[#8FA6C4]">
                  Registra al menos 2 check-ins con peso, cintura y cuello para trazar la evolución
                  de masa magra frente a masa grasa (US Navy).
                </p>
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                  <LineChart
                    data={leanFatChartData}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#1E2E47" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" stroke="#8FA6C4" fontSize={11} />
                    <YAxis yAxisId="left" stroke="#38BDF8" fontSize={11} domain={['auto', 'auto']} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#7DD3FC"
                      fontSize={11}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#060A12',
                        borderColor: '#1E2E47',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="leanMassKg"
                      name="Masa magra est. (kg)"
                      stroke="#38BDF8"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#38BDF8' }}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="fatMassKg"
                      name="Masa grasa est. (kg)"
                      stroke="#7DD3FC"
                      strokeWidth={2.5}
                      strokeDasharray="5 3"
                      dot={{ r: 3, fill: '#7DD3FC' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Profile baseline settings */}
          <form
            onSubmit={handleSaveProfile}
            className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-bold text-[#F1F5F9]">
                  Parámetros base del atleta
                </h3>
                <p className="text-xs text-[#8FA6C4]">
                  Se usan para tu meta semanal y la fórmula opcional US Navy.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#38BDF8]/50 bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 text-xs font-semibold text-[#38BDF8] min-h-[38px] whitespace-nowrap"
              >
                {savingProfile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Actualizar
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs text-[#8FA6C4]">
                <span>Altura (cm)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={100}
                  max={250}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#8FA6C4]">
                <span>Fórmula Navy</span>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as 'male' | 'female')}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] text-sm text-[#F1F5F9]"
                >
                  <option value="male">Hombre (cintura + cuello)</option>
                  <option value="female">Mujer (sin estimación Navy)</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-[#8FA6C4]">
                <span>Meta sesiones/semana</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={7}
                  value={weeklyTarget}
                  onChange={(e) => setWeeklyTarget(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A12] border border-[#1E2E47] font-mono-tabular text-sm text-[#F1F5F9]"
                />
              </label>
            </div>
          </form>
        </div>
      </section>

      {/* Progressive Overload Exercise PRs */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#38BDF8]" />
          <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
            Marcas personales y sobrecarga progresiva
          </h3>
        </div>

        {records.length === 0 ? (
          <p className="text-xs text-[#8FA6C4] py-4">
            Aún no hay marcas guardadas. En cuanto completes tu primera sesión, aquí aparecerá tu
            último peso y tu mejor 1RM estimado por ejercicio.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#1E2E47] text-xs text-[#8FA6C4]">
                  <th className="py-2.5 pr-4 font-medium">Ejercicio</th>
                  <th className="py-2.5 px-3 font-medium">Grupo</th>
                  <th className="py-2.5 px-3 font-medium text-right">Última marca</th>
                  <th className="py-2.5 px-3 font-medium text-right">Mejor 1RM est.</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2E47]/70">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-[#131E31]/60">
                    <td className="py-3 pr-4 font-medium text-[#F1F5F9]">{r.exerciseName}</td>
                    <td className="py-3 px-3 text-xs text-[#8FA6C4]">
                      {MUSCLE_META[r.muscleGroup]?.shortLabel || r.muscleGroup}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-[#F1F5F9]">
                      {r.lastWeightKg > 0 ? `${r.lastWeightKg} kg × ${r.lastReps}` : `BW × ${r.lastReps}`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[#38BDF8]">
                      {r.bestEstimated1RM > 0 ? `${r.bestEstimated1RM} kg` : '—'}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-tabular text-xs text-[#8FA6C4]">
                      {r.lastDateIso}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Measurements Log Table */}
      <section className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-6 space-y-4">
        <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
          Historial de medidas corporales
        </h3>
        {metrics.length === 0 ? (
          <p className="text-xs text-[#8FA6C4] py-3">Todavía no has registrado ninguna medición.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#1E2E47] text-xs text-[#8FA6C4]">
                  <th className="py-2.5 pr-3 font-medium">Fecha</th>
                  <th className="py-2.5 px-2 font-medium text-right">Peso</th>
                  <th className="py-2.5 px-2 font-medium text-right">Cintura</th>
                  <th className="py-2.5 px-2 font-medium text-right">Hombros</th>
                  <th className="py-2.5 px-2 font-medium text-right">Pecho</th>
                  <th className="py-2.5 px-2 font-medium text-right">Masa magra</th>
                  <th className="py-2.5 px-2 font-medium text-right">Masa grasa (%)</th>
                  <th className="py-2.5 pl-2 text-right font-medium">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2E47]/70 font-mono-tabular">
                {metrics.map((m) => {
                  const comp = calculateBodyCompositionMass(m.weightKg, m.estimatedBodyFatPct);
                  return (
                  <tr key={m.id} className="hover:bg-[#131E31]/60">
                    <td className="py-3 pr-3 text-xs text-[#F1F5F9]">{m.dateIso}</td>
                    <td className="py-3 px-2 text-right text-[#F1F5F9] font-semibold">
                      {m.weightKg.toFixed(1)} kg
                    </td>
                    <td className="py-3 px-2 text-right text-[#8FA6C4]">
                      {m.waistCm ? `${m.waistCm} cm` : '—'}
                    </td>
                    <td className="py-3 px-2 text-right text-[#8FA6C4]">
                      {m.shouldersCm ? `${m.shouldersCm} cm` : '—'}
                    </td>
                    <td className="py-3 px-2 text-right text-[#8FA6C4]">
                      {m.chestCm ? `${m.chestCm} cm` : '—'}
                    </td>
                    <td className="py-3 px-2 text-right text-[#38BDF8]">
                      {comp ? `${comp.leanMassKg.toFixed(1)} kg` : '—'}
                    </td>
                    <td className="py-3 px-2 text-right text-[#8FA6C4]">
                      {comp && m.estimatedBodyFatPct
                        ? `${comp.fatMassKg.toFixed(1)} kg (${m.estimatedBodyFatPct.toFixed(1)}%)`
                        : m.estimatedBodyFatPct
                          ? `${m.estimatedBodyFatPct.toFixed(1)}%`
                          : '—'}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      {confirmDeleteId === m.id ? (
                        <div className="inline-flex items-center gap-1.5 font-sans">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteMetric(m.id);
                            }}
                            className="px-2.5 py-1 rounded bg-[#38BDF8] text-[#03111F] text-[11px] font-bold"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-[#8FA6C4] hover:text-[#F1F5F9]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(m.id)}
                          aria-label={`Eliminar medición del ${m.dateIso}`}
                          className="p-2 text-[#8FA6C4] hover:text-[#38BDF8] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
