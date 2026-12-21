import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import {
  playCountdownTick,
  playFinishCue,
  playRoundStartCue,
  unlockAudio,
} from '../lib/soundEffects';

interface StrengthEmomTimerProps {
  totalRounds: number;
  intervalSec?: number;
}

export function StrengthEmomTimer({ totalRounds, intervalSec = 120 }: StrengthEmomTimerProps) {
  const safeRounds = Math.max(1, Math.min(10, totalRounds));
  const safeInterval = Math.max(60, Math.min(240, intervalSec));
  const totalSec = safeRounds * safeInterval;

  const [elapsedSec, setElapsedSec] = useState(0);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const lastCueSecRef = useRef<number>(-1);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (next >= totalSec) {
          setRunning(false);
          setFinished(true);
          return totalSec;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, totalSec]);

  useEffect(() => {
    if (!running || elapsedSec === lastCueSecRef.current) return;
    lastCueSecRef.current = elapsedSec;

    if (elapsedSec >= totalSec) {
      playFinishCue();
      return;
    }

    const secIntoRound = elapsedSec % safeInterval;
    const secLeftInRound = safeInterval - secIntoRound;

    if (elapsedSec > 0 && secIntoRound === 0) {
      playRoundStartCue();
    } else if (secLeftInRound <= 3 && secLeftInRound >= 1) {
      playCountdownTick();
    }
  }, [elapsedSec, running, safeInterval, totalSec]);

  const currentRound = finished
    ? safeRounds
    : Math.min(safeRounds, Math.floor(elapsedSec / safeInterval) + 1);
  const secLeftInRound = finished ? 0 : safeInterval - (elapsedSec % safeInterval);
  const displayMin = Math.floor(secLeftInRound / 60);
  const displaySec = secLeftInRound % 60;
  const progressPct = Math.min(100, Math.round((elapsedSec / totalSec) * 100));
  const totalMin = Math.round(totalSec / 60);

  const handleToggle = () => {
    unlockAudio();
    if (finished) {
      lastCueSecRef.current = -1;
      setElapsedSec(0);
      setFinished(false);
      playRoundStartCue();
      setRunning(true);
      return;
    }
    if (!running && elapsedSec === 0) {
      playRoundStartCue();
    }
    setRunning((r) => !r);
  };

  const handleReset = () => {
    setRunning(false);
    setFinished(false);
    setElapsedSec(0);
    lastCueSecRef.current = -1;
  };

  return (
    <div className="rounded-lg bg-[#060A12] border border-[#38BDF8]/40 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Timer className="w-4 h-4 text-[#38BDF8] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#38BDF8]">
              Reloj E2MOM · {safeRounds} rondas cada {Math.round(safeInterval / 60)}:00 ({totalMin}{' '}
              min)
            </p>
            <p className="text-[11px] text-[#8FA6C4]">
              {finished
                ? 'Bloque E2MOM completado'
                : `Ronda ${currentRound} de ${safeRounds} · Haz tus reps y descansa el resto`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <span className="font-display font-mono-tabular text-2xl font-bold text-[#F1F5F9] min-w-[68px] text-right">
            {String(displayMin).padStart(2, '0')}:{String(displaySec).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={handleToggle}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#38BDF8] text-[#03111F] text-xs font-bold hover:bg-[#7DD3FC] transition-colors min-h-[44px] whitespace-nowrap"
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {running ? 'Pausar' : finished ? 'Repetir' : elapsedSec > 0 ? 'Seguir' : 'Iniciar'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reiniciar reloj E2MOM"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#1E2E47] bg-[#0C1320] text-[#8FA6C4] hover:text-[#F1F5F9] hover:border-[#38BDF8] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[#0C1320] overflow-hidden">
        <div
          className="h-full bg-[#38BDF8] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
