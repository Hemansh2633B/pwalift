import { Compass } from 'lucide-react'
import { ButtonLink } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/primitives'
import { ROUTES } from '@/config/appConfig'
import { DocumentTitle } from '@/components/layout/DocumentTitle'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-shell px-4 py-16 sm:px-6 lg:px-8">
      <DocumentTitle title="Page not found" />
      <EmptyState
        icon={<Compass className="h-5 w-5" aria-hidden />}
        title="This page does not exist"
        body="The address may be mistyped, or it belonged to a demonstration card that has since been reset. Everything reachable starts from the home page."
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <ButtonLink to={ROUTES.home}>Back to home</ButtonLink>
            <ButtonLink to={ROUTES.score} variant="secondary">
              Score a photo
            </ButtonLink>
          </div>
        }
      />
    </div>
  )
}
