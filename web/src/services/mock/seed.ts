import { DEFAULT_SETTINGS } from '../types'
import type { MockDb } from './db'

import { DEMO_CREDENTIALS, DEMO_MEMBER_IDS } from '../demo'

export const DEMO_USER_ID = 'u_demo'
export const DEMO_DISPLAY_NAME = 'Camille'
/** name of the demo account before 2026-12-12, renamed in place by readDb */
export const LEGACY_DEMO_DISPLAY_NAME = 'Utilisateur démo'

export function seedDb(nowIso: string): MockDb {
  return {
    version: 1,
    users: [
      {
        id: DEMO_USER_ID,
        email: DEMO_CREDENTIALS.email,
        password: DEMO_CREDENTIALS.password,
        displayName: DEMO_DISPLAY_NAME,
        createdAt: nowIso,
      },
    ],
    sessionUserId: null,
    members: [
      {
        id: DEMO_MEMBER_IDS[0],
        ownerId: DEMO_USER_ID,
        displayName: 'Sami',
        relationship: 'family',
        enrolledAt: nowIso,
        photoCount: 5,
        color: 'amber',
      },
      {
        id: DEMO_MEMBER_IDS[1],
        ownerId: DEMO_USER_ID,
        displayName: 'Lina',
        relationship: 'friend',
        enrolledAt: nowIso,
        photoCount: 4,
        color: 'purple',
      },
      {
        id: DEMO_MEMBER_IDS[2],
        ownerId: DEMO_USER_ID,
        displayName: 'Karim',
        relationship: 'colleague',
        enrolledAt: nowIso,
        photoCount: 3,
        color: 'teal',
      },
    ],
    invitations: [],
    consents: [],
    settings: { [DEMO_USER_ID]: { ...DEFAULT_SETTINGS } },
  }
}
