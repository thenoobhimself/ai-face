/** Centralized app paths: never hardcode a route string elsewhere. */
export const paths = {
  home: '/',
  live: '/camera', // not /live: that prefix belongs to the media server (WHEP)
  circle: '/circle',
  circleMemberPattern: '/circle/:id',
  circleMember: (id: string) => `/circle/${encodeURIComponent(id)}`,
  invite: '/invite',
  settings: '/settings',
  login: '/login',
  register: '/register',
  join: (token: string) => `/join/${encodeURIComponent(token)}`,
  /** The revoke code travels in the #fragment: never sent to any server or log. */
  revoke: (code?: string) => (code ? `/revoke#${encodeURIComponent(code)}` : '/revoke'),
} as const
