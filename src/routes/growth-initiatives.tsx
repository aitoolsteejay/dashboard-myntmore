import { createFileRoute } from '@tanstack/react-router'
import { GrowthInitiativesPage } from '../components/growth/GrowthInitiativesPage'
import { requireInternalUser } from '@/utils/routeGuards'

export const Route = createFileRoute('/growth-initiatives')({
  beforeLoad: requireInternalUser,
  component: GrowthInitiativesPage,
})
