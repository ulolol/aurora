import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/theme.css';
import { App } from './App';
import { applyDocumentTheme, loadSettings } from './lib/storage';

applyDocumentTheme(loadSettings().defaultReportTheme);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
