---
title: Filtri e paginazione di Contabilità
type: feature
status: done
baseline_commit: adb33ee32a052d2fde27c8c8647216dd3bf9829c
created: 2026-12-06
---

<frozen-after-approval>

## Intento

Su Contabilità un filtro o un cambio pagina aggiorna solo il registro. La vista iniziale e le modifiche ai dati mantengono il riepilogo, la cassa per categoria, i saldi e i compensi. Una riconciliazione in volo non può sostituire il registro con un risultato superato o perdere l’aggiornamento degli aggregati dopo una scrittura.

## Criteri di accettazione

- Con una sessione autorizzata, un cambio di filtro o pagina richiede una sola lettura HTTP della pagina del registro. Le righe, i filtri applicati, la pagina effettiva e l’impronta per gli export sono confermati insieme. Rimangono ordine, dimensione, clamp e permessi della vista originaria.
- Con A lento e B successivo, resta B anche quando A termina. Entrambi i documenti di B riaperti contengono le righe della pagina. Una riconciliazione completa avviata dopo una scrittura aggiorna anche i riepiloghi, senza riportare la tabella a uno stato precedente.
- Link diretti, refresh, Indietro/Avanti e schede mobile mantengono filtri e cronologia. La ricerca conserva il debounce; i campi data mantengono la validazione. Una risposta vuota rimane esportabile. In caso di errore non si presentano i dati vecchi come risultato della nuova selezione.
- Il PDF di cassa separato usa entrambe le date applicate se presenti, altrimenti il mese previsto. I riquadri, le categorie e le scritture conservano la loro semantica. Non cambiano controlli, ruoli, servizi esterni o schema dati.

</frozen-after-approval>

## Piano e verifiche

1. Misurare in Chromium il primo filtro e la serie successiva sulla base con otto movimenti sintetici, osservando aggiornamento DOM e richieste. Ripetere nelle stesse condizioni sul candidato.
2. Condividere la lettura autorizzata per SSR, registro e riconciliazione completa. Separare l’aggiornamento del registro da quello dei pannelli, mantenendo coerenti URL, dati e download.
3. Coprire la concorrenza con risposte ritardate controllate e scritture locali. Aprire PDF e XLSX dopo le navigazioni e verificare le righe effettive; provare mobile, cronologia, errori e date.
4. Eseguire gate e review BMAD indipendente. Verificare i risultati della Preview tramite accesso normale disponibile. Registrare separatamente i limiti della prova ospitata.

## Misure

Chromium locale sulla build ottimizzata, PostgreSQL 16 già attivo, otto movimenti sintetici. Il tempo parte dal tap sul chip o dalla selezione da tastiera e termina al primo frame con le righe attese stabili. Su desktop la pausa fra selezioni è identica per le due versioni, così il buffer di ricerca del select nativo non le accorpa. Per ogni condizione il primo cambio è la mediana di cinque contesti browser nuovi, con applicazione e database già avviati. I cambi successivi sono la mediana di otto selezioni. Tutti i tempi sono in millisecondi.

| Chromium | Primo, base | Primo, candidato | Successivi, base | Successivi, candidato |
| --- | ---: | ---: | ---: | ---: |
| Desktop loopback | 134 | 67 | 104,5 | 60 |
| Touch loopback | 109 | 77 | 83 | 60 |
| Desktop con 120 ms simulati | 187 | 162 | 174,5 | 158,5 |
| Touch con 120 ms simulati | 185 | 163 | 168 | 156 |

La base ha richiesto il rendering server della pagina in tutte le 52 interazioni. Il candidato ha effettuato 52 richieste singole al registro. Le mediane locali non misurano l’infrastruttura della Preview. Il primo cambio touch locale sul candidato varia da 73 a 131 ms, contro 83–120 ms sulla base.

## Collaudo

- La lettura leggera riusa permesso, ordinamento, paginazione e impronta delle righe. Dopo una scrittura, il lettore completo aggiorna anche cassa, saldi e compensi. Nel test di storno il filtro successivo è rimasto applicato e cassa e risultato sono scesi esattamente dell’importo stornato.
- Confronto delle celle di undici coppie di PDF e XLSX riaperti, inclusi B dopo A lento, Indietro, Avanti, ritorno dalla Flotta, pagina successiva e risultato vuoto. Una scrittura concorrente che sposta la pagina produce 409 sui vecchi link. Due PDF di cassa verificati a parte.
- Coperti la sidebar, i modali di storno/rettifica abbandonati senza POST, i permessi, le date invalide e duplicate, la pagina effettiva dopo un segnalibro fuori intervallo, il focus in paginazione e il recupero dopo errore 503.
- Il gate su `6070326fb3af6a3613c84f9db0ae9a7ce34003bb` ha superato lint, typecheck, 2.528 test in 101 file e build. Il riesame indipendente BMAD ha approvato la gestione dei casi limite e le correzioni sullo stesso albero.
- Su 64 test browser pertinenti sono passati 6 di cassa, 24 di Contabilità desktop, 28 mobile, 3 trasversali e 3 sugli export, senza retry o skip. L’ultimo tree di prova, `cadb4734278933a57d52ae7d958c41ed97ad907f`, aggiorna solo un test browser. ESLint e TypeScript sono stati rieseguiti.
- Il vecchio test su «Applica» contava due eventi del frame. La traccia rileva due sostituzioni della stessa URL, una sola destinazione, un solo GET e nessuna voce extra nella cronologia. Il test ora verifica dati, richieste e Indietro/Avanti. Il test geometrico condiviso con Registro voli richiede almeno un volo per esporre il suo menu mobile. Con zero voli il menu risulta nascosto su entrambe le versioni. Con un volo sintetico il gruppo mobile è passato per intero.

## Suggested Review Order

- Filtro e scrittura aggiornano il registro senza perdere la riconciliazione dei riepiloghi.
  [billing-live.tsx:131](../../src/app/%5Blocale%5D/dashboard/billing/billing-live.tsx#L131)

- Il lettore autorizzato determina pagina effettiva e impronta della stessa lista.
  [billing-ledger.service.ts:7](../../src/server/services/billing-ledger.service.ts#L7)

- Server e browser interpretano gli stessi parametri di filtro.
  [billing-page-query.ts:7](../../src/lib/billing-page-query.ts#L7)

- Il browser verifica lo storno durante il cambio di filtro.
  [billing.spec.ts:594](../../e2e/billing.spec.ts#L594)

- Il telefono applica il pannello in una sola lettura.
  [mobile-billing.spec.ts:766](../../e2e/mobile-billing.spec.ts#L766)
