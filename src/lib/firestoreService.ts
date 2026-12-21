import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ActiveWorkoutDraft,
  BodyMetric,
  ExerciseRecord,
  HomeEquipmentConfig,
  UserProfile,
  WorkoutSession,
} from '../types';
import {
  calculateUsNavyBodyFat,
  calculateVTaperRatio,
  estimate1RM,
  getTodayIso,
} from './trainingEngine';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeExerciseKey(key: string): string {
  const cleaned = key
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
  return cleaned || `ex_${Date.now()}`;
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const profilePayload = {
      uid,
      displayName: (displayName || 'Atleta').trim().slice(0, 100),
      heightCm: 176,
      sex: 'male' as const,
      weeklyTarget: 4,
      experienceLevel: 'intermediate' as const,
      equipment: 'box_full',
      goalSummary: 'Recomposición corporal Full-Body en formato clase CrossFit (4 días/semana)',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, profilePayload);
    return {
      ...profilePayload,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'displayName' | 'heightCm' | 'sex' | 'weeklyTarget' | 'experienceLevel' | 'goalSummary'
    >
  >,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) {
    payload.displayName = updates.displayName.trim().slice(0, 100) || 'Atleta';
  }
  if (updates.heightCm !== undefined) {
    payload.heightCm = Math.min(250, Math.max(100, Number(updates.heightCm)));
  }
  if (updates.sex !== undefined) {
    payload.sex = updates.sex;
  }
  if (updates.weeklyTarget !== undefined) {
    payload.weeklyTarget = Math.min(7, Math.max(1, Math.round(Number(updates.weeklyTarget))));
  }
  if (updates.experienceLevel !== undefined) {
    payload.experienceLevel = updates.experienceLevel;
  }
  if (updates.goalSummary !== undefined) {
    payload.goalSummary = updates.goalSummary.trim().slice(0, 200);
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export function sanitizeDraftForFirestore(draft: ActiveWorkoutDraft): ActiveWorkoutDraft {
  return {
    dayType: draft.dayType,
    title: String(draft.title || 'Sesión Híbrida').slice(0, 120),
    source: draft.source === 'ai' ? 'ai' : 'template',
    estimatedDurationMin: Math.min(180, Math.max(15, Math.round(Number(draft.estimatedDurationMin) || 55))),
    primaryMuscles: Array.isArray(draft.primaryMuscles) && draft.primaryMuscles.length > 0
      ? draft.primaryMuscles.slice(0, 6)
      : ['back_lats'],
    secondaryMuscles: Array.isArray(draft.secondaryMuscles) ? draft.secondaryMuscles.slice(0, 6) : [],
    warmupSummary: String(draft.warmupSummary || '').slice(0, 400),
    coachRationale: String(draft.coachRationale || '').slice(0, 600),
    strengthExercises: (draft.strengthExercises || []).slice(0, 10).map((ex, exIdx) => ({
      exerciseKey: sanitizeExerciseKey(ex.exerciseKey || `ex_${exIdx + 1}`),
      name: String(ex.name || `Ejercicio ${exIdx + 1}`).slice(0, 100),
      muscleGroup: ex.muscleGroup || 'back_lats',
      role: ex.role === 'primary' || ex.role === 'accessory' ? ex.role : exIdx === 0 ? 'primary' : 'accessory',
      format: ex.format === 'emom_2min' ? 'emom_2min' : 'classic',
      ...(ex.format === 'emom_2min' ? { intervalSec: Math.min(240, Math.max(60, Math.round(Number(ex.intervalSec) || 120))) } : {}),
      targetSets: Math.min(10, Math.max(1, Math.round(Number(ex.targetSets) || 4))),
      targetReps: String(ex.targetReps || '8-10').slice(0, 24),
      suggestedWeightKg: Math.min(600, Math.max(0, Number(ex.suggestedWeightKg) || 0)),
      restSec: Math.min(300, Math.max(15, Math.round(Number(ex.restSec) || 90))),
      cue: String(ex.cue || '').slice(0, 200),
      sets: (ex.sets || []).slice(0, 10).map((s, sIdx) => ({
        setNumber: sIdx + 1,
        weightKg: Math.min(600, Math.max(0, Number(s.weightKg) || 0)),
        reps: Math.min(200, Math.max(0, Math.round(Number(s.reps) || 0))),
        rpe: Math.min(10, Math.max(1, Number(s.rpe) || 8)),
        completed: Boolean(s.completed),
        isWarmup: Boolean(s.isWarmup),
      })),
    })),
    metcon: {
      format: draft.metcon?.format || 'EMOM',
      title: String(draft.metcon?.title || 'Bloque Funcional').slice(0, 120),
      durationMin: Math.min(60, Math.max(1, Math.round(Number(draft.metcon?.durationMin) || 16))),
      description: String(draft.metcon?.description || '').slice(0, 500),
      movements: Array.isArray(draft.metcon?.movements)
        ? draft.metcon.movements.slice(0, 10).map((m) => String(m).slice(0, 160))
        : [],
      resultScore: String(draft.metcon?.resultScore || '').slice(0, 120),
      completed: Boolean(draft.metcon?.completed),
    },
    coreFinisher: String(draft.coreFinisher || '').slice(0, 400),
    startedAtMs: Number(draft.startedAtMs) || Date.now(),
    updatedAtMs: Number(draft.updatedAtMs) || Date.now(),
    rpe: Math.min(10, Math.max(1, Number(draft.rpe) || 8)),
    notes: String(draft.notes || '').slice(0, 600),
  };
}

export async function saveActiveDraftToCloud(
  uid: string,
  draft: ActiveWorkoutDraft | null,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  await setDoc(
    ref,
    {
      activeDraft: draft ? sanitizeDraftForFirestore(draft) : null,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function saveHomeEquipmentToCloud(
  uid: string,
  gear: HomeEquipmentConfig,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  await setDoc(
    ref,
    {
      homeEquipment: {
        items: (gear.items || []).slice(0, 12).map((x) => String(x).slice(0, 60)),
        notes: String(gear.notes || '').slice(0, 220),
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export function subscribeToUserProfileSync(
  uid: string,
  onSync: (data: {
    activeDraft?: ActiveWorkoutDraft | null;
    homeEquipment?: HomeEquipmentConfig;
  }) => void,
): () => void {
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data() as Partial<UserProfile>;
      onSync({
        activeDraft: raw.activeDraft ?? null,
        homeEquipment: raw.homeEquipment,
      });
    },
    (err) => {
      console.warn('Profile sync snapshot warning:', err.message);
    },
  );
}

export async function fetchAllUserData(uid: string): Promise<{
  sessions: WorkoutSession[];
  metrics: BodyMetric[];
  records: ExerciseRecord[];
}> {
  const sessionsPath = `users/${uid}/sessions`;
  const metricsPath = `users/${uid}/metrics`;
  const recordsPath = `users/${uid}/records`;

  try {
    const [sessionsSnap, metricsSnap, recordsSnap] = await Promise.all([
      getDocs(query(collection(db, sessionsPath), where('userId', '==', uid), limit(120))),
      getDocs(query(collection(db, metricsPath), where('userId', '==', uid), limit(120))),
      getDocs(query(collection(db, recordsPath), where('userId', '==', uid), limit(120))),
    ]);

    const sessions: WorkoutSession[] = sessionsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WorkoutSession, 'id'>) }))
      .sort((a, b) => b.performedAtMs - a.performedAtMs);

    const metrics: BodyMetric[] = metricsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<BodyMetric, 'id'>) }))
      .sort((a, b) => b.recordedAtMs - a.recordedAtMs);

    const records: ExerciseRecord[] = recordsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExerciseRecord, 'id'>) }))
      .sort((a, b) => b.bestEstimated1RM - a.bestEstimated1RM);

    return { sessions, metrics, records };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export async function saveCompletedSession(
  uid: string,
  draft: ActiveWorkoutDraft,
  existingRecordsMap: Map<string, ExerciseRecord>,
): Promise<{ session: WorkoutSession; updatedRecords: ExerciseRecord[] }> {
  const sessionId = makeSafeId('ses');
  const nowMs = Date.now();
  const dateIso = getTodayIso();
  const elapsedMin = Math.min(
    240,
    Math.max(5, Math.round((nowMs - draft.startedAtMs) / 60000) || draft.estimatedDurationMin),
  );

  // Calculate total effective strength volume (exclude warmup sets)
  let totalVolumeKg = 0;
  const cleanedExercises = draft.strengthExercises.slice(0, 10).map((ex, exIdx) => {
    const cleanKey = sanitizeExerciseKey(ex.exerciseKey);
    const workingSets = ex.sets.filter((s) => !s.isWarmup);
    const completedWorking = workingSets.filter((s) => s.completed);
    const setsToCount = completedWorking.length > 0 ? completedWorking : workingSets;
    for (const s of setsToCount) {
      if (s.weightKg > 0 && s.reps > 0) {
        totalVolumeKg += s.weightKg * s.reps;
      }
    }
    return {
      exerciseKey: cleanKey,
      name: ex.name.trim().slice(0, 100) || 'Ejercicio de fuerza',
      muscleGroup: ex.muscleGroup,
      role: (ex.role === 'primary' || ex.role === 'accessory' ? ex.role : exIdx === 0 ? 'primary' : 'accessory') as 'primary' | 'accessory',
      format: (ex.format === 'emom_2min' ? 'emom_2min' : 'classic') as 'classic' | 'emom_2min',
      ...(ex.format === 'emom_2min' ? { intervalSec: Math.min(240, Math.max(60, Math.round(Number(ex.intervalSec) || 120))) } : {}),
      targetSets: Math.min(10, Math.max(1, ex.targetSets)),
      targetReps: String(ex.targetReps).slice(0, 24) || '8-10',
      suggestedWeightKg: Math.min(600, Math.max(0, Number(ex.suggestedWeightKg) || 0)),
      restSec: Math.min(300, Math.max(15, Number(ex.restSec) || 90)),
      cue: (ex.cue || '').slice(0, 200),
      sets: ex.sets.slice(0, 10).map((s, idx) => ({
        setNumber: idx + 1,
        weightKg: Math.min(600, Math.max(0, Number(s.weightKg) || 0)),
        reps: Math.min(200, Math.max(0, Math.round(Number(s.reps) || 0))),
        rpe: Math.min(10, Math.max(1, Number(s.rpe) || 8)),
        completed: Boolean(s.completed),
        isWarmup: Boolean(s.isWarmup),
      })),
    };
  });

  if (cleanedExercises.length === 0) {
    cleanedExercises.push({
      exerciseKey: 'sesion_general',
      name: 'Bloque principal de fuerza',
      muscleGroup: draft.primaryMuscles[0] || 'quads',
      role: 'primary',
      format: 'classic',
      targetSets: 3,
      targetReps: '10',
      suggestedWeightKg: 0,
      restSec: 90,
      cue: '',
      sets: [{ setNumber: 1, weightKg: 0, reps: 10, rpe: 8, completed: true, isWarmup: false }],
    });
  }

  totalVolumeKg = Math.min(500000, Math.round(totalVolumeKg));
  const safePrimaryMuscles =
    draft.primaryMuscles.length > 0 ? draft.primaryMuscles.slice(0, 6) : (['back_lats'] as const);

  const sessionDocPayload = {
    userId: uid,
    dateIso,
    performedAtMs: nowMs,
    dayType: draft.dayType,
    title: draft.title.trim().slice(0, 120) || 'Sesión Híbrida',
    source: draft.source,
    durationMin: elapsedMin,
    rpe: Math.min(10, Math.max(1, Number(draft.rpe) || 8)),
    totalVolumeKg,
    primaryMuscles: [...safePrimaryMuscles],
    secondaryMuscles: draft.secondaryMuscles.slice(0, 6),
    warmupSummary: draft.warmupSummary.trim().slice(0, 400),
    coachRationale: draft.coachRationale.trim().slice(0, 600),
    strengthExercises: cleanedExercises,
    metcon: {
      format: draft.metcon.format,
      title: draft.metcon.title.trim().slice(0, 120) || 'Bloque Funcional',
      durationMin: Math.min(60, Math.max(1, Math.round(Number(draft.metcon.durationMin) || 12))),
      description: draft.metcon.description.trim().slice(0, 500),
      movements: draft.metcon.movements.slice(0, 10).map((m) => m.trim().slice(0, 160)),
      resultScore: draft.metcon.resultScore.trim().slice(0, 120),
      completed: Boolean(draft.metcon.completed),
    },
    coreFinisher: draft.coreFinisher.trim().slice(0, 400),
    notes: draft.notes.trim().slice(0, 600),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  const sessionRef = doc(db, 'users', uid, 'sessions', sessionId);
  batch.set(sessionRef, sessionDocPayload);
  batch.set(
    doc(db, 'users', uid),
    {
      activeDraft: null,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const updatedRecords: ExerciseRecord[] = [];
  const seenKeys = new Set<string>();

  for (const ex of cleanedExercises) {
    if (seenKeys.has(ex.exerciseKey)) continue;
    seenKeys.add(ex.exerciseKey);

    const validSets = ex.sets.filter(
      (s) => !s.isWarmup && s.reps > 0 && (s.completed || s.weightKg > 0),
    );
    if (validSets.length === 0) continue;

    // Pick top working set (highest estimated 1RM, or highest reps if bodyweight)
    let topSet = validSets[0];
    let top1RM = Math.min(800, estimate1RM(topSet.weightKg, topSet.reps));
    for (const s of validSets) {
      const e1rm = Math.min(800, estimate1RM(s.weightKg, s.reps));
      if (e1rm > top1RM || (e1rm === top1RM && s.reps > topSet.reps)) {
        topSet = s;
        top1RM = e1rm;
      }
    }

    const prev = existingRecordsMap.get(ex.exerciseKey);
    const recordRef = doc(db, 'users', uid, 'records', ex.exerciseKey);

    if (prev) {
      const isNewBest =
        top1RM > prev.bestEstimated1RM ||
        (top1RM === 0 && prev.bestEstimated1RM === 0 && topSet.reps > prev.bestReps);

      const bestWeightKg = Math.min(600, Math.max(0, isNewBest ? topSet.weightKg : prev.bestWeightKg));
      const bestReps = Math.min(200, Math.max(1, isNewBest ? topSet.reps : prev.bestReps));
      const bestEstimated1RM = Math.min(
        800,
        Math.max(0, isNewBest ? top1RM : prev.bestEstimated1RM),
      );

      batch.update(recordRef, {
        exerciseName: ex.name,
        muscleGroup: ex.muscleGroup,
        lastWeightKg: topSet.weightKg,
        lastReps: Math.max(1, topSet.reps),
        lastDateIso: dateIso,
        bestWeightKg,
        bestReps: Math.max(1, bestReps),
        bestEstimated1RM,
        updatedAt: serverTimestamp(),
      });

      updatedRecords.push({
        id: ex.exerciseKey,
        userId: uid,
        exerciseKey: ex.exerciseKey,
        exerciseName: ex.name,
        muscleGroup: ex.muscleGroup,
        lastWeightKg: topSet.weightKg,
        lastReps: Math.max(1, topSet.reps),
        lastDateIso: dateIso,
        bestWeightKg,
        bestReps: Math.max(1, bestReps),
        bestEstimated1RM,
      });
    } else {
      batch.set(recordRef, {
        userId: uid,
        exerciseKey: ex.exerciseKey,
        exerciseName: ex.name,
        muscleGroup: ex.muscleGroup,
        lastWeightKg: topSet.weightKg,
        lastReps: Math.max(1, topSet.reps),
        lastDateIso: dateIso,
        bestWeightKg: topSet.weightKg,
        bestReps: Math.max(1, topSet.reps),
        bestEstimated1RM: top1RM,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      updatedRecords.push({
        id: ex.exerciseKey,
        userId: uid,
        exerciseKey: ex.exerciseKey,
        exerciseName: ex.name,
        muscleGroup: ex.muscleGroup,
        lastWeightKg: topSet.weightKg,
        lastReps: Math.max(1, topSet.reps),
        lastDateIso: dateIso,
        bestWeightKg: topSet.weightKg,
        bestReps: Math.max(1, topSet.reps),
        bestEstimated1RM: top1RM,
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}/sessions/${sessionId}`);
  }

  return {
    session: {
      id: sessionId,
      userId: uid,
      dateIso,
      performedAtMs: nowMs,
      dayType: sessionDocPayload.dayType,
      title: sessionDocPayload.title,
      source: sessionDocPayload.source,
      durationMin: sessionDocPayload.durationMin,
      rpe: sessionDocPayload.rpe,
      totalVolumeKg: sessionDocPayload.totalVolumeKg,
      primaryMuscles: sessionDocPayload.primaryMuscles,
      secondaryMuscles: sessionDocPayload.secondaryMuscles,
      warmupSummary: sessionDocPayload.warmupSummary,
      coachRationale: sessionDocPayload.coachRationale,
      strengthExercises: sessionDocPayload.strengthExercises,
      metcon: sessionDocPayload.metcon,
      coreFinisher: sessionDocPayload.coreFinisher,
      notes: sessionDocPayload.notes,
    },
    updatedRecords,
  };
}

export async function deleteWorkoutSession(uid: string, sessionId: string): Promise<void> {
  const path = `users/${uid}/sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface NewBodyMetricInput {
  dateIso: string;
  weightKg: number;
  waistCm?: number;
  chestCm?: number;
  shouldersCm?: number;
  neckCm?: number;
  armCm?: number;
  thighCm?: number;
  notes?: string;
}

export async function addBodyMetric(
  uid: string,
  profile: UserProfile,
  input: NewBodyMetricInput,
): Promise<BodyMetric> {
  const metricId = makeSafeId('met');
  const safeDateIso = /^\d{4}-\d{2}-\d{2}$/.test(input.dateIso) ? input.dateIso : getTodayIso();
  const parsedMs = new Date(`${safeDateIso}T12:00:00`).getTime();
  const recordedAtMs =
    Number.isFinite(parsedMs) && parsedMs >= 1577836800000 && parsedMs <= 4102444800000
      ? parsedMs
      : Date.now();
  const vTaperRatio = calculateVTaperRatio(input.shouldersCm, input.waistCm);
  const estimatedBodyFatPct = calculateUsNavyBodyFat(
    profile.sex,
    profile.heightCm,
    input.waistCm,
    input.neckCm,
  );

  const payload: Record<string, unknown> = {
    userId: uid,
    dateIso: safeDateIso,
    recordedAtMs,
    weightKg: Math.min(250, Math.max(30, Math.round(input.weightKg * 10) / 10)),
    notes: (input.notes || '').trim().slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.waistCm && input.waistCm >= 40 && input.waistCm <= 200) {
    payload.waistCm = Math.round(input.waistCm * 10) / 10;
  }
  if (input.chestCm && input.chestCm >= 50 && input.chestCm <= 200) {
    payload.chestCm = Math.round(input.chestCm * 10) / 10;
  }
  if (input.shouldersCm && input.shouldersCm >= 60 && input.shouldersCm <= 220) {
    payload.shouldersCm = Math.round(input.shouldersCm * 10) / 10;
  }
  if (input.neckCm && input.neckCm >= 20 && input.neckCm <= 70) {
    payload.neckCm = Math.round(input.neckCm * 10) / 10;
  }
  if (input.armCm && input.armCm >= 15 && input.armCm <= 75) {
    payload.armCm = Math.round(input.armCm * 10) / 10;
  }
  if (input.thighCm && input.thighCm >= 30 && input.thighCm <= 110) {
    payload.thighCm = Math.round(input.thighCm * 10) / 10;
  }
  if (vTaperRatio !== undefined && vTaperRatio >= 0.5 && vTaperRatio <= 3.0) {
    payload.vTaperRatio = vTaperRatio;
  }
  if (estimatedBodyFatPct !== undefined && estimatedBodyFatPct >= 3 && estimatedBodyFatPct <= 60) {
    payload.estimatedBodyFatPct = estimatedBodyFatPct;
  }

  const path = `users/${uid}/metrics/${metricId}`;
  try {
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: metricId,
    userId: uid,
    dateIso: safeDateIso,
    recordedAtMs,
    weightKg: payload.weightKg as number,
    waistCm: payload.waistCm as number | undefined,
    chestCm: payload.chestCm as number | undefined,
    shouldersCm: payload.shouldersCm as number | undefined,
    neckCm: payload.neckCm as number | undefined,
    armCm: payload.armCm as number | undefined,
    thighCm: payload.thighCm as number | undefined,
    vTaperRatio: payload.vTaperRatio as number | undefined,
    estimatedBodyFatPct: payload.estimatedBodyFatPct as number | undefined,
    notes: payload.notes as string,
  };
}

export async function deleteBodyMetric(uid: string, metricId: string): Promise<void> {
  const path = `users/${uid}/metrics/${metricId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
