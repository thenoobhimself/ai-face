import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Spinner } from '@/shared/ui'

/** QR code rendered as an SVG image (no innerHTML). Black on white for any scanner. */
export function QrCode({ value, alt }: { value: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void QRCode.toString(value, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
    }).then((svg) => {
      if (!cancelled) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
    })
    return () => {
      cancelled = true
    }
  }, [value])

  return (
    <div className="mx-auto grid aspect-square w-full max-w-72 place-items-center rounded-3xl bg-white p-3">
      {src ? <img src={src} alt={alt} className="size-full" /> : <Spinner />}
    </div>
  )
}
