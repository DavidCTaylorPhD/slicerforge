import React from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import App from './App';
import './src/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const shouldEnableVercelAnalytics =
  typeof window !== 'undefined' &&
  !window.location.hostname.endsWith('.run.app') &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
    {shouldEnableVercelAnalytics && <Analytics />}
  </React.StrictMode>
);