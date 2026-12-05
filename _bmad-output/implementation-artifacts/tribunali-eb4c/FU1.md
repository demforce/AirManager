---
title: "FU1 · Nelle Statistiche l’utente apre da tastiera una tabella accessibile con mese, ricavi e ore delle stesse serie dei grafici in IT/EN, compresi gli zeri."
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FU1 · Criteri e verifica

## Criterio verificato

Nelle Statistiche l’utente apre da tastiera una tabella accessibile con mese, ricavi e ore delle stesse serie dei grafici in IT/EN, compresi gli zeri.

## Pianificazione ed evidenze

L'amministratore deve poter distinguere il ricavo e la durata esatti dei mesi rappresentati dalle due serie già visualizzate in Statistiche. La tabella nativa dei due grafici si apre dal comando Dati mensili. Le due metriche e i permessi restano quelli della pagina.

- Dati sei o dodici mesi, aprendo i dati con la tastiera l'utente legge ogni riga nello stesso ordine delle serie, con mese e anno localizzati, centesimi formattati in euro e minuti esatti in h:mm. Anche una riga a zero è visibile.
- Dati italiano o inglese e desktop o telefono 320 px, quando si apre la tabella, i lettori assistivi trovano il nome, le intestazioni di colonna e le intestazioni di riga. Si può richiudere da tastiera. I due grafici rimangono disponibili.



Piano test-first. Sulla base verificare da browser l'assenza del comando. Aggiungere una prova e2e che confronta celle e serie nel periodo e lingua selezionati. In reports-console e reports/page usare direttamente il DTO, i formattatori condivisi e due chiavi IT/EN sotto ReportsPage. Nessuna ulteriore richiesta per aprire la tabella. Verificare deterministici anche mesi a zero, importi con centesimi e durate frazionarie. Rieseguire la prova sul candidato integrato e sottoporre la modifica alla revisione indipendente.

Riscontro preliminare. Chromium autenticato da Statistiche sulla base, 2 grafici e 0 comandi per consultare i dati; `FU1-ui-red`, exit 1. Sul componente candidato Vitest/SSR ha confrontato dicembre 2025 e gennaio 2026, valori zero e 471,75 €/2:50, in IT/EN, exit 0. Regressione permanente in e2e/reports.spec.ts, prova del driver replicabile in jobs/FU1-final.cjs. Riesame BMAD e browser integrato assegnati al coordinatore sul candidato immutabile.

Build integrato 05e9e2f. Il primo replay ha dato exit 1 prima dell'apertura. La traccia input ha registrato in un caso su sette keydown/keyup su BODY mentre il contenuto trasmesso dal server veniva montato. Con il controllo visibile e focus da Tab, Chromium espone la tabella con il nome e le righe corrette. Su telefono la riga KPI scorrevole riceve un Tab prima del riepilogo. La regressione attende visibilità e abilitazione, parte dal link Anno, verifica il focus da Tab, Enter, lettura dei valori e Space. Solo il test del repository è cambiato. Il replay di verifica ha letto 6 e 12 valori mensili reali della fixture; tre ripetizioni per coppia, più controllo IT/EN a 320 px senza celle troncate. Prove in results/FU1-tab-repeat-fixed.txt, results/FU1-final-fixed.txt e results/COORD-table-fit-fixed.txt (exit 0). Nessuna prova con lettore vocale fisico.

## Chiusura

Task BMAD `fix_u1_stats`. Regressione permanente in `e2e/reports.spec.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
