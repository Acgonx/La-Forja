import { useState } from 'react';
import { Play } from 'lucide-react';
import type { DayType, StrengthFormat } from '../types';
import { FOUR_DAY_ROUTINE, MUSCLE_META } from '../lib/trainingEngine';

interface PlanViewProps {
  recommendedDay: DayType;
  onStartTemplate: (dayType: DayType, strengthFormat: StrengthFormat) => void;
}

export function PlanView({ recommendedDay, onStartTemplate }: PlanViewProps) {
  const [templateFormat, setTemplateFormat] = useState<'classic' | 'emom_2min'>('classic');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9]">
            Ciclo equilibrado de 4 días · Recomposición Full-Body
          </h2>
          <p className="text-sm text-[#8FA6C4] leading-relaxed">
            Formato real de clase CrossFit: 1 básico principal + 2 accesorios equilibrados
            (Sentadilla, Empuje, Bisagra, Tirón), seguidos de tu bloque funcional y finisher de
            core. Elige si lanzar la plantilla en series clásicas o con el básico en EMOM cada 2
            min.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0C1320] border border-[#1E2E47] rounded-lg shrink-0 self-start sm:self-end">
          <button
            type="button"
            onClick={() => setTemplateFormat('classic')}
            className={`px-3 py-2 rounded-md text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap ${
              templateFormat === 'classic'
                ? 'bg-[#38BDF8] text-[#03111F]'
                : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
            }`}
          >
            Series clásicas
          </button>
          <button
            type="button"
            onClick={() => setTemplateFormat('emom_2min')}
            className={`px-3 py-2 rounded-md text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap ${
              templateFormat === 'emom_2min'
                ? 'bg-[#38BDF8] text-[#03111F]'
                : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
            }`}
          >
            EMOM cada 2 min
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {FOUR_DAY_ROUTINE.map((day) => {
          const isNext = day.dayType === recommendedDay;
          return (
            <div
              key={day.dayType}
              className={`bg-[#0C1320] border rounded-xl p-6 flex flex-col justify-between space-y-5 ${
                isNext ? 'border-[#38BDF8]/70' : 'border-[#1E2E47]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-mono-tabular text-[#8FA6C4]">
                      {day.dayCode} · {day.estimatedDurationMin} min
                      {isNext ? ' · Sugerido hoy' : ''}
                    </p>
                    <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
                      {day.shortTitle}
                    </h3>
                    <p className="text-xs text-[#38BDF8]">{day.focusTag}</p>
                  </div>
                </div>

                <p className="text-sm text-[#CBD5E1] leading-relaxed">{day.description}</p>

                <div className="text-xs text-[#8FA6C4]">
                  Zonas principales:{' '}
                  <span className="text-[#F1F5F9]">
                    {day.primaryMuscles.map((m) => MUSCLE_META[m].shortLabel).join(' · ')}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#1E2E47] space-y-2">
                  <p className="text-xs font-semibold text-[#8FA6C4]">
                    Bloque de fuerza (1 básico + 2 accesorios)
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    {day.strengthExercises.map((ex, idx) => {
                      const isPrimary = ex.role === 'primary' || idx === 0;
                      const isEmom = isPrimary && templateFormat === 'emom_2min';
                      return (
                        <li
                          key={ex.exerciseKey}
                          className="flex items-baseline justify-between gap-3 text-[#F1F5F9]"
                        >
                          <span className="min-w-0">
                            <span
                              className={`text-[11px] font-semibold mr-2 ${
                                isPrimary ? 'text-[#38BDF8]' : 'text-[#8FA6C4]'
                              }`}
                            >
                              {isPrimary ? 'Principal' : 'Accesorio'}
                            </span>
                            {ex.name}
                          </span>
                          <span className="font-mono-tabular text-xs text-[#8FA6C4] shrink-0">
                            {isEmom ? `E2MOM 5×5–6` : `${ex.targetSets} × ${ex.targetReps}`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[#1E2E47] space-y-1.5">
                  <p className="text-xs font-semibold text-[#8FA6C4]">
                    Bloque funcional · {day.metcon.title} ({day.metcon.format}{' '}
                    {day.metcon.durationMin}m)
                  </p>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    {day.metcon.movements.join(' · ')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartTemplate(day.dayType, templateFormat)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition-colors min-h-[44px] ${
                  isNext
                    ? 'bg-[#38BDF8] text-[#03111F] hover:bg-[#7DD3FC]'
                    : 'bg-[#060A12] border border-[#1E2E47] text-[#F1F5F9] hover:border-[#38BDF8]'
                }`}
              >
                <Play className="w-4 h-4" />
                Iniciar {day.dayCode} ({templateFormat === 'emom_2min' ? 'E2MOM 2\'' : 'Series'})
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
