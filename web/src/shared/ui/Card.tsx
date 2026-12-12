import type { ComponentProps } from 'react'
import { GlassCard } from './GlassCard'

/** Legacy name: a section-level glass card. Prefer GlassCard in new code. */
export function Card(props: ComponentProps<'section'>) {
  return <GlassCard {...props} />
}
