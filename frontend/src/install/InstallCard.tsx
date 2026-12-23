import { Smartphone } from 'lucide-react'
import { promptInstall, useInstallWay } from './installApp'

/** A quiet About-tab card for putting the site on the home screen. Hidden inside the installed app and where installing isn't possible. */
export function InstallCard() {
  const way = useInstallWay()
  if (!way) return null
  return <section className="about-card"><h3><Smartphone size={14}/> Install as an app</h3>
    {way === 'installed' ? <p role="status">Installed. Open sat-orbit from its icon.</p> : <>
      <p>Open sat-orbit from its own icon, without the browser’s bars. It still needs an internet connection.</p>
      {way === 'prompt' && <button type="button" className="filter walkthrough-replay" onClick={() => void promptInstall()}>Install sat-orbit</button>}
      {way === 'ios' && <p>Open your browser’s <b>Share</b> menu, choose <b>Add to Home Screen</b>, then tap <b>Add</b>. In Safari, Share may be behind the <b>•••</b> button.</p>}
      {way === 'android' && <p>Open your browser’s menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>}
    </>}
  </section>
}
