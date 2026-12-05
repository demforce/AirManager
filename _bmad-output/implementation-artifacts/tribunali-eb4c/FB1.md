---
title: "FB1 · Una rettifica da una vecchia scheda riceve 409"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FB1 · Criteri e verifica

## Criterio verificato

Una rettifica da una vecchia scheda riceve 409. Restano durata, cicli e addebito salvati; dopo la rilettura la seconda rettifica riesce.

## Pianificazione ed evidenze

## Intento approvato
Su due schede dello stesso volo, un salvataggio obsoleto può ripristinare minuti e addebito. La rettifica deve usare la versione all'apertura, con un conflitto leggibile e recuperabile.

## Criteri
- Dato un volo da 30 minuti a 60 €/h aperto da A e B, quando A porta la durata a 60 minuti e B cambia i cicli sul vecchio modulo, B riceve 409 FLIGHT_MODIFIED_CONCURRENTLY; rimangono 60 minuti, un solo ciclo e lo stesso movimento di −60 €.
- Quando B ricarica il volo, la rettifica dei cicli riesce mantenendo durata e importo. Se il form richiede una deroga, conserva la versione originaria fino alla conferma e visualizza il medesimo conflitto.
- Quando un client preesistente omette la nuova precondizione, valgono la verifica di concorrenza già effettuata nella richiesta e le altre regole di rettifica. L'API di creazione resta invariata in input.
- Dati, ACL, regole tariffarie, transazione e ordine dei lock rimangono quelli esistenti. La versione di due aggiornamenti successivi è distinguibile anche a parità di millisecondo.

## Chiusura

Task BMAD `fix_b1_flight`. Regressione permanente in `e2e/flight-delete-update.spec.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
