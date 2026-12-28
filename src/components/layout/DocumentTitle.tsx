import { useEffect } from 'react'
import { APP_NAME } from '@/config/appConfig'

/** Sets the document title per page (accessibility + tabs). */
export function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title.includes(APP_NAME) ? title : `${title} — ${APP_NAME}`
  }, [title])
  return null
}
