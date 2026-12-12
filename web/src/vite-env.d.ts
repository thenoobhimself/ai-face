/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_ADAPTER?: string
  readonly VITE_WHEP_URL?: string
  readonly VITE_AI_WS_URL?: string
  readonly VITE_AI_ENROLL_URL?: string
  readonly VITE_MOCK_AI_EVENTS?: string
  readonly VITE_DEV_PREVIEW?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
