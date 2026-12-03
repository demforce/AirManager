---
title: 'Intestazioni e celle accessibili in Pianificazione'
status: done
baseline_commit: c4be55b65f880f3114f6af6e78bd5de0ee184b0a
review_loop_iteration: 0
---

# Intestazioni e celle accessibili in Pianificazione

<frozen-after-approval>

## Obiettivo

C07 · T03. Chromium presenta al lettore assistivo le prenotazioni come testo continuo. Gli orari non hanno relazione con le colonne.

Far esporre la lista desktop come tabella dati dal nome localizzato, con sei intestazioni, righe e celle corrispondenti. Preservare i pulsanti funzionanti e il layout esistente. Gestire lo stato vuoto e la paginazione senza creare righe o celle spurie.

## Confini

L’intervento riguarda il display e l’interazione con dati che la pagina già riceve. Rimangono i permessi e i contratti di lettura esistenti. Il banco è locale e sintetico. Esclusi invii, configurazioni della demo, deployment e altri rilievi del tribunale.

</frozen-after-approval>

## Codice e criteri

Punto d’ingresso: `src/app/[locale]/dashboard/bookings/bookings-table.tsx`. Usare i componenti, le traduzioni e le suite E2E del progetto.

- [x] Date prenotazioni visibili a un istruttore, quando ispeziona la tabella via accessibilità, allora distingue persona, inizio, fine, velivolo, stato e azioni in ogni riga.
- [x] Il caso vuoto rimane comprensibile; le azioni autorizzate restano raggiungibili da tastiera e l’albero mobile non contiene la tabella desktop nascosta.
- [x] Regressione prima/dopo in Chromium sullo stesso flusso, controllo dei gate e riesame indipendente.

## Decisione e prove

Scelta dai tre giurati su fascicolo anonimo; vedere il resoconto del tribunale.

## Suggested Review Order

- Consultare la modifica di presentazione sul percorso operativo.
  [bookings-table.tsx:699](../../../src/app/%5Blocale%5D/dashboard/bookings/bookings-table.tsx#L699)
- Ripetere lo scenario Chromium corrispondente.
  [bookings.spec.ts:843](../../../e2e/bookings.spec.ts#L843)

[Voti indipendenti e riscontro del collaudo](README.md).
