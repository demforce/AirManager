---
title: "FU4 · Indietro e Avanti in Scadenze ripristinano insieme URL, categoria, ricerca e risultati; il filtro successivo usa la categoria mostrata"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FU4 · Criteri e verifica

## Criterio verificato

Indietro e Avanti in Scadenze ripristinano insieme URL, categoria, ricerca e risultati; il filtro successivo usa la categoria mostrata. Su mobile la bozza conserva applica e annulla.

## Pianificazione ed evidenze

## Intento
Il registro amministrativo di Scadenze deve ripristinare la categoria e gli altri filtri con i risultati della voce di cronologia scelta. Oggi tornare da Visite mediche a Currency ripristina le sette righe ma lascia il selettore e l'azione successiva su Visite mediche.

## Criteri di accettazione
- Dato il registro con tutte le scadenze filtrate per Currency, poi Visite mediche, quando si va Indietro, Avanti e di nuovo Indietro, URL, categoria visibile e righe rappresentano la rispettiva voce. Una selezione successiva di Scadute mantiene Currency.
- Data una ricerca appena digitata, il tasto Indietro verso una diversa query ripristina i controlli della destinazione anche oltre i 400 ms del debounce.
- Dato un telefono con una ricerca in digitazione, aprire il pannello congela il timer e mantiene la bozza. Annullare o applicare continua a rispettare il contratto 15.7 e la cronologia del pannello della 18.3.
- L'uso del registro avviene con l'utenza sintetica admin, sulle stesse regole di query e impaginazione.


## Mappa e verifica
- src/app/[locale]/dashboard/expiries/page.tsx normalizza le query e prepara righe e conteggi. scadenze-console.tsx controlla i selettori e la ricerca, apre e applica il pannello.
- e2e/expiries-registry.spec.ts già verifica il filtro pagina e il pannello a 375 px. Aggiungere regressione permanente per il ripristino controlli, ritardo e azione successiva.
- Banco isolato Q/jobs/FU4-final.cjs. Eseguire in rosso su base, poi ripetere su app corretta, verificando risultati, casi mobile e cronologia. Controllare lint sul delta e inviare al coordinatore per review indipendente e replay integrato.

## Chiusura

Task BMAD `fix_u4_history`. Regressione permanente in `e2e/expiries-registry.spec.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
