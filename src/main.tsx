import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initTextScale } from './hooks/useTextScale.ts';
import { initThemePalette } from './hooks/useThemePalette.ts';
import './index.css';

initTextScale();
initThemePalette();

function renderBootFallback(message: string) {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  rootEl.innerHTML = '';
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;padding:24px;font-family:system-ui,sans-serif;';
  const card = document.createElement('div');
  card.style.cssText =
    'max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;';
  const title = document.createElement('h1');
  title.textContent = 'Caudal — Recuperación de inicio';
  title.style.cssText = 'font-size:18px;font-weight:700;color:#0f172a;margin:0 0 8px 0;';
  const desc = document.createElement('p');
  desc.textContent = message;
  desc.style.cssText = 'font-size:13px;color:#475569;margin:0 0 16px 0;line-height:1.5;';
  const btn = document.createElement('button');
  btn.textContent = 'Recargar aplicación';
  btn.style.cssText =
    'padding:10px 16px;font-size:13px;font-weight:600;color:#fff;background:#0f172a;border:none;border-radius:8px;cursor:pointer;';
  btn.onclick = () => window.location.reload();
  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(btn);
  wrapper.appendChild(card);
  rootEl.appendChild(wrapper);
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    const rootEl = document.getElementById('root');
    if (rootEl && rootEl.childElementCount === 0) {
      renderBootFallback(
        event.message || 'Ocurrió un problema inesperado al cargar la aplicación.'
      );
    }
  });
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('No se encontró el contenedor principal de la aplicación.');
  }
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
} catch (err) {
  const msg =
    err instanceof Error
      ? err.message
      : 'Ocurrió un problema inesperado al iniciar la aplicación.';
  renderBootFallback(msg);
}
