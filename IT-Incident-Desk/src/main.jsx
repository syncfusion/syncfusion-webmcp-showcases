import { createRoot } from 'react-dom/client';
import { registerLicense } from '@syncfusion/ej2-base';
import '@syncfusion/ej2-fluent2-theme/styles/fluent2.css';
import './styles/app.css';
import { App } from './App.jsx';

// The Syncfusion license key comes from the server's .env (SYNCFUSION_LICENSE_KEY), never from the source.
// Without one the controls work as usual and show the trial notice.
fetch('/api/config').then((r) => r.json()).catch(() => ({})).then((config) => {
  if (config.license) registerLicense(config.license);
  // No StrictMode: each control registers with WebMCP once, on mount.
  createRoot(document.getElementById('root')).render(<App />);
});
