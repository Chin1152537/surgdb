import './lib/staging' // must stay first: namespaces browser storage in the test build
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'
import { handleRedirect, peekIntent, takeIntent } from './lib/gdrive'
const r = handleRedirect() // Google OAuth callback (popup closes itself; redirect stores a short-lived token)
if (['silent', 'resume', 'calendar'].includes(peekIntent())) takeIntent()
if (r !== 'popup') { ReactDOM.createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>); window.__surgdbBooted = true }

if ('serviceWorker' in navigator && location.protocol === 'https:') window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
