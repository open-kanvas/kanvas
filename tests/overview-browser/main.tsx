import React from 'react';
import {createRoot} from 'react-dom/client';
import {Overview} from '../../src/client/Overview';
import '../../src/client/styles.css';
createRoot(document.getElementById('root')!).render(<Overview/>);
