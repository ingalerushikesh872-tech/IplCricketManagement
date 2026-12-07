import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import { initializeLocalServices } from './services/index.js'
import './index.css'

// Phase 3: initialize LocalStorage foundation safely at startup (idempotent, non-destructive).
try {
  initializeLocalServices()
} catch (err) {
  // Do not crash app startup; local service calls will surface errors if storage is unusable.
  console.error('Local storage initialization failed:', err)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
