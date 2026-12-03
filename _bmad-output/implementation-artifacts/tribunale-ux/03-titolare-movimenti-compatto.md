---
title: 'Titolare del movimento visibile in Contabilità a 1280 px'
status: done
baseline_commit: c4be55b65f880f3114f6af6e78bd5de0ee184b0a
review_loop_iteration: 0
---

# Titolare del movimento visibile in Contabilità a 1280 px

<frozen-after-approval>

## Obiettivo

C08 · T09. A 1280 px due versamenti sono rettificabili ma il nome del titolare è invisibile. A 1440 px il titolare compare.

Rendere leggibile nella riga il titolare già disponibile al ruolo, anche al breakpoint compatto. Conservare allineamento, importo, metodo, controlli e il dato al desktop largo e su mobile. Non anticipare il nome di un soggetto per movimenti senza associazione.

## Confini

L’intervento riguarda il display e l’interazione con dati che la pagina già riceve. Rimangono i permessi e i contratti di lettura esistenti. Il banco è locale e sintetico. Esclusi invii, configurazioni della demo, deployment e altri rilievi del tribunale.

</frozen-after-approval>

## Codice e criteri

Punto d’ingresso: `src/app/[locale]/dashboard/billing/billing-console.tsx`. Usare i componenti, le traduzioni e le suite E2E del progetto.

- [x] Dati due movimenti di due persone, quando un admin apre Contabilità a 1280×800, allora può associare entrambi al rispettivo titolare senza filtro o rettifica.
- [x] Restano leggibili nomi lunghi e importi, il caso senza persona usa la convenzione esistente. Nessuna modifica alle informazioni autorizzate o al processo di rettifica.
- [x] Regressione prima/dopo in Chromium sullo stesso flusso, controllo dei gate e riesame indipendente.

## Decisione e prove

Scelta dai tre giurati su fascicolo anonimo; vedere il resoconto del tribunale.

## Suggested Review Order

- Consultare la modifica di presentazione sul percorso operativo.
  [airops.css:3171](../../../src/styles/airops.css#L3171)
- Ripetere lo scenario Chromium corrispondente.
  [billing.spec.ts:202](../../../e2e/billing.spec.ts#L202)

[Voti indipendenti e riscontro del collaudo](README.md).
