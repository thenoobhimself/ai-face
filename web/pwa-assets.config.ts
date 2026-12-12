import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Generates favicon.ico, pwa-64/192/512, maskable-icon-512, apple-touch-icon-180 from logo.svg.
// Run: npm run icons (outputs to public/, commit the result).
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#0b0f14' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#0b0f14' } },
  },
  images: ['public/logo.svg'],
})
