---
title: "FB3 · Due attribuzioni concorrenti di un movimento senza metodo producono un successo e un conflitto"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FB3 · Criteri e verifica

## Criterio verificato

Due attribuzioni concorrenti di un movimento senza metodo producono un successo e un conflitto. Resta salvato il solo metodo vincente.

## Pianificazione ed evidenze

Il PATCH usato dalla tendina Metodo e dal pannello mobile consente una sola attribuzione per un movimento storico. Due amministratori che confermano metodi diversi devono conoscere l'esito del proprio salvataggio.

- Data una riga da 125 EUR con metodo nullo, quando due operatori salvano contemporaneamente Contanti e Bonifico, allora una risposta ha successo, l'altra riporta il conflitto 409, e dopo il ricaricamento compare soltanto il metodo vincitore.
- Dato lo stesso movimento, quando si rileggono i totali di tesoreria, allora i 12 500 centesimi escono dal saldo non attribuito ed entrano una volta nel conto del metodo vincente.
- Dato un movimento assente, un movimento già attribuito o un ruolo senza finance.manage, quando si tenta il normale salvataggio, allora si ottengono rispettivamente 404, 409 e diniego di autorizzazione.
- L'unica variazione persistita riguarda paymentMethod. Conservare DTO e codici errore, categoria, importo, data e storico.

## Chiusura

Task BMAD `fix_b3_cash`. Regressione permanente in `src/server/services/cash.service.test.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
