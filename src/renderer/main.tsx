import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { setBrowserGatewayTransportMode } from './api/gatewayErrors';
import './i18n';
import './config/uiFontScale';
import 'katex/dist/katex.min.css';
import './styles/codex.css';

setBrowserGatewayTransportMode(import.meta.env.DEV ? 'vite-proxy' : 'direct');

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Missing #root element in src/renderer/index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
