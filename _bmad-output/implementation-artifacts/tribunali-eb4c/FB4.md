---
title: "FB4 · La creazione e l’approvazione ricontrollano l’istruttore sotto il lock sulla persona"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FB4 · Criteri e verifica

## Criterio verificato

La creazione e l’approvazione ricontrollano l’istruttore sotto il lock sulla persona. Con istruttore archiviato la lezione resta in attesa e può essere annullata.

## Pianificazione ed evidenze

## Obiettivo e criteri
Una prenotazione scuola indica un profilo istruttore attivo appartenente a una persona ancora in organico. L'archiviazione preserva la cronologia, l'utenza e la possibilità amministrativa di annullare una lezione pendente.

- Data una lezione richiesta dall'istruttore attivo, quando l'admin conferma con requisiti e slot validi, la prenotazione diventa APPROVED.
- Data la stessa richiesta, quando l'istruttore viene archiviato prima dell'approvazione benché il profilo resti attivo, l'approvazione risponde 409 e la prenotazione resta PENDING. L'admin può ancora annullarla.
- Dato un istruttore archiviato, la creazione staff che lo indica risponde 409. L'istruttore non può avviare una nuova richiesta scuola a proprio nome per un allievo, con lo stesso rifiuto del percorso proprio che richiede un istruttore operativo. Un distinto profilo disattivato conserva il conflitto esistente.
- Restano fuori lo spostamento di un booking (FB5), la cronologia, ACL e utenze. I controlli di idoneità al momento della rilettura seguono il contratto AD-4 della 16.3, senza modificare l'ordine dei lock.

## Chiusura

Task BMAD `fix_b4_lesson`. Regressione permanente in `src/server/services/bookings.service.test.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
