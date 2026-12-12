import type { SignatureColor } from '@/services'

/**
 * Tailwind classes per signature colour, written out in full so Tailwind can see them.
 * `ring`/`dot`/`glow` are decorative; `text` is AA on white and on glass.
 */
export const signatureStyles: Record<
  SignatureColor,
  {
    ring: string
    text: string
    dot: string
    border: string
    glow: string
    bar: string
    /** soft outer glow (box-shadow) */
    halo: string
  }
> = {
  amber: {
    ring: 'ring-sig-amber',
    text: 'text-sig-amber-ink',
    dot: 'bg-sig-amber',
    border: 'border-sig-amber',
    glow: 'bg-sig-amber-soft',
    bar: 'bg-sig-amber',
    halo: 'shadow-[0_0_22px_2px_var(--color-sig-amber)]',
  },
  purple: {
    ring: 'ring-sig-purple',
    text: 'text-sig-purple-ink',
    dot: 'bg-sig-purple',
    border: 'border-sig-purple',
    glow: 'bg-sig-purple-soft',
    bar: 'bg-sig-purple',
    halo: 'shadow-[0_0_22px_2px_var(--color-sig-purple)]',
  },
  coral: {
    ring: 'ring-sig-coral',
    text: 'text-sig-coral-ink',
    dot: 'bg-sig-coral',
    border: 'border-sig-coral',
    glow: 'bg-sig-coral-soft',
    bar: 'bg-sig-coral',
    halo: 'shadow-[0_0_22px_2px_var(--color-sig-coral)]',
  },
  teal: {
    ring: 'ring-sig-teal',
    text: 'text-sig-teal-ink',
    dot: 'bg-sig-teal',
    border: 'border-sig-teal',
    glow: 'bg-sig-teal-soft',
    bar: 'bg-sig-teal',
    halo: 'shadow-[0_0_22px_2px_var(--color-sig-teal)]',
  },
  blue: {
    ring: 'ring-sig-blue',
    text: 'text-sig-blue-ink',
    dot: 'bg-sig-blue',
    border: 'border-sig-blue',
    glow: 'bg-sig-blue-soft',
    bar: 'bg-sig-blue',
    halo: 'shadow-[0_0_22px_2px_var(--color-sig-blue)]',
  },
  rose: {
    ring: 'ring-sig-rose',
    text: 'text-sig-rose-ink',
    dot: 'bg-sig-rose',
    border: 'border-sig-rose',
    glow: 'bg-sig-rose-soft',
    bar: 'bg-sig-rose',
    halo: 'shadow-[0_0_22px_2px_var(--color-sig-rose)]',
  },
}

/** "Claire Moreau" -> "CM", "Sami" -> "S". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts.slice(0, 1)
  return letters
    .map((p) => p?.charAt(0) ?? '')
    .join('')
    .toLocaleUpperCase('fr-FR')
}
