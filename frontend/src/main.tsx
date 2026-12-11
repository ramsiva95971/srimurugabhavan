import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Prevent non-numeric scientific/sign characters (e, E, +, -) in all number/amount inputs
document.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement | null;
  if (
    target instanceof HTMLInputElement &&
    target.type === 'number' &&
    ['e', 'E', '+', '-'].includes(e.key)
  ) {
    e.preventDefault();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
