---
title: Carta intestata Flying Club Sabaudia con marchio AirManager
type: feature
status: done
baseline_commit: 71faa1bff6e89f6614c19f685fad985a7b54c986
---

## Obiettivo e criteri di accettazione

L’utente riconosce il medesimo simbolo AirManager del login, della navigazione desktop e dell’intestazione mobile sui documenti del Flying Club Sabaudia. Il simbolo vettoriale di `Icon.logo` e il testo del club identificano ogni foglio. Il nome del campo configurato resta sulla prima pagina. I [recapiti ufficiali](https://volaresabaudia.it/contattaci/) compaiono nel piede.

- Quando si esportano Registro voli, Prenotazioni, Scadenze, estratto conto persona e riepilogo di cassa in italiano o inglese, ciascun foglio mostra simbolo, nome del club, titolo localizzato, ragione sociale, indirizzo, recapiti, CF/P.IVA e pagina sul totale.
- Quando si stampa, il simbolo conserva geometria, proporzioni, tratto e contrasto del marchio dell’applicazione. Il modulo dei tracciati entra nei bundle durante la build. La generazione funziona offline, con la configurazione già in uso.
- Se la tabella è vuota, larga o multipagina, le righe, anche con campi lunghi e multilinea, e i totali restano leggibili e completi. Titolo e autore sono presenti nei metadati. Nomi Unicode, contenuti, filtri, permessi e formati Excel e CSV seguono i contratti esistenti.
- I cinque export autenticati passano per `toPdfExport` e `renderReportPdf`. Il collaudo scarica dieci PDF da Chromium su PostgreSQL sintetico, rasterizza ogni pagina e confronta il marchio stampato con il login. Due campioni sintetici sono destinati alla consegna privata.

Il [piano di verifica](../../docs/superpowers/plans/2026-12-05-pdf-carta-club.md) specifica casi e strumenti.

## Collaudo e revisione

Il candidato applicativo `4be38c8581063a0688614d3d48687702de4d8979` ha superato due revisioni BMAD indipendenti e il gate locale con Node 22.23.5, installazione pulita, lint, tipi, 2.519 test unitari e build. Il test-first del marchio falliva sul vecchio disegno e passa su tutte le pagine del nuovo renderer. La suite Playwright PDF ha passato tutte le nove prove al primo tentativo.

Su PostgreSQL 16 sintetico, Chromium ha scaricato dieci report in italiano e in inglese. Per ciascuna lingua, cassa e prenotazioni occupano una pagina ciascuna, le scadenze due, i voli e l’estratto conto quattro ciascuno. Poppler ha rasterizzato le 24 pagine. Testo estratto, righe, ordine e totali dei dieci corpi corrispondono ai documenti di riferimento. Il collaudo comprende un estratto conto con una nota di 64 righe e due ulteriori PDF voli con risultato vuoto.

Il confronto fra il simbolo renderizzato dal login e quello stampato, alla stessa scala, ha misurato su ogni pagina una sovrapposizione della sagoma del 98,60% e del riquadro del 99,59% (intersezione su unione). Il primo confronto di laboratorio si era fermato perché lo screenshot del singolo elemento arrotondava il ritaglio a 124 pixel. La ripetizione ha usato i 120 pixel effettivi, ricavati dalla viewport alle coordinate del DOM. L’ispezione visiva copre Chromium e Poppler su Linux. La stampa fisica resta da verificare.
