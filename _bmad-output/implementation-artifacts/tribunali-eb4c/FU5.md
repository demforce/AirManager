---
title: "FU5 · Contabilità segnala le date invertite e conserva l’ultimo intervallo valido per righe ed export"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FU5 · Criteri e verifica

## Criterio verificato

Contabilità segnala le date invertite e conserva l’ultimo intervallo valido per righe ed export. Un vecchio segnalibro già invalido sospende registro ed export fino alla correzione.

## Pianificazione ed evidenze

L’admin deve distinguere un intervallo non valido da un registro vuoto e continuare a consultare ed esportare l’ultimo periodo valido. Il feedback del tribunale U06 e i criteri del coordinatore delimitano il comportamento.

- Data una ricerca valida sul desktop, quando la data iniziale supera quella finale, conservare il testo digitato e mostrare un messaggio IT/EN accanto ai campi, annunciabile e associato ai campi. Tabella, URL e collegamenti Excel/PDF continuano a rappresentare il periodo valido.
- Correggendo uno dei due estremi si applica subito la nuova coppia; un estremo assente oppure uguale all'altro è valido. I filtri aggiuntivi sono mantenuti e il PDF ritrova il mese di competenza per estremi aperti.
- Su telefono, Applica con periodo invertito mantiene il pannello aperto e porta l'attenzione al campo da correggere. Una correzione valida consente Applica; l'annullamento scarta le modifiche alla bozza.
- Conservare contratti del server, semantica degli export, storico di navigazione e permessi.

## Chiusura

Task BMAD `fix_u5_period`. Regressione permanente in `e2e/billing.spec.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
