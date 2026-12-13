import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { AppProviders } from '@/app/providers'
import { createQueryClient } from '@/app/queryClient'
import { UpdatePrompt } from '@/app/pwa/UpdatePrompt'
import { createAppRouter } from '@/app/router'
import { createServices } from '@/services/container'
import '@/shared/pwa/installPrompt' // capture the install prompt as early as possible
import { restoreTextSize } from '@/shared/lib/textSize'
import './index.css'

restoreTextSize() // before the first paint: no jump to the saved text size

// Composition root: created once, outside React.
const services = createServices()
const queryClient = createQueryClient()
const router = createAppRouter({ services, queryClient })

const root = document.getElementById('root')
if (!root) throw new Error('#root introuvable')

createRoot(root).render(
  <StrictMode>
    <AppProviders services={services} queryClient={queryClient}>
      <RouterProvider router={router} />
      <UpdatePrompt />
    </AppProviders>
  </StrictMode>,
)
