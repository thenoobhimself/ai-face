import { cn } from '@/shared/lib/cn'

interface AmbientBackgroundProps {
  /**
   * calm (default, every screen): solid warm cream with a very subtle static warm tint at
   * the top. pastel: soft static blobs, only behind the /camera waiting state.
   */
  variant?: 'calm' | 'pastel'
}

/** Fixed, purely decorative background. No animation, no blur filter. */
export function AmbientBackground({ variant = 'calm' }: AmbientBackgroundProps) {
  return (
    <div
      aria-hidden
      className={cn('pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-bg')}
    >
      {variant === 'calm' ? (
        <div className="absolute inset-x-0 top-0 h-80 bg-linear-to-b from-bg-warm to-bg" />
      ) : (
        <>
          <div className="absolute -top-32 -left-24 size-[28rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-peach),transparent)] opacity-35" />
          <div className="absolute top-[18%] -right-32 size-[26rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-lilac),transparent)] opacity-35" />
          <div className="absolute bottom-[8%] -left-28 size-[24rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-mint),transparent)] opacity-30" />
          <div className="absolute -right-20 -bottom-28 size-[26rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-amber),transparent)] opacity-30" />
        </>
      )}
    </div>
  )
}
