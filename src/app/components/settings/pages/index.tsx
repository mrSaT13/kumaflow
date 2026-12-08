import { SettingsOptions } from '@/app/components/settings/options'
import { useAppSettings } from '@/store/app.store'
import { Accounts } from './accounts'
import { Account } from './account'
import { Appearance } from './appearance'
import { Audio } from './audio'
import { CacheSettings } from './content/cache'
import { Content } from './content'
import { Desktop } from './desktop'
import { Language } from './language'
import { LocalMusicSettings } from './content/local-music'
import { Privacy } from './privacy'
import { AboutSettings } from './about'
import { BrainSettings } from './external/brain'

const pages: Record<SettingsOptions, JSX.Element> = {
  appearance: <Appearance />,
  audio: <Audio />,
  language: <Language />,
  content: <Content />,
  'local-music': <LocalMusicSettings />,
  cache: <CacheSettings />,
  accounts: <Accounts />,
  account: <Account />,
  brain: <BrainSettings />,
  desktop: <Desktop />,
  privacy: <Privacy />,
  about: <AboutSettings />,
}

export function Pages() {
  const { currentPage } = useAppSettings()

  // Ограничиваем ширину только для вкладки "Учётки"
  if (currentPage === 'accounts') {
    return (
      <div className="max-w-2xl mx-auto">
        {pages[currentPage]}
      </div>
    )
  }

  return pages[currentPage]
}
