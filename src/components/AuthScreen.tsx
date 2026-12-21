import { useState } from 'react';
import { Dumbbell, ExternalLink, Flame, ShieldCheck, TrendingUp } from 'lucide-react';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
  isStandaloneIos?: boolean;
}

const HERO_IMG_URL = '/src/assets/images/box_training_hero_1797749417449.jpg';

export function AuthScreen({ onSignIn, loading, error, isStandaloneIos }: AuthScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-[100dvh] bg-[#060A12] text-[#F1F5F9] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4 sm:gap-8 border-b border-[#1E2E47]/80">
        <span className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0">
          V-<span className="text-[#38BDF8]">FORGE</span>
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-[#8FA6C4]">
          <span className="whitespace-nowrap shrink-0">Ciclo 4 Días</span>
          <span className="whitespace-nowrap shrink-0">Fuerza + Funcional</span>
          <span className="whitespace-nowrap shrink-0">Control de Fatiga</span>
          <span className="whitespace-nowrap shrink-0">Recomposición</span>
        </nav>
        <button
          type="button"
          onClick={onSignIn}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-semibold hover:bg-[#7DD3FC] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
        >
          {loading ? 'Conectando...' : 'Entrar con Google'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-8 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-7 sm:space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-medium text-[#38BDF8]">
              Formato clase CrossFit · Fuerza + Funcional · 50–60 min
            </p>
            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.04] text-[#F1F5F9]">
              Fuerza progresiva y entrenamiento funcional para definir sin sobrecargar
            </h1>
            <p className="text-base text-[#8FA6C4] leading-relaxed max-w-xl">
              Diseñado para recomposición corporal Full-Body en 4 sesiones semanales: combina un
              bloque de fuerza compacto (series o E2MOM) con tu bloque funcional, guardando marcas,
              masa magra y recuperación muscular en la nube.
            </p>
          </div>

          <div className="space-y-4">
            <button
              type="button"
              onClick={onSignIn}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-[#38BDF8] text-[#03111F] text-sm font-semibold hover:bg-[#7DD3FC] disabled:opacity-60 transition-colors min-h-[48px] whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.47-1.69 4.31-5.27 4.31-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.15 14.68 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.15-1.27z"
                />
              </svg>
              {loading ? 'Iniciando sesión...' : 'Continuar con Google'}
            </button>

            {isStandaloneIos && (
              <div className="p-4 rounded-xl bg-[#0C1320] border border-[#38BDF8]/50 space-y-2.5">
                <p className="text-xs font-semibold text-[#38BDF8]">
                  Acceso directo antiguo en iPhone detectado
                </p>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Apple bloquea el inicio de sesión de Google dentro de los accesos directos en modo
                  aislado y provoca un bucle de login. Borra este icono de tu pantalla de inicio,
                  abre la web en Safari y vuelve a pulsar{' '}
                  <strong className="text-[#F1F5F9]">Compartir → Añadir a pantalla de inicio</strong>{' '}
                  para quedar conectado sin repetir el login.
                </p>
                <a
                  href={typeof window !== 'undefined' ? window.location.origin : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir en Safari ahora
                </a>
              </div>
            )}

            {error && (
              <p className="text-sm text-[#BAE6FD] bg-[#131E31] border border-[#38BDF8]/50 rounded-lg px-4 py-3">
                {error}
              </p>
            )}
            <p className="text-xs text-[#8FA6C4]">
              Sincronización segura con tu cuenta en Firebase (plan gratuito). Tus sesiones y medidas
              son estrictamente privadas.
            </p>
          </div>

          <div className="pt-4 border-t border-[#1E2E47] grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[#F1F5F9] text-sm font-semibold">
                <ShieldCheck className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span>Memoria de fatiga</span>
              </div>
              <p className="text-xs text-[#8FA6C4] leading-relaxed">
                Calcula horas de recuperación por grupo muscular antes de proponer cada sesión.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[#F1F5F9] text-sm font-semibold">
                <Flame className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span>Cronómetro de Box</span>
              </div>
              <p className="text-xs text-[#8FA6C4] leading-relaxed">
                EMOM, AMRAP, For Time y Tabata integrados con avisos sonoros en vivo.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[#F1F5F9] text-sm font-semibold">
                <TrendingUp className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span>Masa Magra y Grasa</span>
              </div>
              <p className="text-xs text-[#8FA6C4] leading-relaxed">
                Evolución real de peso, cintura, masa magra estimada y sobrecarga progresiva
                Full-Body.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-[#1E2E47] bg-[#0C1320] min-h-[320px] lg:h-full">
          {!imgFailed ? (
            <img
              src={HERO_IMG_URL}
              alt="Interior oscuro de un box de entrenamiento funcional con barra olímpica, anillas y kettlebells"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0C1320] via-[#060A12] to-[#131E31] p-8 text-center gap-3">
              <Dumbbell className="w-10 h-10 text-[#38BDF8]" />
              <span className="font-display text-2xl font-bold">V-FORGE BOX</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#060A12]/90 via-[#060A12]/35 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-[#38BDF8] font-semibold">Ciclo equilibrado 4D</p>
              <p className="font-display text-2xl font-bold text-[#F1F5F9]">
                Sentadilla · Empuje · Bisagra · Tirón + Funcional
              </p>
            </div>
            <div className="font-mono-tabular text-xs text-[#7DD3FC]">
              50–60 min / sesión
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
