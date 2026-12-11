import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/300.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import './index.css';
import App from './App.jsx';
import { initNative } from './api/native';

initNative();

createRoot(document.getElementById('root')).render(<App />);
