---
title: "FB2 · Un invito pendente non conta come sostituto dell’ultimo amministratore"
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FB2 · Criteri e verifica

## Criterio verificato

Un invito pendente non conta come sostituto dell’ultimo amministratore. Il passaggio di consegne è serializzato; quando i link sono sospesi deve rimanere un amministratore con accesso utilizzabile.

## Pianificazione ed evidenze

Dal PATCH utenti riservato agli amministratori, sospendere o declassare un admin attivo richiede un altro amministratore che possa autenticarsi nella modalità corrente. Usare l'identità già registrata e i requisiti ordinari delle credenziali/fallback. Il check e la scrittura devono essere serializzati tra modifiche concorrenti dei ruoli e dello stato. Conservare attivazione, bootstrap, autenticazione offline, inviti e contratti di errore.



## Criteri e prove

- Dato un invito ordinario pendente, una password mancante o una verifica di casella pendente/obsoleta, al controllo dei successori la riserva è insufficiente. Un indirizzo storico irraggiungibile dal login canonico non è una riserva. Testare su mock, senza cambiare account reali.
- Con un altro admin attivo e password già impostata, legacy o con verifica valida preesistente, il passaggio di consegne ordinario riesce. Ruolo, riattivazione, bootstrap e accessi esclusi dal PATCH conservano i contratti.
- Nel trial conservare la verifica del successore per credenziali/email e l'attuale prova sull'invito in attesa. Per entrambi i modi mantenere lo stesso 409 quando manca la riserva.
- Due modifiche di ruoli/stato passano per lo stesso lock in transazione prima di leggere l'account; la scrittura usa la stessa transazione. Verificare un passaggio di consegne coordinato con PostgreSQL sintetico (promozione del successore prima del declassamento del precedente, che attende il rilascio del lock).
- Percorso interessato: UI di gestione accessi → PATCH /api/v1/users/{id} → updateUser → controlli dei provider esistenti. Nessuna credenziale/le informazioni personali nei rapporti.

## Chiusura

Task BMAD `fix_b2_admin`. Regressione permanente in `src/server/services/users.service.test.ts`. Esiti integrati e limiti nel [resoconto](esito.md).
