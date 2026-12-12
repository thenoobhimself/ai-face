import { use } from 'react'
import { ServicesContext } from './context'
import type { Services } from './interfaces'

/** The one entry point from UI code to data. */
export function useServices(): Services {
  const services = use(ServicesContext)
  if (!services) throw new Error('useServices() doit être utilisé dans <ServicesProvider>.')
  return services
}
