import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { isWebApp } from './app/platform.js'
import { setupChatFont } from './app/fontSettings.js'
import { setupPersistentStorage } from './app/persistentStorage.js'
import { setupExternalLinks } from './app/systemBars.js'
import { setupTheme } from './app/theme.js'
import { ensureKatex } from './services/markdown/katex.js'
import { parseSnapshotLink } from './services/chat/share/url.js'
import { SharedChatPage } from './components/session/SharedChatPage.js'
import './app/theme.css'
import './app/global.css'

ensureKatex()
setupTheme()
setupChatFont()
setupExternalLinks()
setupPersistentStorage()

const share = isWebApp() ? parseSnapshotLink(window.location.href) : null
createRoot(document.getElementById('root') as HTMLElement).render(
  share ? <SharedChatPage origin={share.origin} code={share.code} /> : <App />
)
