---
title: 'Orari del volo consultabili dal Registro desktop'
status: done
baseline_commit: c4be55b65f880f3114f6af6e78bd5de0ee184b0a
review_loop_iteration: 0
---

# Orari del volo consultabili dal Registro desktop

<frozen-after-approval>

## Obiettivo

C12 · T06. Un pilota può leggere la durata ma non gli orari del proprio volo, mentre sul telefono li vede dalla scheda. Un amministratore deve aprire Modifica.

Per i voli con orari, mostrare decollo e atterraggio in lettura nel registro desktop agli stessi utenti già autorizzati a vedere il volo. Usare il formato orario e fuso già adottati nella scheda e preservare data, durata, ordinamento e controlli. Evitare una nuova azione di scrittura o colonne che causino clipping.

## Confini

L’intervento riguarda il display e l’interazione con dati che la pagina già riceve. Rimangono i permessi e i contratti di lettura esistenti. Il banco è locale e sintetico. Esclusi invii, configurazioni della demo, deployment e altri rilievi del tribunale.

</frozen-after-approval>

## Codice e criteri

Punto d’ingresso: `src/app/[locale]/dashboard/logbook/logbook-console.tsx`. Usare i componenti, le traduzioni e le suite E2E del progetto.

- [x] Dato un pilota con un proprio volo completo, quando consulta la riga da desktop, allora legge entrambi gli orari senza privilegi o moduli di modifica.
- [x] Un amministratore consulta la stessa informazione senza editare. Per voli storici senza orari non inventare valori. Restano leggibili piccole finestre desktop e schede mobile.
- [x] Regressione prima/dopo in Chromium sullo stesso flusso, controllo dei gate e riesame indipendente.

## Decisione e prove

Scelta dai tre giurati su fascicolo anonimo; vedere il resoconto del tribunale.

## Suggested Review Order

- Consultare la modifica di presentazione sul percorso operativo.
  [logbook-console.tsx:369](../../../src/app/%5Blocale%5D/dashboard/logbook/logbook-console.tsx#L369)
- Ripetere lo scenario Chromium corrispondente.
  [flight-log.spec.ts:196](../../../e2e/flight-log.spec.ts#L196)

[Voti indipendenti e riscontro del collaudo](README.md).
