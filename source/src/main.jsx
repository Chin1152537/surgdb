import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { handleRedirect, peekIntent, takeIntent } from './lib/gdrive'
const r = handleRedirect() // Google OAuth callback (popup closes itself; redirect stores a short-lived token)
if (peekIntent() === 'silent' || peekIntent() === 'resume') takeIntent()
if (r !== 'popup') ReactDOM.createRoot(document.getElementById('root')).render(<App />)

if ('serviceWorker' in navigator && location.protocol === 'https:') window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
