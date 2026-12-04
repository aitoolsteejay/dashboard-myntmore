import { getClientType } from './clientType'

/**
 * Fallback starting LinkedIn follower counts for external clients whose
 * `starting_linkedin_followers` column hasn't been backfilled in the DB yet.
 * Any positive value stored in `clients.starting_linkedin_followers` always
 * takes precedence.
 */
const EXTERNAL_CLIENT_STARTING_FOLLOWERS: Array<{
  match: (lowerName: string) => boolean
  followers: number
}> = [
  { match: n => n.startsWith('aditya'), followers: 4880 },
  { match: n => n.startsWith('amey'), followers: 5095 },
  { match: n => n.startsWith('chaitu'), followers: 1963 },
  { match: n => n === 'dev' || n.startsWith('dev '), followers: 2092 },
  { match: n => n.startsWith('divya'), followers: 5702 },
  { match: n => n.includes('ganesan'), followers: 19656 },
  { match: n => n.startsWith('neil'), followers: 7483 },
  { match: n => n.startsWith('ramesh'), followers: 2870 },
  { match: n => n.startsWith('vinu'), followers: 12301 },
]

export function getStartingFollowers(client: {
  name?: string | null
  client_type?: string | null
  starting_linkedin_followers?: number | null
} | null | undefined): number | null {
  if (!client) return null
  if (client.starting_linkedin_followers != null && client.starting_linkedin_followers > 0) {
    return client.starting_linkedin_followers
  }
  if (getClientType(client) !== 'external') return null
  const lower = (client.name || '').trim().toLowerCase()
  const found = EXTERNAL_CLIENT_STARTING_FOLLOWERS.find(entry => entry.match(lower))
  return found ? found.followers : null
}
