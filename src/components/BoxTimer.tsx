import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { MetconFormat } from '../types';
import {
  playCountdownTick,
  playFinishCue,
  playRoundStartCue,
  unlockAudio,
} from '../lib/soundEffects';

interface BoxTimerProps {
  initialFormat: MetconFormat;
  initialDurationMin: number;
  onCaptureTime?: (formattedTime: string) => void;
}

type TimerPhase = 'idle' | 'prep' | 'running' | 'paused' | 'finished';

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function BoxTimer({ initialFormat, initialDurationMin, onCaptureTime }: BoxTimerProps) {
  const [mode, setMode] = useState<MetconFormat>(initialFormat);
  const [durationMin, setDurationMin] = useState<number>(initialDurationMin);
  const [durationInput, setDurationInput] = useState<string>(String(initialDurationMin));
  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [prepSec, setPrepSec] = useState<number>(10);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [usePrepCountdown, setUsePrepCountdown] = useState<boolean>(true);

  const totalTargetSec = mode === 'Tabata' ? 8 * 30 : Math.max(1, durationMin) * 60;

  // Refs prevent stale closures and keep state updaters pure (no side effects inside setState)
  const phaseRef = useRef<TimerPhase>(phase);
  const prepRef = useRef<number>(prepSec);
  const elapsedRef = useRef<number>(elapsedSec);
  const modeRef = useRef<MetconFormat>(mode);
  const targetRef = useRef<number>(totalTargetSec);
  const soundRef = useRef<boolean>(soundOn);

  phaseRef.current = phase;
  prepRef.current = prepSec;
  elapsedRef.current = elapsedSec;
  modeRef.current = mode;
  targetRef.current = totalTargetSec;
  soundRef.current = soundOn;

  useEffect(() => {
    setMode(initialFormat);
    setDurationMin(initialDurationMin);
    setDurationInput(String(initialDurationMin));
    setPhase('idle');
    setElapsedSec(0);
    setPrepSec(10);
  }, [initialFormat, initialDurationMin]);

  useEffect(() => {
    if (phase !== 'prep' && phase !== 'running') return;

    const id = window.setInterval(() => {
      if (phaseRef.current === 'prep') {
        const next = prepRef.current - 1;
        if (next > 0 && next <= 3 && soundRef.current) {
          playCountdownTick();
        }
        if (next <= 0) {
          prepRef.current = 0;
          phaseRef.current = 'running';
          setPrepSec(0);
          setPhase('running');
          if (soundRef.current) playRoundStartCue();
        } else {
          prepRef.current = next;
          setPrepSec(next);
        }
        return;
      }

      if (phaseRef.current === 'running') {
        const next = elapsedRef.current + 1;
        const target = targetRef.current;

        if (next >= target) {
          elapsedRef.current = target;
          phaseRef.current = 'finished';
          setElapsedSec(target);
          setPhase('finished');
          if (soundRef.current) playFinishCue();
          return;
        }

        elapsedRef.current = next;
        setElapsedSec(next);

        if (soundRef.current) {
          const activeMode = modeRef.current;
          if (activeMode === 'EMOM') {
            const secInMin = next % 60;
            if (secInMin === 0) playRoundStartCue();
            else if (secInMin >= 57) playCountdownTick();
          } else if (activeMode === 'Tabata') {
            const secInRound = next % 30;
            if (secInRound === 0 || secInRound === 20) playRoundStartCue();
            else if (
              secInRound === 17 ||
              secInRound === 18 ||
              secInRound === 19 ||
              secInRound >= 27
            ) {
              playCountdownTick();
            }
          } else {
            const remaining = target - next;
            if (remaining <= 3 && remaining > 0) playCountdownTick();
          }
        }
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [phase]);

  const handleStartPause = () => {
    if (soundOn) unlockAudio();
    if (phase === 'idle' || phase === 'finished') {
      setElapsedSec(0);
      elapsedRef.current = 0;
      if (usePrepCountdown) {
        setPrepSec(10);
        prepRef.current = 10;
        setPhase('prep');
      } else {
        if (soundOn) playRoundStartCue();
        setPhase('running');
      }
    } else if (phase === 'running' || phase === 'prep') {
      setPhase('paused');
    } else if (phase === 'paused') {
      setPhase(prepSec > 0 && elapsedSec === 0 && usePrepCountdown ? 'prep' : 'running');
    }
  };

  const handleReset = () => {
    setPhase('idle');
    setElapsedSec(0);
    setPrepSec(10);
    elapsedRef.current = 0;
    prepRef.current = 10;
  };

  const handleFinishNow = () => {
    if (soundOn) playFinishCue();
    setPhase('finished');
    if (onCaptureTime) {
      onCaptureTime(formatClock(elapsedSec));
    }
  };

  const commitDurationInput = (raw: string) => {
    const parsed = Math.round(Number(raw));
    const clamped = Number.isFinite(parsed) ? Math.min(45, Math.max(1, parsed)) : durationMin;
    setDurationMin(clamped);
    setDurationInput(String(clamped));
  };

  // Display value depending on phase and mode
  let mainClock = formatClock(totalTargetSec - elapsedSec);
  let subStatus = `${mode} · ${durationMin} min`;

  if (phase === 'prep') {
    mainClock = `00:${String(prepSec).padStart(2, '0')}`;
    subStatus = 'Preparación · Comienza pronto';
  } else if (phase === 'finished') {
    mainClock = mode === 'For Time' ? formatClock(elapsedSec) : '00:00';
    subStatus =
      mode === 'For Time'
        ? `For Time completado · ${formatClock(elapsedSec)}`
        : `${mode} completado · ${durationMin} min`;
  } else if (mode === 'For Time') {
    mainClock = formatClock(elapsedSec);
    subStatus = `For Time · Time Cap ${durationMin}:00`;
  } else if (mode === 'EMOM') {
    const currentMin = Math.min(durationMin, Math.floor(elapsedSec / 60) + 1);
    const secLeftInMin = 60 - (elapsedSec % 60);
    mainClock = formatClock(elapsedSec === 0 ? 60 : secLeftInMin);
    subStatus = `Minuto ${currentMin} de ${durationMin} · Total ${formatClock(elapsedSec)}`;
  } else if (mode === 'Tabata') {
    const round = Math.min(8, Math.floor(elapsedSec / 30) + 1);
    const secInRound = elapsedSec % 30;
    const isWork = secInRound < 20;
    const secLeft = isWork ? 20 - secInRound : 30 - secInRound;
    mainClock = formatClock(secLeft);
    subStatus = `Ronda ${round}/8 · ${isWork ? 'TRABAJO (20s)' : 'DESCANSO (10s)'}`;
  } else if (mode === 'AMRAP') {
    mainClock = formatClock(totalTargetSec - elapsedSec);
    subStatus = `AMRAP · Restante de ${durationMin}:00`;
  }

  const progressPct = totalTargetSec > 0 ? Math.min(100, (elapsedSec / totalTargetSec) * 100) : 0;

  return (
    <div className="bg-[#060A12] border border-[#1E2E47] rounded-xl p-4 sm:p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-4 sm:flex items-center gap-1 p-1 bg-[#0C1320] border border-[#1E2E47] rounded-lg w-full sm:w-auto">
          {(['AMRAP', 'EMOM', 'For Time', 'Tabata'] as MetconFormat[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setPhase('idle');
                setElapsedSec(0);
                elapsedRef.current = 0;
              }}
              className={`px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[38px] text-center ${
                mode === m
                  ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                  : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          {mode !== 'Tabata' && (
            <label className="flex items-center gap-2 text-xs text-[#8FA6C4]">
              <span>Minutos</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={45}
                value={durationInput}
                disabled={phase === 'running' || phase === 'prep'}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const val = e.target.value;
                  setDurationInput(val);
                  const parsed = Math.round(Number(val));
                  if (val.trim() !== '' && Number.isFinite(parsed) && parsed >= 1 && parsed <= 45) {
                    setDurationMin(parsed);
                  }
                }}
                onBlur={(e) => commitDurationInput(e.target.value)}
                className="w-16 min-h-[40px] bg-[#0C1320] border border-[#1E2E47] rounded-md px-2 py-1.5 text-center font-mono-tabular text-sm text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8]"
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            aria-label={soundOn ? 'Silenciar cronómetro' : 'Activar sonido del cronómetro'}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-[#1E2E47] bg-[#0C1320] text-[#8FA6C4] hover:text-[#F1F5F9] transition-colors"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="py-3 sm:py-4 text-center space-y-2">
        <p className="text-xs font-medium text-[#8FA6C4]">{subStatus}</p>
        <div
          className={`font-display font-mono-tabular text-5xl sm:text-7xl font-bold tracking-tight leading-none ${
            phase === 'prep'
              ? 'text-[#7DD3FC]'
              : phase === 'finished'
              ? 'text-[#38BDF8]'
              : 'text-[#F1F5F9]'
          }`}
        >
          {mainClock}
        </div>
        <div className="w-full max-w-md mx-auto h-1.5 bg-[#131E31] rounded-full overflow-hidden mt-3">
          <div
            className="h-full bg-[#38BDF8] transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={handleStartPause}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-semibold hover:bg-[#7DD3FC] transition-colors min-h-[46px] sm:min-w-[148px] whitespace-nowrap"
        >
          {phase === 'running' || phase === 'prep' ? (
            <>
              <Pause className="w-4 h-4" />
              Pausar
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              {phase === 'paused' ? 'Reanudar' : 'Iniciar reloj'}
            </>
          )}
        </button>

        {mode === 'For Time' && (phase === 'running' || phase === 'paused') && (
          <button
            type="button"
            onClick={handleFinishNow}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#38BDF8] text-sm font-semibold hover:bg-[#38BDF8]/25 transition-colors min-h-[44px] whitespace-nowrap"
          >
            Marcar tiempo final
          </button>
        )}

        <button
          type="button"
          onClick={handleReset}
          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-[#1E2E47] bg-[#0C1320] text-[#8FA6C4] hover:text-[#F1F5F9] text-sm font-medium transition-colors min-h-[44px] whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4" />
          Reiniciar
        </button>

        <label className="inline-flex items-center gap-2 text-xs text-[#8FA6C4] ml-1 cursor-pointer select-none min-h-[44px]">
          <input
            type="checkbox"
            checked={usePrepCountdown}
            onChange={(e) => setUsePrepCountdown(e.target.checked)}
            className="accent-[#38BDF8] w-4 h-4"
          />
          Cuenta atrás 10s
        </label>
      </div>
    </div>
  );
}
