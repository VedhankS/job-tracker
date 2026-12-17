import { useAuth } from '../AuthContext';

const SERVICE_LABELS = [
  { key: 'auth', label: 'Auth Service' },
  { key: 'api', label: 'Jobs API' },
  { key: 'ai', label: 'AI Copilot' },
];

const STATUS_STYLES = {
  waking: 'bg-amber-100 text-amber-800 border-amber-300',
  ready: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  error: 'bg-rose-100 text-rose-800 border-rose-300',
};

const STATUS_TEXT = {
  waking: 'Waking...',
  ready: 'Ready',
  error: 'Timed out',
};

export default function WakeUpScreen() {
  const { wakeState, wakeServices, dismissWakeScreen } = useAuth();
  const isError = wakeState.status === 'error';

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf7f2] p-4 text-stone-800">
      <div className="max-w-md w-full p-8 bg-white rounded-xl shadow-sm border border-[#e2d8c8] text-center space-y-5">
        <div className="flex justify-center">
          {!isError ? (
            <svg className="animate-spin h-8 w-8 text-orange-600" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
          ) : (
            <div className="h-8 w-8 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center font-bold">
              !
            </div>
          )}
        </div>

        <div>
          <h1 className="text-xl font-bold text-stone-900">
            Waking up servers, this takes ~30s
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            {isError
              ? wakeState.error
              : 'Starting Render instances in parallel so your first request succeeds.'}
          </p>
        </div>

        <div className="space-y-2 text-left">
          {SERVICE_LABELS.map(({ key, label }) => {
            const status = wakeState.services[key] || 'waking';
            return (
              <div
                key={key}
                className="flex items-center justify-between px-3 py-2 rounded border border-[#eee7dc] bg-[#faf7f2]"
              >
                <span className="text-sm font-medium text-stone-800">{label}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${STATUS_STYLES[status]}`}>
                  {STATUS_TEXT[status]}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            onClick={wakeServices}
            className="bg-orange-600 hover:bg-orange-500 text-white text-sm font-medium px-4 py-2 rounded transition"
          >
            Retry
          </button>
          {isError && (
            <button
              onClick={dismissWakeScreen}
              className="border border-[#d6cbba] hover:bg-[#f5efe4] text-stone-700 text-sm font-medium px-4 py-2 rounded transition"
            >
              Continue anyway
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
