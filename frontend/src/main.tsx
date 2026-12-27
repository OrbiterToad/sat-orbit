import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { registerServiceWorker } from './install/installApp'
import './theme/themes.css'
import './style.css'
import './map/map-layout.css'
import './theme/scrollbars.css'
import './mobile/mobile.css'
import './mobile/landscape.css'
import './a11y/a11y.css'

registerServiceWorker()
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
