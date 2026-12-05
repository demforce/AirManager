# Piano per il marchio AirManager sui PDF del Flying Club Sabaudia

1. Usare come riferimento `Icon.logo` in `src/components/ui/icons.tsx`, presente nel login, nella sidebar e nella barra mobile. Verificare dimensioni e proporzioni della classe `.brand-mark` in `src/styles/airops.css`.
2. In `src/server/adapters/pdf/document.test.ts` verificare con Poppler che il marchio occupi il riquadro previsto su ciascuna pagina. Osservare il fallimento prima di cambiare il disegno. Conservare le prove di estrazione, geometria del testo e continuità delle righe.
3. Estrarre in `src/lib/airmanager-mark.ts` i due tracciati esistenti. Renderizzarli dal medesimo modulo con SVG nell’interfaccia e con PDFKit nella testata. Usare il piede comune e mantenere titoli, nome del campo, font locali e colonne del documento.
4. Dai pulsanti dei cinque report scaricare i PDF in italiano e in inglese su dati sintetici. Verificare con Poppler l’aspetto di ogni pagina, numerazione, Unicode e totali. Confrontare il simbolo con quello del login e conservare due campioni privati.
5. Eseguire lint, tipi, test unitari, build e suite browser PDF. Sottoporre il diff rispetto alla base a revisione BMAD indipendente. Per la Preview verificare l’integrità del manifest completo e della protezione già configurata.

## Correzione delle intestazioni del Registro voli

1. Riprodurre sui PDF della base `a3840f3` la divisione delle parole IT/EN e aggiungere una regressione che legga i titoli delle colonne nelle pagine dell’export reale.
2. Misurare le parole con Liberation Sans Bold a 9 pt. Ridistribuire i 523,28 pt disponibili fra le undici colonne in `exportFlightsPdf` e permettere il ritorno a capo al separatore fra decolli e atterraggi.
3. Dal browser scaricare in entrambe le lingue il registro vuoto e quello popolato con più pagine. Confrontare righe e totali, controllare con Poppler l’aspetto di ogni foglio e i limiti geometrici delle parole. Controllare anche le intestazioni degli altri quattro report.
4. Eseguire il gate applicativo, la suite PDF e una revisione BMAD indipendente; pubblicare la Preview dopo il riscontro.
