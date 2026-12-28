import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Today } from './ui/screens/Today';
import './ui/tokens.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Today />
  </StrictMode>,
);
