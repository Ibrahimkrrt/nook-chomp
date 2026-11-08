import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@nook/kit/styles.css';
import './chomp.css';
import { NookProvider } from '@nook/kit';
import persona from './persona.json';
import Chomp from './Chomp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <NookProvider persona={persona}>
      <Chomp />
    </NookProvider>
  </StrictMode>,
);
