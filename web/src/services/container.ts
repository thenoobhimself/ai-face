/**
 * Composition root: the ONLY place that knows which adapter is used.
 * To add Supabase: implement `Services` in src/services/supabase/ and add the case.
 */
import { env, type DataAdapter } from '@/shared/config/env'
import type { Services } from './interfaces'
import { createMockServices } from './mock'

export function createServices(adapter: DataAdapter = env.dataAdapter): Services {
  switch (adapter) {
    case 'mock':
      return createMockServices()
    case 'supabase':
      throw new Error('Adapter Supabase pas encore implémenté (VITE_DATA_ADAPTER=mock).')
  }
}
