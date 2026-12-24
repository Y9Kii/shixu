import React from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/geist';
import '../../../src/styles/tokens.css';
import '../../../src/styles/app.css';
import {PhoneApp} from './main.jsx';
import {scan, preview} from './photo.mjs';

createRoot(document.getElementById('root')).render(<PhoneApp scan={scan} preview={preview}/>);
