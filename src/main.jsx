import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FeedbackProvider } from './components/Feedback';
import App from './App';
import './styles/fonts.css';
import './styles/app.css';
import './styles/pages.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <FeedbackProvider>
      <App />
    </FeedbackProvider>
  </StrictMode>
);
