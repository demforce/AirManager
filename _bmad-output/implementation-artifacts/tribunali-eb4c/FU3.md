---
title: "FU3 · La ricerca Piloti conserva il cursore mentre arrivano i risultati, rispetta Tab e cronologia, e disarma le azioni riferite a una vecchia lista o utenza."
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FU3 · Criteri e verifica

## Criterio verificato

La ricerca Piloti conserva il cursore mentre arrivano i risultati, rispetta Tab e cronologia, e disarma le azioni riferite a una vecchia lista o utenza.

## Pianificazione ed evidenze

Nel registro Piloti un amministratore deve poter digitare in due tempi. Dato il campo attivo e un prefisso inserito, quando le righe cambiano dopo il debounce, il campo conserva focus, cursore e valore e accetta altri caratteri senza un secondo clic. Dato un operatore che sposta il focus prima dell'aggiornamento, il controllo scelto rimane attivo. Dati due filtri successivi, Indietro e Avanti ripristinano input, righe e URL coerenti su desktop e mobile. Archiviati, azzeramento e paginazione continuano a usare il filtro attuale. Manteniamo navigazione server, paginazione, permessi ed endpoint.

## Chiusura

Task BMAD `fix_u3_search`. Regressione permanente in `e2e/people-management.spec.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
