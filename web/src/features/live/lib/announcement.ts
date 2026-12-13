import type { AnnounceProfile, CircleMember, Relationship } from '@/services'

/**
 * Spoken text of an announcement for a recognized member, by profile:
 * discreet = first name, normal = + relationship, assisted = + first memo note.
 */
export function announcementText(
  member: Pick<CircleMember, 'displayName' | 'relationship' | 'notes'>,
  profile: AnnounceProfile,
  spokenRelation: (relationship: Relationship) => string,
): string {
  const parts = [member.displayName]
  if (profile !== 'discreet') {
    const relation = spokenRelation(member.relationship)
    if (relation) parts.push(relation)
  }
  if (profile === 'assisted') {
    const note = member.notes?.find((n) => n.trim() !== '')
    if (note) parts.push(note.trim())
  }
  return parts.join(', ')
}
