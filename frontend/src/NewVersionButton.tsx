import { RefreshCw } from 'lucide-react'
import { reloadPage, useNewRelease } from './newRelease'
import './new-version.css'

/** Shows in the top bar once a newer release of the site is out; pressing it reloads into that release. */
export function NewVersionButton({ timeLinkParam }: { timeLinkParam: string | null }) {
  const available = useNewRelease()
  // The status stays in the page, so screen readers announce the button when it appears.
  return <div className="new-version" role="status">
    {available && <button type="button" aria-label="New version available, reload" onClick={() => reloadPage(timeLinkParam)}>
      <RefreshCw size={14} aria-hidden="true"/>New version
    </button>}
  </div>
}
