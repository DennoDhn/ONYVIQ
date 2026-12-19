import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import '@fontsource/instrument-serif/400.css';
import './design/tokens.css';
import './design/base.css';
import './design/components.css';
import './design/layout.css';
import './design/chat.css';
import './design/screens.css';
import './design/eclipse.css';
import './design/eclipse/fx.css';
import './design/eclipse/onyviq/onyviq.css';
import './design/eclipse/surfaces.css';
import { App } from './app/App';
import { engine } from './adapters/demo/engine';
import { initPwa } from './app/pwa';
import { initFeedback } from './app/feedback';

engine.init();
initPwa();
initFeedback();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
