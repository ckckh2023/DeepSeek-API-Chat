import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupChatFont } from './app/fontSettings.js'
import { setupAttachmentTempCleanup } from './app/attachmentTempCleanup.js'
import { setupPersistentStorage } from './app/persistentStorage.js'
import { setupExternalLinks } from './app/systemBars.js'
import { setupDesktopContextMenu } from './app/contextMenu.js'
import { setupNativeSelection } from './app/nativeSelection.js'
import { setupTheme } from './app/theme.js'

import { ensureKatex } from './services/markdown/katex.js'
import './app/theme.css'
import './app/global.css'

ensureKatex()
setupTheme()

setupChatFont()
setupExternalLinks()
setupDesktopContextMenu()
setupNativeSelection()
setupPersistentStorage()
setupAttachmentTempCleanup()

createRoot(document.getElementById('root') as HTMLElement).render(<App />)
