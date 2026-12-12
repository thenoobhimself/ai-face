/**
 * Typed, validated access to build-time env vars. Never read import.meta.env elsewhere.
 * Everything here is PUBLIC (bundled): no secrets.
 */
export type DataAdapter = 'mock' | 'supabase'

function parseAdapter(value: string | undefined): DataAdapter {
  if (value === undefined || value === '' || value === 'mock') return 'mock'
  if (value === 'supabase') return 'supabase'
  throw new Error(`VITE_DATA_ADAPTER invalide : "${value}" (attendu : mock | supabase)`)
}

const e = import.meta.env

export const env = {
  isDev: e.DEV,
  dataAdapter: parseAdapter(e.VITE_DATA_ADAPTER),
  whepUrl: e.VITE_WHEP_URL || '/live/osmo/whep',
  aiWsUrl: e.VITE_AI_WS_URL || '/ai/ws',
  /** The mock AI emitter can never run in a production build. */
  mockAiEvents: e.DEV && e.VITE_MOCK_AI_EVENTS === 'true',
  supabaseUrl: e.VITE_SUPABASE_URL ?? '',
  supabaseAnonKey: e.VITE_SUPABASE_ANON_KEY ?? '',
} as const
