/**
 * Soft pastel blobs fixed behind the content. Radial gradients instead of filter: blur()
 * (no GPU blur layer, no repaint on scroll). Purely decorative.
 */
export function AmbientBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-bg">
      <div className="absolute -top-32 -left-24 size-[28rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-peach),transparent)] opacity-70" />
      <div className="absolute top-[18%] -right-32 size-[26rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-lilac),transparent)] opacity-70" />
      <div className="absolute bottom-[8%] -left-28 size-[24rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-mint),transparent)] opacity-60" />
      <div className="absolute -right-20 -bottom-28 size-[26rem] rounded-full bg-[radial-gradient(closest-side,var(--color-blob-amber),transparent)] opacity-60" />
    </div>
  )
}
