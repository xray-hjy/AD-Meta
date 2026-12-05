import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './app/App';
import StartupBoundary, { StartupReady } from './app/StartupBoundary';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <StartupBoundary>
      <StartupReady />
      <App />
    </StartupBoundary>
  </React.StrictMode>
);
