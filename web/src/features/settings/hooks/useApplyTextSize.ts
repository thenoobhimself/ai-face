import { useEffect } from 'react'
import { applyTextSize } from '@/shared/lib/textSize'
import { useSettings } from '../api/settings'

/** Keeps <html> font-size in step with the saved text size (once settings are loaded). */
export function useApplyTextSize() {
  const { data } = useSettings()
  const size = data?.textSize
  useEffect(() => {
    if (size) applyTextSize(size)
  }, [size])
}
