import { useServices } from '@/services'
import { VoiceEnrollment } from '@/shared/enroll/VoiceEnrollment'
import { useT } from '@/shared/i18n'
import { Dialog } from '@/shared/ui'

/**
 * "Enregistrer ma voix": the wearer's own voice, so the AI never announces them.
 * A fresh wearer ticket (create_wearer_ticket) is requested at each upload attempt.
 * Mount only while open: the recording is dropped when the dialog closes.
 */
export function WearerVoiceDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const services = useServices()
  return (
    <Dialog open onClose={onClose} title={t.settings.wearerVoiceTitle}>
      <VoiceEnrollment
        getTicket={() => services.account.createWearerTicket()}
        onDone={onClose}
        onSkip={onClose}
        skipLabel={t.settings.wearerVoiceClose}
      />
    </Dialog>
  )
}
