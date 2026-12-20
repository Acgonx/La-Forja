import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Search, Trash2 } from 'lucide-react';
import type { DayType, WorkoutSession } from '../types';
import { FOUR_DAY_ROUTINE, MUSCLE_META, exportSessionsToCsv } from '../lib/trainingEngine';

interface HistoryViewProps {
  sessions: WorkoutSession[];
  onDeleteSession: (sessionId: string) => Promise<void>;
}

export function HistoryView({ sessions, onDeleteSession }: HistoryViewProps) {
  const [filterDay, setFilterDay] = useState<'all' | DayType>('all');
  const [queryText, setQueryText] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(sessions[0]?.id ?? null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = sessions.filter((s) => {
    if (filterDay !== 'all' && s.dayType !== filterDay) return false;
    if (queryText.trim()) {
      const q = queryText.toLowerCase();
      const matchTitle = (s.title || '').toLowerCase().includes(q);
      const matchExercise = s.strengthExercises.some((e) =>
        (e.name || '').toLowerCase().includes(q),
      );
      const matchNotes = (s.notes || '').toLowerCase().includes(q);
      return matchTitle || matchExercise || matchNotes;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#0C1320] border border-[#1E2E47] rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setFilterDay('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
              filterDay === 'all'
                ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
            }`}
          >
            Todas ({sessions.length})
          </button>
          {FOUR_DAY_ROUTINE.map((d) => (
            <button
              key={d.dayType}
              type="button"
              onClick={() => setFilterDay(d.dayType)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                filterDay === d.dayType
                  ? 'bg-[#38BDF8] text-[#03111F] font-semibold'
                  : 'text-[#8FA6C4] hover:text-[#F1F5F9]'
              }`}
            >
              {d.dayCode}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-[#8FA6C4] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Buscar ejercicio o nota..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg bg-[#0C1320] border border-[#1E2E47] text-sm text-[#F1F5F9] placeholder:text-[#556B8A] focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => exportSessionsToCsv(sessions)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-[#1E2E47] bg-[#0C1320] text-[#F1F5F9] hover:border-[#38BDF8] text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
              Exportar CSV
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#0C1320] border border-[#1E2E47] rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-[#F1F5F9]">No se encontraron sesiones</p>
          <p className="text-xs text-[#8FA6C4]">
            {sessions.length === 0
              ? 'Completa tu primera sesión desde el panel Hoy para construir tu historial.'
              : 'Prueba cambiando el filtro de día o el término de búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const isOpen = expandedId === s.id;
            return (
              <div
                key={s.id}
                className="bg-[#0C1320] border border-[#1E2E47] rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : s.id)}
                  className="w-full p-5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#131E31]/50 transition-colors"
                >
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-[#F1F5F9]">{s.title}</p>
                    <p className="text-xs font-mono-tabular text-[#8FA6C4]">
                      {s.dateIso} · {s.durationMin} min · RPE {s.rpe}/10 ·{' '}
                      {s.primaryMuscles.map((m) => MUSCLE_META[m]?.shortLabel || m).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right font-mono-tabular">
                      <p className="text-sm font-semibold text-[#F1F5F9]">
                        {s.totalVolumeKg.toLocaleString('es-ES')} kg
                      </p>
                      <p className="text-[11px] text-[#8FA6C4]">
                        {s.metcon.format}
                        {s.metcon.resultScore ? ` · ${s.metcon.resultScore}` : ''}
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#8FA6C4]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#8FA6C4]" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-3 border-t border-[#1E2E47] space-y-4">
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-[#8FA6C4]">Ejercicios de fuerza</h4>
                      <div className="divide-y divide-[#1E2E47]/60">
                        {s.strengthExercises.map((ex, idx) => {
                          const logged = ex.sets.filter((st) => st.reps > 0);
                          return (
                            <div
                              key={`${ex.exerciseKey}_${idx}`}
                              className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                            >
                              <span className="font-medium text-[#F1F5F9]">{ex.name}</span>
                              <span className="font-mono-tabular text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                {logged.length === 0 ? (
                                  <span className="text-[#8FA6C4]">Sin series registradas</span>
                                ) : (
                                  logged.map((st, sIdx) => {
                                    const label =
                                      st.weightKg > 0
                                        ? `${st.weightKg}kg×${st.reps}`
                                        : `BW×${st.reps}`;
                                    return (
                                      <span
                                        key={sIdx}
                                        className={
                                          st.isWarmup ? 'text-[#64748B]' : 'text-[#CBD5E1]'
                                        }
                                      >
                                        {st.isWarmup ? `Cal. ${label}` : label}
                                        {sIdx < logged.length - 1 ? ' ·' : ''}
                                      </span>
                                    );
                                  })
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#1E2E47] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <span className="font-semibold text-[#8FA6C4]">
                          Bloque funcional · {s.metcon.title} ({s.metcon.format} {s.metcon.durationMin}m)
                        </span>
                        <p className="text-[#CBD5E1]">{s.metcon.description}</p>
                        {s.metcon.resultScore && (
                          <p className="font-mono-tabular text-[#38BDF8]">
                            Marca: {s.metcon.resultScore}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <span className="font-semibold text-[#8FA6C4]">Core y notas</span>
                        <p className="text-[#CBD5E1]">{s.coreFinisher}</p>
                        {s.notes && <p className="text-[#8FA6C4] pt-1">Nota: {s.notes}</p>}
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      {confirmDeleteId === s.id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteSession(s.id);
                            }}
                            className="px-3 py-1.5 rounded-md bg-[#38BDF8] text-[#03111F] text-xs font-semibold min-h-[36px]"
                          >
                            Confirmar eliminación
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 text-xs text-[#8FA6C4] hover:text-[#F1F5F9] min-h-[36px]"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          className="inline-flex items-center gap-1.5 text-xs text-[#8FA6C4] hover:text-[#38BDF8] transition-colors min-h-[36px] px-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Eliminar sesión
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
