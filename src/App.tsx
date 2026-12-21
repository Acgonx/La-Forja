import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Activity,
  AlertCircle,
  CalendarDays,
  Dumbbell,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import type {
  ActiveWorkoutDraft,
  BodyMetric,
  DayType,
  ExerciseAlternative,
  ExerciseRecord,
  ExerciseStrengthFormat,
  FunctionalStyle,
  HomeEquipmentConfig,
  MuscleGroup,
  NavTab,
  StrengthExerciseRole,
  StrengthFormat,
  TrainingLocation,
  UserProfile,
  WorkoutSession,
} from './types';
import {
  addBodyMetric,
  deleteBodyMetric,
  deleteWorkoutSession,
  ensureUserProfile,
  fetchAllUserData,
  saveActiveDraftToCloud,
  saveCompletedSession,
  saveHomeEquipmentToCloud,
  subscribeToUserProfileSync,
  updateUserProfile,
  type NewBodyMetricInput,
} from './lib/firestoreService';
import {
  buildDraftFromTemplate,
  computeConsistencyStats,
  computeMuscleRecovery,
  recommendNextDay,
} from './lib/trainingEngine';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { TodayDashboard } from './components/TodayDashboard';
import { ActiveSessionView } from './components/ActiveSessionView';
import { ProgressView } from './components/ProgressView';
import { HistoryView } from './components/HistoryView';
import { PlanView } from './components/PlanView';

function getDraftStorageKey(uid: string): string {
  return `vforge_active_draft_${uid}`;
}

function getHomeGearStorageKey(uid: string): string {
  return `vforge_home_gear_${uid}`;
}

const DEFAULT_HOME_EQUIPMENT: HomeEquipmentConfig = {
  items: ['Mancuernas', 'Kettlebells'],
  notes: '',
};

function readStoredHomeGear(uid: string): HomeEquipmentConfig {
  try {
    const raw = window.localStorage.getItem(getHomeGearStorageKey(uid));
    if (!raw) return DEFAULT_HOME_EQUIPMENT;
    const parsed = JSON.parse(raw) as HomeEquipmentConfig;
    if (parsed && Array.isArray(parsed.items)) {
      return {
        items: parsed.items.filter((x): x is string => typeof x === 'string').slice(0, 12),
        notes: typeof parsed.notes === 'string' ? parsed.notes.slice(0, 220) : '',
      };
    }
  } catch {
    // Ignore corrupted entries
  }
  return DEFAULT_HOME_EQUIPMENT;
}

function readStoredDraft(uid: string): ActiveWorkoutDraft | null {
  try {
    const raw = window.localStorage.getItem(getDraftStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveWorkoutDraft;
    if (
      parsed &&
      typeof parsed.title === 'string' &&
      Array.isArray(parsed.strengthExercises) &&
      parsed.metcon
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupted storage entries
  }
  return null;
}

function extractReadableError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        return parsed.error;
      }
    } catch {
      // Plain error message
    }
    return err.message || fallback;
  }
  return fallback;
}

async function parseApiJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`El servidor devolvió una respuesta inesperada (HTTP ${response.status}).`);
  }
}

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [metrics, setMetrics] = useState<BodyMetric[]>([]);
  const [records, setRecords] = useState<ExerciseRecord[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [activeDraft, setActiveDraft] = useState<ActiveWorkoutDraft | null>(null);
  const [homeEquipment, setHomeEquipment] = useState<HomeEquipmentConfig>(DEFAULT_HOME_EQUIPMENT);
  const [generatingAI, setGeneratingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [modifyingAI, setModifyingAI] = useState(false);
  const [modifyError, setModifyError] = useState<string | null>(null);
  const [savingSession, setSavingSession] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingMetric, setSavingMetric] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const draftSyncTimerRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<{ uid: string; draft: ActiveWorkoutDraft | null } | null>(null);
  const gearSyncTimerRef = useRef<number | null>(null);
  const lastDraftTsRef = useRef<number>(0);
  const lastSyncedDraftSigRef = useRef<string>('');
  const cloudHydratedRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3800);
  }, []);

  const flushPendingDraftSync = useCallback(() => {
    if (draftSyncTimerRef.current !== null) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (!pending) return;
    pendingDraftRef.current = null;
    void saveActiveDraftToCloud(pending.uid, pending.draft).catch((err) => {
      console.warn('No se pudo sincronizar el borrador en Firestore:', err);
    });
  }, []);

  const updateActiveDraft = useCallback(
    (next: ActiveWorkoutDraft | null, immediate = false) => {
      const now = Date.now();
      const stamped: ActiveWorkoutDraft | null = next ? { ...next, updatedAtMs: now } : null;
      lastDraftTsRef.current = now;
      lastSyncedDraftSigRef.current = stamped ? JSON.stringify(stamped) : 'null';
      setActiveDraft(stamped);

      if (!user) return;

      try {
        const key = getDraftStorageKey(user.uid);
        if (stamped) {
          window.localStorage.setItem(key, JSON.stringify(stamped));
        } else {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignore storage quota errors
      }

      if (draftSyncTimerRef.current !== null) {
        window.clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = null;
      }

      if (immediate) {
        pendingDraftRef.current = null;
        void saveActiveDraftToCloud(user.uid, stamped).catch((err) => {
          console.warn('Error al guardar sesión activa en la nube:', err);
        });
      } else {
        pendingDraftRef.current = { uid: user.uid, draft: stamped };
        draftSyncTimerRef.current = window.setTimeout(() => {
          flushPendingDraftSync();
        }, 900);
      }
    },
    [user, flushPendingDraftSync],
  );

  // Flush unsaved edits immediately when switching apps or closing Safari on iPhone
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingDraftSync();
      }
    };
    const handlePageHide = () => {
      flushPendingDraftSync();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushPendingDraftSync]);

  const isStandaloneIos = useMemo(
    () =>
      typeof window !== 'undefined' &&
      'standalone' in window.navigator &&
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone),
    [],
  );

  useEffect(() => {
    let mounted = true;
    let authStateReceived = false;
    let redirectSettled = false;

    const tryMarkReady = () => {
      if (mounted && authStateReceived && redirectSettled) {
        setAuthReady(true);
      }
    };

    // Guard against iOS WebKit ever stalling getRedirectResult
    const fallbackTimer = window.setTimeout(() => {
      redirectSettled = true;
      tryMarkReady();
    }, 2500);

    void getRedirectResult(auth)
      .then((res) => {
        if (mounted && res?.user) {
          setUser(res.user);
        }
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const msg =
          err instanceof Error ? err.message : 'No se pudo completar el acceso con Google.';
        setAuthError(msg);
      })
      .finally(() => {
        window.clearTimeout(fallbackTimer);
        redirectSettled = true;
        tryMarkReady();
      });

    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      if (!mounted) return;
      setUser(firebaseUser);
      authStateReceived = true;
      tryMarkReady();
    });
    return () => {
      mounted = false;
      window.clearTimeout(fallbackTimer);
      unsub();
    };
  }, []);

  const loadUserData = useCallback(async (firebaseUser: User) => {
    setDataLoading(true);
    setDataError(null);
    cloudHydratedRef.current = false;
    try {
      const prof = await ensureUserProfile(firebaseUser.uid, firebaseUser.displayName || 'Atleta');
      const all = await fetchAllUserData(firebaseUser.uid);
      setProfile(prof);
      setSessions(all.sessions);
      setMetrics(all.metrics);
      setRecords(all.records);

      // Reconcile cloud activeDraft vs localStorage draft by timestamp
      const cloudDraft =
        prof.activeDraft &&
        typeof prof.activeDraft.title === 'string' &&
        Array.isArray(prof.activeDraft.strengthExercises) &&
        prof.activeDraft.metcon
          ? prof.activeDraft
          : null;
      const localDraft = readStoredDraft(firebaseUser.uid);

      let chosenDraft: ActiveWorkoutDraft | null = null;
      if (cloudDraft && localDraft) {
        const cloudTs = cloudDraft.updatedAtMs || cloudDraft.startedAtMs || 0;
        const localTs = localDraft.updatedAtMs || localDraft.startedAtMs || 0;
        chosenDraft = localTs > cloudTs ? localDraft : cloudDraft;
        if (localTs > cloudTs) {
          void saveActiveDraftToCloud(firebaseUser.uid, localDraft).catch(() => {});
        }
      } else if (cloudDraft) {
        chosenDraft = cloudDraft;
      } else if (localDraft) {
        chosenDraft = localDraft;
        void saveActiveDraftToCloud(firebaseUser.uid, localDraft).catch(() => {});
      }

      lastDraftTsRef.current = chosenDraft
        ? chosenDraft.updatedAtMs || chosenDraft.startedAtMs || Date.now()
        : 0;
      lastSyncedDraftSigRef.current = chosenDraft ? JSON.stringify(chosenDraft) : 'null';
      setActiveDraft(chosenDraft);

      // Sync chosen draft into localStorage
      try {
        const key = getDraftStorageKey(firebaseUser.uid);
        if (chosenDraft) {
          window.localStorage.setItem(key, JSON.stringify(chosenDraft));
        } else {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignore storage quota errors
      }

      // Reconcile homeEquipment from Firestore or localStorage
      const localGear = readStoredHomeGear(firebaseUser.uid);
      const chosenGear =
        prof.homeEquipment && Array.isArray(prof.homeEquipment.items)
          ? {
              items: prof.homeEquipment.items.slice(0, 12),
              notes: prof.homeEquipment.notes || '',
            }
          : localGear;
      setHomeEquipment(chosenGear);
      try {
        window.localStorage.setItem(
          getHomeGearStorageKey(firebaseUser.uid),
          JSON.stringify(chosenGear),
        );
      } catch {
        // Ignore
      }

      cloudHydratedRef.current = true;
    } catch (err: unknown) {
      setDataError(
        extractReadableError(
          err,
          'No se pudo cargar tu historial desde Firebase. Comprueba tu conexión e inténtalo de nuevo.',
        ),
      );
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      if (draftSyncTimerRef.current !== null) {
        window.clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = null;
      }
      pendingDraftRef.current = null;
      cloudHydratedRef.current = false;
      setProfile(null);
      setSessions([]);
      setMetrics([]);
      setRecords([]);
      setActiveDraft(null);
      setHomeEquipment(DEFAULT_HOME_EQUIPMENT);
      setDataError(null);
      return;
    }

    void loadUserData(user);
  }, [authReady, user, loadUserData]);

  // Real-time cross-device sync for active workout draft & home equipment
  useEffect(() => {
    if (!user || !profile) return;
    const unsub = subscribeToUserProfileSync(user.uid, (syncData) => {
      if (!cloudHydratedRef.current) return;

      // Sync home equipment if updated on another device
      if (syncData.homeEquipment && Array.isArray(syncData.homeEquipment.items)) {
        const nextGear: HomeEquipmentConfig = {
          items: syncData.homeEquipment.items.slice(0, 12),
          notes: syncData.homeEquipment.notes || '',
        };
        setHomeEquipment((curr) =>
          JSON.stringify(curr) === JSON.stringify(nextGear) ? curr : nextGear,
        );
        try {
          window.localStorage.setItem(
            getHomeGearStorageKey(user.uid),
            JSON.stringify(nextGear),
          );
        } catch {
          // Ignore
        }
      }

      // Skip incoming draft snapshot while a local debounced write is still pending
      if (pendingDraftRef.current) return;

      const incoming =
        syncData.activeDraft &&
        typeof syncData.activeDraft.title === 'string' &&
        Array.isArray(syncData.activeDraft.strengthExercises) &&
        syncData.activeDraft.metcon
          ? syncData.activeDraft
          : null;

      const incomingSig = incoming ? JSON.stringify(incoming) : 'null';
      if (incomingSig === lastSyncedDraftSigRef.current) return;

      if (incoming) {
        const incomingTs = incoming.updatedAtMs || incoming.startedAtMs || 0;
        if (incomingTs >= lastDraftTsRef.current) {
          lastDraftTsRef.current = incomingTs;
          lastSyncedDraftSigRef.current = incomingSig;
          setActiveDraft(incoming);
          try {
            window.localStorage.setItem(getDraftStorageKey(user.uid), incomingSig);
          } catch {
            // Ignore
          }
        }
      } else {
        // Cloud draft was explicitly cleared (finished or discarded on another device)
        lastSyncedDraftSigRef.current = 'null';
        setActiveDraft(null);
        try {
          window.localStorage.removeItem(getDraftStorageKey(user.uid));
        } catch {
          // Ignore
        }
      }
    });

    return unsub;
  }, [user, profile]);

  const handleUpdateHomeEquipment = useCallback(
    (next: HomeEquipmentConfig) => {
      setHomeEquipment(next);
      if (!user) return;
      try {
        window.localStorage.setItem(getHomeGearStorageKey(user.uid), JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      if (gearSyncTimerRef.current !== null) {
        window.clearTimeout(gearSyncTimerRef.current);
      }
      gearSyncTimerRef.current = window.setTimeout(() => {
        void saveHomeEquipmentToCloud(user.uid, next).catch((err) => {
          console.warn('No se pudo sincronizar el material de casa:', err);
        });
      }, 600);
    },
    [user],
  );

  const recordsMap = useMemo(() => {
    const map = new Map<string, ExerciseRecord>();
    for (const r of records) {
      map.set(r.exerciseKey, r);
    }
    return map;
  }, [records]);

  const recoveryList = useMemo(() => computeMuscleRecovery(sessions), [sessions]);
  const recommendation = useMemo(
    () => recommendNextDay(sessions, recoveryList),
    [sessions, recoveryList],
  );
  const consistency = useMemo(
    () => computeConsistencyStats(sessions, profile?.weeklyTarget || 4),
    [sessions, profile?.weeklyTarget],
  );

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        !isStandaloneIos &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr: unknown) {
          setAuthError(
            redirectErr instanceof Error
              ? redirectErr.message
              : 'No se pudo completar el acceso con Google.',
          );
        }
      } else if (isStandaloneIos) {
        setAuthError(
          'iOS bloquea el login de Google en el acceso directo antiguo en modo aislado. Borra el icono de inicio, abre la web en Safari y vuelve a pulsar Compartir → Añadir a pantalla de inicio.',
        );
      } else if (code !== 'auth/popup-closed-by-user') {
        const msg =
          err instanceof Error ? err.message : 'No se pudo completar el acceso con Google.';
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    flushPendingDraftSync();
    try {
      await signOut(auth);
    } catch (err: unknown) {
      showToast(extractReadableError(err, 'No se pudo cerrar la sesión.'));
    }
  };

  const handleDiscardDraft = useCallback(() => {
    updateActiveDraft(null, true);
    setModifyError(null);
    setSaveError(null);
    setActiveTab('today');
    showToast('Rutina eliminada. Ya puedes generar otra.');
  }, [updateActiveDraft, showToast]);

  const handleStartTemplate = (dayType: DayType, strengthFormat: StrengthFormat = 'classic') => {
    setAiError(null);
    setModifyError(null);
    setSaveError(null);
    const draft = buildDraftFromTemplate(dayType, recordsMap, undefined, strengthFormat);
    updateActiveDraft(draft, true);
    setActiveTab('workout');
  };

  const handleGenerateAI = async (
    dayType: DayType,
    targetDurationMin: number,
    sorenessNotes: string,
    sleepScore: number,
    energyScore: number,
    functionalStyle: FunctionalStyle,
    specificRequests: string,
    trainingLocation: TrainingLocation,
    currentHomeEquipment: HomeEquipmentConfig,
    strengthFormat: StrengthFormat,
  ) => {
    setGeneratingAI(true);
    setAiError(null);
    setModifyError(null);
    setSaveError(null);
    try {
      const response = await fetch('/api/generate-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dayType,
          targetDurationMin,
          sorenessNotes,
          sleepScore,
          energyScore,
          functionalStyle,
          strengthFormat,
          specificRequests,
          trainingLocation,
          homeEquipment: trainingLocation === 'home' ? currentHomeEquipment : undefined,
          muscleRecovery: recoveryList.map((r) => ({
            group: r.group,
            label: r.label,
            recoveryPct: r.recoveryPct,
            hoursSinceLast: r.hoursSinceLast,
            status: r.statusLabel,
          })),
          recentSessions: sessions.slice(0, 4).map((s) => ({
            dateIso: s.dateIso,
            dayType: s.dayType,
            title: s.title,
            primaryMuscles: s.primaryMuscles,
            rpe: s.rpe,
          })),
          recentFunctionalHistory: sessions.slice(0, 6).map((s) => ({
            dateIso: s.dateIso,
            title: s.metcon.title,
            format: s.metcon.format,
            movements: s.metcon.movements,
          })),
          exerciseRecords: records.slice(0, 18).map((r) => ({
            exerciseKey: r.exerciseKey,
            name: r.exerciseName,
            lastWeightKg: r.lastWeightKg,
            lastReps: r.lastReps,
            bestEstimated1RM: r.bestEstimated1RM,
          })),
        }),
      });

      const payload = await parseApiJson(response);
      if (!response.ok || !payload.session) {
        throw new Error(
          typeof payload.error === 'string'
            ? payload.error
            : 'Error al generar la sesión con el servidor.',
        );
      }

      const gen = payload.session as {
        dayType: DayType;
        title: string;
        estimatedDurationMin: number;
        primaryMuscles: ActiveWorkoutDraft['primaryMuscles'];
        secondaryMuscles: ActiveWorkoutDraft['secondaryMuscles'];
        warmupSummary: string;
        coachRationale: string;
        strengthExercises: {
          exerciseKey: string;
          name: string;
          muscleGroup: ActiveWorkoutDraft['primaryMuscles'][number];
          role?: StrengthExerciseRole;
          format?: ExerciseStrengthFormat;
          intervalSec?: number;
          targetSets: number;
          targetReps: string;
          suggestedWeightKg: number;
          restSec: number;
          cue: string;
        }[];
        metcon: {
          format: ActiveWorkoutDraft['metcon']['format'];
          title: string;
          durationMin: number;
          description: string;
          movements: string[];
        };
        coreFinisher: string;
      };

      const noteParts = [`Check-in: Sueño ${sleepScore}/5 · Energía ${energyScore}/5`];
      if (trainingLocation === 'home') {
        const gearLabel =
          currentHomeEquipment.items.length > 0
            ? currentHomeEquipment.items.join(', ')
            : 'Peso corporal';
        noteParts.push(`En casa (${gearLabel})`);
      }
      if (specificRequests.trim()) {
        noteParts.push(`Petición: ${specificRequests.trim()}`);
      }
      if (sorenessNotes.trim()) {
        noteParts.push(`Molestias: ${sorenessNotes.trim()}`);
      }
      const initialNotes = noteParts.join(' · ').slice(0, 600);

      const draft: ActiveWorkoutDraft = {
        dayType: gen.dayType,
        title: gen.title,
        source: 'ai',
        estimatedDurationMin: gen.estimatedDurationMin,
        primaryMuscles: gen.primaryMuscles,
        secondaryMuscles: gen.secondaryMuscles,
        warmupSummary: gen.warmupSummary,
        coachRationale: gen.coachRationale,
        strengthExercises: gen.strengthExercises.map((ex, idx) => {
          const rec = recordsMap.get(ex.exerciseKey);
          const startWeight = ex.suggestedWeightKg || rec?.lastWeightKg || 0;
          const defaultReps = parseInt(ex.targetReps, 10) || rec?.lastReps || 8;
          const format: ExerciseStrengthFormat =
            ex.format === 'emom_2min' ? 'emom_2min' : 'classic';
          const role: StrengthExerciseRole =
            ex.role === 'primary' || ex.role === 'accessory'
              ? ex.role
              : idx === 0
                ? 'primary'
                : 'accessory';
          return {
            exerciseKey: ex.exerciseKey,
            name: ex.name,
            muscleGroup: ex.muscleGroup,
            role,
            format,
            ...(format === 'emom_2min' ? { intervalSec: ex.intervalSec || 120 } : {}),
            targetSets: ex.targetSets,
            targetReps: ex.targetReps,
            suggestedWeightKg: startWeight,
            restSec: ex.restSec,
            cue: ex.cue,
            sets: Array.from({ length: ex.targetSets }, (_, i) => ({
              setNumber: i + 1,
              weightKg: startWeight,
              reps: defaultReps,
              rpe: 8,
              completed: false,
              isWarmup: false,
            })),
          };
        }),
        metcon: {
          format: gen.metcon.format,
          title: gen.metcon.title,
          durationMin: gen.metcon.durationMin,
          description: gen.metcon.description,
          movements: gen.metcon.movements,
          resultScore: '',
          completed: false,
        },
        coreFinisher: gen.coreFinisher,
        startedAtMs: Date.now(),
        rpe: 8,
        notes: initialNotes,
      };

      updateActiveDraft(draft, true);
      setActiveTab('workout');
      showToast('Sesión guardada en la nube. Puedes seguirla desde tu móvil o PC.');
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'No se pudo conectar con el generador IA.');
    } finally {
      setGeneratingAI(false);
    }
  };

  const handleModifyWithAI = async (instruction: string) => {
    if (!activeDraft) return;
    setModifyingAI(true);
    setModifyError(null);
    setSaveError(null);
    try {
      const response = await fetch('/api/modify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction,
          currentSession: {
            dayType: activeDraft.dayType,
            title: activeDraft.title,
            estimatedDurationMin: activeDraft.estimatedDurationMin,
            primaryMuscles: activeDraft.primaryMuscles,
            secondaryMuscles: activeDraft.secondaryMuscles,
            warmupSummary: activeDraft.warmupSummary,
            coachRationale: activeDraft.coachRationale,
            strengthExercises: activeDraft.strengthExercises.map((ex, idx) => ({
              exerciseKey: ex.exerciseKey,
              name: ex.name,
              muscleGroup: ex.muscleGroup,
              role: ex.role ?? (idx === 0 ? 'primary' : 'accessory'),
              format: ex.format ?? 'classic',
              ...(ex.format === 'emom_2min' ? { intervalSec: ex.intervalSec || 120 } : {}),
              targetSets: ex.targetSets,
              targetReps: ex.targetReps,
              suggestedWeightKg: ex.suggestedWeightKg ?? 0,
              restSec: ex.restSec,
              cue: ex.cue ?? '',
            })),
            metcon: {
              format: activeDraft.metcon.format,
              title: activeDraft.metcon.title,
              durationMin: activeDraft.metcon.durationMin,
              description: activeDraft.metcon.description,
              movements: activeDraft.metcon.movements,
            },
            coreFinisher: activeDraft.coreFinisher,
          },
          muscleRecovery: recoveryList.map((r) => ({
            group: r.group,
            label: r.label,
            recoveryPct: r.recoveryPct,
            hoursSinceLast: r.hoursSinceLast,
            status: r.statusLabel,
          })),
          exerciseRecords: records.slice(0, 18).map((r) => ({
            exerciseKey: r.exerciseKey,
            name: r.exerciseName,
            lastWeightKg: r.lastWeightKg,
            lastReps: r.lastReps,
            bestEstimated1RM: r.bestEstimated1RM,
          })),
        }),
      });

      const payload = await parseApiJson(response);
      if (!response.ok || !payload.session) {
        throw new Error(
          typeof payload.error === 'string'
            ? payload.error
            : 'No se pudo modificar la sesión con IA.',
        );
      }

      const gen = payload.session as {
        dayType: DayType;
        title: string;
        estimatedDurationMin: number;
        primaryMuscles: ActiveWorkoutDraft['primaryMuscles'];
        secondaryMuscles: ActiveWorkoutDraft['secondaryMuscles'];
        warmupSummary: string;
        coachRationale: string;
        strengthExercises: {
          exerciseKey: string;
          name: string;
          muscleGroup: ActiveWorkoutDraft['primaryMuscles'][number];
          role?: StrengthExerciseRole;
          format?: ExerciseStrengthFormat;
          intervalSec?: number;
          targetSets: number;
          targetReps: string;
          suggestedWeightKg: number;
          restSec: number;
          cue: string;
        }[];
        metcon: {
          format: ActiveWorkoutDraft['metcon']['format'];
          title: string;
          durationMin: number;
          description: string;
          movements: string[];
        };
        coreFinisher: string;
      };

      const existingExercisesByKey = new Map(
        activeDraft.strengthExercises.map((ex) => [ex.exerciseKey, ex]),
      );

      const mergedExercises = gen.strengthExercises.map((ex, idx) => {
        const existingEx = existingExercisesByKey.get(ex.exerciseKey);
        const rec = recordsMap.get(ex.exerciseKey);
        const startWeight = ex.suggestedWeightKg || rec?.lastWeightKg || 0;
        const defaultReps = parseInt(ex.targetReps, 10) || rec?.lastReps || 8;
        const format: ExerciseStrengthFormat =
          ex.format === 'emom_2min' ? 'emom_2min' : 'classic';
        const role: StrengthExerciseRole =
          ex.role === 'primary' || ex.role === 'accessory'
            ? ex.role
            : idx === 0
              ? 'primary'
              : 'accessory';

        const sets = existingEx
          ? existingEx.sets.length === ex.targetSets
            ? existingEx.sets
            : Array.from({ length: ex.targetSets }, (_, i) => {
                const prev = existingEx.sets[i];
                return (
                  prev || {
                    setNumber: i + 1,
                    weightKg: existingEx.sets[existingEx.sets.length - 1]?.weightKg ?? startWeight,
                    reps: existingEx.sets[existingEx.sets.length - 1]?.reps ?? defaultReps,
                    rpe: 8,
                    completed: false,
                    isWarmup: false,
                  }
                );
              })
          : Array.from({ length: ex.targetSets }, (_, i) => ({
              setNumber: i + 1,
              weightKg: startWeight,
              reps: defaultReps,
              rpe: 8,
              completed: false,
              isWarmup: false,
            }));

        return {
          exerciseKey: ex.exerciseKey,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          role,
          format,
          ...(format === 'emom_2min' ? { intervalSec: ex.intervalSec || 120 } : {}),
          targetSets: ex.targetSets,
          targetReps: ex.targetReps,
          suggestedWeightKg: startWeight,
          restSec: ex.restSec,
          cue: ex.cue,
          sets,
        };
      });

      const sameMetcon =
        gen.metcon.format === activeDraft.metcon.format &&
        gen.metcon.title === activeDraft.metcon.title &&
        gen.metcon.durationMin === activeDraft.metcon.durationMin;

      updateActiveDraft(
        {
          ...activeDraft,
          dayType: gen.dayType,
          title: gen.title,
          source: 'ai',
          estimatedDurationMin: gen.estimatedDurationMin,
          primaryMuscles: gen.primaryMuscles,
          secondaryMuscles: gen.secondaryMuscles,
          warmupSummary: gen.warmupSummary,
          coachRationale: gen.coachRationale,
          strengthExercises: mergedExercises,
          metcon: {
            format: gen.metcon.format,
            title: gen.metcon.title,
            durationMin: gen.metcon.durationMin,
            description: gen.metcon.description,
            movements: gen.metcon.movements,
            resultScore: sameMetcon ? activeDraft.metcon.resultScore : '',
            completed: sameMetcon ? activeDraft.metcon.completed : false,
          },
          coreFinisher: gen.coreFinisher,
        },
        true,
      );

      showToast('Entrenamiento actualizado y sincronizado en la nube.');
    } catch (err: unknown) {
      setModifyError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con la IA para modificar la sesión.',
      );
    } finally {
      setModifyingAI(false);
    }
  };

  const handleRequestAlternatives = async (
    exerciseName: string,
    muscleGroup: MuscleGroup,
    reason: string,
  ): Promise<ExerciseAlternative[]> => {
    const response = await fetch('/api/exercise-alternatives', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exerciseName, muscleGroup, reason }),
    });
    const payload = await parseApiJson(response);
    if (!response.ok || !Array.isArray(payload.alternatives)) {
      throw new Error(
        typeof payload.error === 'string'
          ? payload.error
          : 'No se pudieron obtener alternativas de IA.',
      );
    }
    return payload.alternatives as ExerciseAlternative[];
  };

  const handleSaveSession = async () => {
    if (!user || !activeDraft) return;
    setSavingSession(true);
    setSaveError(null);
    try {
      const { session, updatedRecords } = await saveCompletedSession(
        user.uid,
        activeDraft,
        recordsMap,
      );
      setSessions((prev) => [session, ...prev]);
      setRecords((prev) => {
        const nextMap = new Map(prev.map((r) => [r.exerciseKey, r]));
        for (const ur of updatedRecords) {
          nextMap.set(ur.exerciseKey, ur);
        }
        return Array.from(nextMap.values()).sort((a, b) => b.bestEstimated1RM - a.bestEstimated1RM);
      });
      if (draftSyncTimerRef.current !== null) {
        window.clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = null;
      }
      pendingDraftRef.current = null;
      lastSyncedDraftSigRef.current = 'null';
      setActiveDraft(null);
      try {
        window.localStorage.removeItem(getDraftStorageKey(user.uid));
      } catch {
        // Ignore
      }
      setModifyError(null);
      setActiveTab('today');
      showToast('Sesión guardada. Recuperación muscular y marcas actualizadas.');
    } catch (err: unknown) {
      setSaveError(
        extractReadableError(
          err,
          'No se pudo guardar la sesión en la nube. Revisa tu conexión e inténtalo otra vez.',
        ),
      );
    } finally {
      setSavingSession(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!user) return;
    try {
      await deleteWorkoutSession(user.uid, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      showToast('Sesión eliminada del historial.');
    } catch (err: unknown) {
      showToast(extractReadableError(err, 'No se pudo eliminar la sesión.'));
    }
  };

  const handleAddMetric = async (input: NewBodyMetricInput): Promise<boolean> => {
    if (!user || !profile) return false;
    setSavingMetric(true);
    try {
      const created = await addBodyMetric(user.uid, profile, input);
      setMetrics((prev) => [created, ...prev].sort((a, b) => b.recordedAtMs - a.recordedAtMs));
      showToast('Medición corporal guardada en la nube.');
      return true;
    } catch (err: unknown) {
      showToast(extractReadableError(err, 'No se pudo guardar la medición corporal.'));
      return false;
    } finally {
      setSavingMetric(false);
    }
  };

  const handleDeleteMetric = async (metricId: string) => {
    if (!user) return;
    try {
      await deleteBodyMetric(user.uid, metricId);
      setMetrics((prev) => prev.filter((m) => m.id !== metricId));
      showToast('Registro de medida eliminado.');
    } catch (err: unknown) {
      showToast(extractReadableError(err, 'No se pudo eliminar el registro de medida.'));
    }
  };

  const handleUpdateProfile = async (updates: {
    heightCm: number;
    sex: 'male' | 'female';
    weeklyTarget: number;
  }) => {
    if (!user || !profile) return;
    try {
      await updateUserProfile(user.uid, updates);
      setProfile({ ...profile, ...updates });
      showToast('Parámetros del atleta actualizados.');
    } catch (err: unknown) {
      showToast(extractReadableError(err, 'No se pudieron actualizar los parámetros.'));
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#060A12] flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#38BDF8] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
        isStandaloneIos={isStandaloneIos}
      />
    );
  }

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'today', label: 'Hoy', icon: LayoutDashboard },
    { id: 'workout', label: activeDraft ? 'En curso' : 'Entrenar', icon: Dumbbell },
    { id: 'progress', label: 'Progreso', icon: TrendingUp },
    { id: 'history', label: 'Historial', icon: History },
    { id: 'plan', label: 'Ciclo 4D', icon: CalendarDays },
  ];

  const pageTitleMap: Record<NavTab, string> = {
    today: 'Panel de entrenamiento',
    workout: 'Sesión en vivo · Modo Box',
    progress: 'Progreso y recomposición',
    history: 'Historial de sesiones',
    plan: 'Ciclo equilibrado 4 días',
  };

  return (
    <div className="min-h-[100dvh] bg-[#060A12] text-[#F1F5F9] flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-[#1E2E47] bg-[#060A12] sticky top-0 h-screen">
        <div className="px-6 h-16 flex items-center border-b border-[#1E2E47]">
          <span className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap">
            V-<span className="text-[#38BDF8]">FORGE</span>
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px] ${
                  active
                    ? 'bg-[#0C1320] text-[#38BDF8] border border-[#38BDF8]/50'
                    : 'text-[#8FA6C4] hover:text-[#F1F5F9] hover:bg-[#0C1320]/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'workout' && activeDraft && (
                  <span className="text-[11px] font-mono-tabular text-[#7DD3FC]">Activa</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1E2E47] space-y-3">
          <div className="text-xs space-y-0.5 px-1">
            <p className="font-medium text-[#F1F5F9] truncate">
              {profile?.displayName || user.displayName || 'Atleta'}
            </p>
            <p className="text-[#8FA6C4] font-mono-tabular">
              Semana {consistency.sessionsThisWeek}/{consistency.weeklyTarget} · Box 4D
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#1E2E47] text-xs text-[#8FA6C4] hover:text-[#F1F5F9] hover:border-[#38BDF8]/50 transition-colors min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Top Bar (iPhone safe-area aware) */}
        <header className="sticky top-0 z-30 bg-[#060A12]/95 backdrop-blur-md border-b border-[#1E2E47] pt-[env(safe-area-inset-top)]">
          <div className="h-14 lg:h-16 px-4 sm:px-8 flex items-center justify-between gap-3 sm:gap-6">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <span className="lg:hidden font-display text-xl font-bold text-[#F1F5F9] whitespace-nowrap shrink-0">
                V-<span className="text-[#38BDF8]">FORGE</span>
              </span>
              <span className="lg:hidden text-[#1E2E47]">/</span>
              <h1 className="text-sm sm:text-base font-semibold text-[#F1F5F9] truncate">
                {pageTitleMap[activeTab]}
              </h1>
            </div>

            <div className="hidden md:flex items-center gap-4 text-xs font-mono-tabular text-[#8FA6C4] whitespace-nowrap shrink-0">
              <span>
                Semana {consistency.sessionsThisWeek}/{consistency.weeklyTarget}
              </span>
              <span aria-hidden="true">·</span>
              <span>Racha {consistency.currentWeekStreak} sem</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeTab !== 'workout' && activeDraft ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('workout')}
                  className="px-3 sm:px-3.5 py-2 rounded-lg bg-[#38BDF8] text-[#03111F] text-xs font-bold hover:bg-[#7DD3FC] transition-colors whitespace-nowrap min-h-[38px]"
                >
                  Volver a sesión
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#1E2E47] text-[#8FA6C4] hover:text-[#F1F5F9]"
                  aria-label="Cerrar sesión"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport Content */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-3.5 sm:px-8 py-5 lg:py-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-12">
          {dataError ? (
            <div className="max-w-lg mx-auto my-12 bg-[#0C1320] border border-[#38BDF8]/50 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-[#38BDF8]">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h2 className="font-display text-2xl font-bold text-[#F1F5F9]">
                  No se pudo sincronizar tu cuenta
                </h2>
              </div>
              <p className="text-sm text-[#CBD5E1] leading-relaxed break-words">{dataError}</p>
              <button
                type="button"
                onClick={() => void loadUserData(user)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-bold hover:bg-[#7DD3FC] transition-colors min-h-[44px]"
              >
                <RotateCcw className="w-4 h-4" />
                Reintentar sincronización
              </button>
            </div>
          ) : dataLoading || !profile ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#8FA6C4]">
              <Loader2 className="w-6 h-6 text-[#38BDF8] animate-spin" />
              <p className="text-sm">Sincronizando tu historial y recuperación...</p>
            </div>
          ) : (
            <>
              {activeTab === 'today' && (
                <TodayDashboard
                  consistency={consistency}
                  recoveryList={recoveryList}
                  recommendation={recommendation}
                  recentSessions={sessions}
                  latestMetric={metrics[0]}
                  hasActiveDraft={Boolean(activeDraft)}
                  activeDraftTitle={activeDraft?.title}
                  homeEquipment={homeEquipment}
                  onChangeHomeEquipment={handleUpdateHomeEquipment}
                  generatingAI={generatingAI}
                  aiError={aiError}
                  onGenerateAI={handleGenerateAI}
                  onStartTemplate={handleStartTemplate}
                  onResumeDraft={() => setActiveTab('workout')}
                  onDiscardDraft={handleDiscardDraft}
                  onOpenHistory={() => setActiveTab('history')}
                  onOpenProgress={() => setActiveTab('progress')}
                />
              )}

              {activeTab === 'workout' &&
                (activeDraft ? (
                  <ActiveSessionView
                    draft={activeDraft}
                    recordsMap={recordsMap}
                    saving={savingSession}
                    saveError={saveError}
                    modifyingAI={modifyingAI}
                    modifyError={modifyError}
                    onChangeDraft={(next) => updateActiveDraft(next, false)}
                    onModifyWithAI={handleModifyWithAI}
                    onRequestAlternatives={handleRequestAlternatives}
                    onSaveSession={handleSaveSession}
                    onDiscardDraft={handleDiscardDraft}
                  />
                ) : (
                  <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-10 text-center space-y-4 max-w-xl mx-auto">
                    <Activity className="w-8 h-8 text-[#38BDF8] mx-auto" />
                    <h2 className="font-display text-3xl font-bold text-[#F1F5F9]">
                      Ninguna sesión activa ahora
                    </h2>
                    <p className="text-sm text-[#8FA6C4]">
                      Pide a la IA una sesión adaptada a tu recuperación desde el panel Hoy o elige
                      directamente uno de los 4 días del ciclo.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('today')}
                        className="px-5 py-2.5 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-bold hover:bg-[#7DD3FC] min-h-[44px]"
                      >
                        Ir al panel Hoy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartTemplate(recommendation.dayType, 'classic')}
                        className="px-5 py-2.5 rounded-lg border border-[#1E2E47] bg-[#060A12] text-sm font-medium text-[#F1F5F9] hover:border-[#38BDF8] min-h-[44px]"
                      >
                        Iniciar día recomendado
                      </button>
                    </div>
                  </div>
                ))}

              {activeTab === 'progress' && (
                <ProgressView
                  profile={profile}
                  sessions={sessions}
                  metrics={metrics}
                  records={records}
                  savingMetric={savingMetric}
                  onAddMetric={handleAddMetric}
                  onDeleteMetric={handleDeleteMetric}
                  onUpdateProfile={handleUpdateProfile}
                />
              )}

              {activeTab === 'history' && (
                <HistoryView sessions={sessions} onDeleteSession={handleDeleteSession} />
              )}

              {activeTab === 'plan' && (
                <PlanView
                  recommendedDay={recommendation.dayType}
                  onStartTemplate={handleStartTemplate}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (iPhone Home Indicator safe-area aware) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#060A12]/95 backdrop-blur-md border-t border-[#1E2E47] pb-[env(safe-area-inset-bottom)]">
        <div className="h-14 grid grid-cols-5 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#38BDF8]' : 'text-[#8FA6C4]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
                {item.id === 'workout' && activeDraft && !active && (
                  <span
                    className="absolute top-2 right-[calc(50%-14px)] w-1.5 h-1.5 rounded-full bg-[#38BDF8]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Feedback Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-[#0C1320] border border-[#38BDF8]/70 text-[#F1F5F9] text-xs font-medium px-4 py-3 rounded-lg shadow-xl sm:max-w-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
