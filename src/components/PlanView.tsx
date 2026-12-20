import { Play } from 'lucide-react';
import type { DayType } from '../types';
import { FOUR_DAY_ROUTINE, MUSCLE_META } from '../lib/trainingEngine';

interface PlanViewProps {
  recommendedDay: DayType;
  onStartTemplate: (dayType: DayType) => void;
}

export function PlanView({ recommendedDay, onStartTemplate }: PlanViewProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5 max-w-3xl">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9]">
          Estructura base de 4 días · Recomposición y Espalda en V
        </h2>
        <p className="text-sm text-[#8FA6C4] leading-relaxed">
          Cada sesión combina un bloque de fuerza progresiva (para construir y retener masa magra)
          con un bloque funcional adaptable (metabólico, 4 bloques, kettlebells, cleans o estabilidad)
          y trabajo de abdomen. La IA adapta ejercicios y volumen cada día según tu fatiga real y tus
          peticiones, o puedes iniciar cualquiera de estas 4 plantillas directamente.
        </p>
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
                  Primarios:{' '}
                  <span className="text-[#F1F5F9]">
                    {day.primaryMuscles.map((m) => MUSCLE_META[m].shortLabel).join(' · ')}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#1E2E47] space-y-2">
                  <p className="text-xs font-semibold text-[#8FA6C4]">Bloque de fuerza base</p>
                  <ul className="space-y-1.5 text-sm">
                    {day.strengthExercises.map((ex) => (
                      <li
                        key={ex.exerciseKey}
                        className="flex items-baseline justify-between gap-3 text-[#F1F5F9]"
                      >
                        <span>{ex.name}</span>
                        <span className="font-mono-tabular text-xs text-[#8FA6C4] shrink-0">
                          {ex.targetSets} × {ex.targetReps}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[#1E2E47] space-y-1.5">
                  <p className="text-xs font-semibold text-[#8FA6C4]">
                    Bloque funcional · {day.metcon.title} ({day.metcon.format} {day.metcon.durationMin}m)
                  </p>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    {day.metcon.movements.join(' · ')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartTemplate(day.dayType)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition-colors min-h-[44px] ${
                  isNext
                    ? 'bg-[#38BDF8] text-[#03111F] hover:bg-[#7DD3FC]'
                    : 'bg-[#060A12] border border-[#1E2E47] text-[#F1F5F9] hover:border-[#38BDF8]'
                }`}
              >
                <Play className="w-4 h-4" />
                Iniciar {day.dayCode}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
