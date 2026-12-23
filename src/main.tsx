import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/kanit/300.css';
import '@fontsource/kanit/400.css';
import '@fontsource/kanit/500.css';
import '@fontsource/kanit/600.css';
import '@fontsource/kanit/700.css';
import '@fontsource/kanit/800.css';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/share-tech-mono/400.css';
import './styles/tokens.css';
import './styles/global.css';
import './styles/print.css';
import { App } from './App';
import { installSimulatedHz } from './debug/simulateHz';

installSimulatedHz(); // ?simulateHz=144 only; must run before anything asks for a frame

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
