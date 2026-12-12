import { createContext } from 'react'
import type { Services } from './interfaces'

export const ServicesContext = createContext<Services | null>(null)
