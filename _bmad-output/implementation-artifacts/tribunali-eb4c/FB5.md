---
title: "FB5 · Uno spostamento in uno slot futuro richiede un titolare ancora idoneo"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FB5 · Criteri e verifica

## Criterio verificato

Uno spostamento in uno slot futuro richiede un titolare ancora idoneo. Un rifiuto conserva aereo, orario e stato; la nota e l’annullamento restano disponibili.

## Pianificazione ed evidenze

Il titolare di un impegno spostato su un diverso slot futuro deve avere la stessa idoneità richiesta creandolo. Persona archiviata → conflitto; lo staff può prenotare un profilo di volo attivo, un pilota/istruttore per sé richiede il relativo profilo attivo, un istruttore per altra persona richiede un allievo attivo. Gli altri controlli sull'attore e sull'istruttore assegnato hanno perimetro proprio. Se cambia solo la nota, se i campi ripetono lo stesso slot, se lo staff rettifica uno slot già iniziato o se annulla, valgono le regole attuali. Conservare il confronto expected e l'ordine dei lock. Nessuna nuova deroga.

## Chiusura

Task BMAD `fix_b5_reschedule`. Regressione permanente in `src/server/services/bookings.service.test.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
