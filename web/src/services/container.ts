/**
 * Composition root: the ONLY place that knows which adapter is used.
 * mock (default, localStorage) | supabase (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY).
 */
import { env, type DataAdapter } from '@/shared/config/env'
import type { Services } from './interfaces'
import { createMockServices } from './mock'
import { createSupabaseClient, createSupabaseServices } from './supabase'

export function createServices(adapter: DataAdapter = env.dataAdapter): Services {
  switch (adapter) {
    case 'mock':
      return createMockServices()
    case 'supabase':
      return createSupabaseServices(createSupabaseClient(env.supabaseUrl, env.supabaseAnonKey))
  }
}
