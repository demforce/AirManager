---
title: Accesso ai file esportati dalla Contabilità
type: bugfix
baseline_commit: 232d580622f656e4e04e3351c623816ad7b81a89
status: done
---

## Comportamento atteso

Con una tabella vuota o popolata, l’amministratore apre «Esporta» e può leggere e selezionare ogni voce con mouse o tastiera. Escape restituisce il focus al pulsante. L’apertura del menu genera zero download. La selezione produce un solo documento, col nome, l’estensione, il contenuto e i filtri previsti per quel report.

## Piano BMAD

1. Riprodurre sulla base con Chromium a 1280 px, su desktop più ampio e su telefono, misurando i bordi delle voci e l’elemento che riceve il clic. Registrare separatamente il comportamento del pulsante e delle voci.
2. Verificare risposte HTTP, intestazioni, nome suggerito dal browser e contenuto reale dei PDF e degli XLSX. Usare PostgreSQL sintetico, dati e periodi noti. Distinguere i percorsi di Contabilità, estratto conto persona e movimenti di cassa esposti dalla sola API.
3. Aggiungere un test di regressione sull’azione osservata. Correggere il contenitore o il posizionamento effettivamente responsabile del ritaglio. Intervenire sul download solo con un difetto verificato.
4. Ripetere lo stesso percorso e verificare focus, filtri, autorizzazioni, regressioni pertinenti, gate applicativo e revisione indipendente prima di pubblicare la Preview.

## Diagnosi e correzione

Su Chromium, con il registro vuoto a 1280 × 800, la scheda terminava a y=547. Il centro di «Transazioni (Excel)» era a y=559. Il clic ricadeva sullo sfondo del menu e il browser emetteva zero richieste di esportazione. Anche la scheda dell’estratto conto poteva ritagliare la seconda voce. Il test Playwright aggiunto fallisce sulla base al controllo fisico del link Excel.

Sopra i 640 CSS px le due schede permettono al menu aperto di sporgere dai loro bordi. La regola segue anche le dimensioni frazionarie dello zoom. Alla chiusura torna il ritaglio abituale. Il foglio mobile continua a usare i propri stili. La modifica applicativa riguarda soltanto il CSS.

Sulla base, i clic effettivamente ricevuti dai link producono nomi suggeriti con estensione. L’anomalia del file senza estensione segnalata su Windows resta senza riproduzione. Il nome del file temporaneo di Playwright non identifica il nome proposto all’utente.

## Verifica

- Banco locale con PostgreSQL 16 sintetico e Chromium. Su desktop a 1440 e 1280 px e su telefono a 375 px, 20 aperture del menu hanno prodotto zero richieste di esportazione. Le 40 scelte effettuate hanno prodotto 40 richieste e 40 download. Ogni risposta ha dato HTTP 200, MIME e nome di allegato coerenti con il formato; tutti i file sono stati aperti e decodificati.
- Provati Report di cassa PDF, Transazioni Excel, Estratto conto PDF e movimenti del conto Excel con periodi pieni e vuoti. Verificato a parte l’export dei movimenti di cassa via API (cinque colonne). I dati del periodo sintetico di agosto comprendono 52 movimenti del conto e una voce di cassa. Nel caso mobile senza alcuna transazione e senza filtri, il registro conserva lo stato vuoto privo di pulsante di esportazione.
- Il percorso da tastiera scarica il foglio selezionato; Escape restituisce il focus a «Esporta». Un pilota riceve 403 per report di cassa, transazioni e movimenti di cassa del club.
- Due revisioni indipendenti hanno verificato anche il limite mobile/desktop a 640, 640,5 e 641 CSS px. Sul sorgente definitivo `npm run gates` supera lint, TypeScript, 2.519 test e build. Il banco esegue Chromium su Linux; la finestra di salvataggio nativa di Windows non è stata verificata.
- `playwright test e2e/cash-report.spec.ts`: 5 passati, incluso il test che sulla base dava `export-menu-xls: Expected true / Received false` (exit 1). Nel primo giro delle altre nove regressioni (exit 1), mancavano un deposito, dati per il registro mobile e l’invito email usato per preparare un pilota. Sul banco popolato gli otto casi originali applicabili sono passati (exit 0). «Il mio conto» è passato con le stesse asserzioni e un pilota già attivo al posto della preparazione via invito (exit 0). L’invio dell’invito resta fuori dal collaudo.
