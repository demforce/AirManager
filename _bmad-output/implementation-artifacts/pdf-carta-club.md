---
title: Carta intestata Flying Club Sabaudia con marchio AirManager
type: feature
status: in-review
baseline_commit: 71faa1bff6e89f6614c19f685fad985a7b54c986
---

## Obiettivo e criteri di accettazione

L’utente riconosce il medesimo simbolo AirManager del login, della navigazione desktop e dell’intestazione mobile sui documenti del Flying Club Sabaudia. Il simbolo vettoriale di `Icon.logo` e il testo del club identificano ogni foglio. Il nome del campo configurato resta sulla prima pagina. I [recapiti ufficiali](https://volaresabaudia.it/contattaci/) compaiono nel piede.

- Quando si esportano Registro voli, Prenotazioni, Scadenze, estratto conto persona e riepilogo di cassa in italiano o inglese, ciascun foglio mostra simbolo, nome del club, titolo localizzato, ragione sociale, indirizzo, recapiti, CF/P.IVA e pagina sul totale.
- Quando si stampa, il simbolo conserva geometria, proporzioni, tratto e contrasto del marchio dell’applicazione. Il modulo dei tracciati entra nei bundle durante la build. La generazione funziona offline, con la configurazione già in uso.
- Se la tabella è vuota, larga o multipagina, le righe, anche con campi lunghi e multilinea, e i totali restano leggibili e completi. Titolo e autore sono presenti nei metadati. Nomi Unicode, contenuti, filtri, permessi e formati Excel e CSV seguono i contratti esistenti.
- I cinque export autenticati passano per `toPdfExport` e `renderReportPdf`. Il collaudo scarica dieci PDF da Chromium su PostgreSQL sintetico, rasterizza ogni pagina e confronta il marchio stampato con il login. Due campioni sintetici sono destinati alla consegna privata.

Il [piano di verifica](../../docs/superpowers/plans/2026-12-05-pdf-carta-club.md) specifica casi e strumenti.
