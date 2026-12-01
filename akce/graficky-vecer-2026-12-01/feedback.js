/* Tlačítko Poslat zpětnou vazbu: adaptér pro feedback-kit z web-kitu (vendor/feedback-kit).
   Hlášení vzniká jako předvyplněný issue v repu grafit-games-web, štítek feedback. */
import { createFeedback } from './vendor/feedback-kit/kit.js';
import { embedFonts } from './vendor/feedback-kit/picture.js';

const fonts = embedFonts({
  stylesheet: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap',
  family: 'Inter'
});

const feedback = createFeedback({
  repo: 'bremondr/grafit-games-web',
  labels: ['feedback'],
  language: 'cs',
  footer: 'Odesláno tlačítkem Poslat zpětnou vazbu na webu Grafický večer šifrovačky.',
  page: { area: 'screen', fonts },
  capture: 'button',
  describe: () => ({
    subtitle: document.title,
    fileName: 'zpetna-vazba-graficky-vecer.png',
    issue: {
      title: 'Zpětná vazba: ' + document.title,
      sections: [{
        heading: 'Znovu otevřít',
        text: '[' + location.href + '](' + location.href + ')',
        fallback: '_Odkaz je příliš dlouhý._'
      }],
      rows: [['Stránka', location.pathname]]
    }
  })
});

document.querySelectorAll('[data-feedback]').forEach(button => button.addEventListener('click', feedback.open));
