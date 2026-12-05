---
title: Ricarica e categoria di cassa nella demo
type: bugfix
created: 2026-12-05
status: done
baseline_commit: ed5b4301797afb14b8bc2be07bcd6ed2fa579c13
---

## Problema

La registrazione di una ricarica richiede la categoria di sistema «Ricariche» attiva. Il seed ordinario la crea, mentre il bootstrap della demo preparava soltanto le utenze. I test di servizio verificavano il rifiuto prima della transazione, ma un errore generico HTTP 500 faceva mostrare al titolare del modulo il messaggio di esito incerto. Il riepilogo remoto di sola lettura del coordinatore indica zero categorie nella demo interessata.

## Piano e criteri

1. Riprodurre su PostgreSQL sintetico il bootstrap senza seed e i tre ingressi delle ricariche. Distinguere persona assente, categoria assente o inattiva e perdita di conferma.
2. Nel bootstrap iniziale creare la categoria mancante senza riattivare quella già disattivata. Conservare le verifiche sul database, il ruolo minimo e l'esecuzione una tantum; nessuna migrazione o sincronizzazione all'avvio.
3. Se la categoria è indisponibile, restituire un conflitto di dominio prima di creare conto o movimenti. Mostrare in italiano e inglese che la ricarica non è stata registrata e indicare Impostazioni. Conservare il trattamento dei tentativi realmente incerti.
4. Provare la gestione manuale tramite la UI esistente, il saldo dopo un solo versamento e l'abbinamento al movimento di cassa. Usare dati locali e sintetici, su desktop e telefono. Ripetere i gate e ottenere una revisione indipendente.

## Perché i test precedenti passavano

La CI esegue `prisma migrate deploy` e poi `prisma db seed`. Il seed ordinario inserisce «Ricariche» prima dei test browser. Il bootstrap isolato per la demo esegue le stesse migrazioni ma prepara direttamente tre identità sintetiche. Il suo test controllava ruoli, password, verifica e posta; mancava un'asserzione sulla categoria. I test del servizio simulavano correttamente la categoria assente o inattiva, ma controllavano soltanto l'eccezione e l'assenza di una transazione. Un errore HTTP 500 superava quindi i test e raggiungeva l'interfaccia come esito incerto.

## Demo già inizializzata

Un amministratore con accesso a Impostazioni può aprire **Categorie di cassa → Nuova categoria**, inserire il nome esatto **Ricariche** e premere **Salva**. Per una categoria già esistente e disattivata, la decisione di usare **Riattiva** e salvare resta all'amministratore. Riprovare la ricarica dopo il salvataggio. Il bootstrap resta riservato al primo avvio; pubblicare il codice non inizializza le categorie in un database già in uso.

## Risultati del collaudo

- Lo script di integrazione è passato su due PostgreSQL 16 locali preparati con le 73 migrazioni della demo e il ruolo applicativo a privilegi minimi. A database vuoto il bootstrap crea una sola categoria attiva. Con una categoria già disattivata prima del primo avvio, conserva ID e stato. Un secondo bootstrap su un database già popolato si arresta come previsto.
- Con un pilota sintetico, Chromium touch a 390 px e desktop a 1280 px hanno esercitato il modulo Piloti, la scheda persona e Nuova transazione. La categoria assente o disattivata ha dato 14 risposte HTTP 409, con il codice `TOP_UP_CATEGORY_UNAVAILABLE` e nessuna variazione dei movimenti o del saldo. Verificati messaggi italiani e inglesi. Senza un profilo operativo selezionabile, il picker di Contabilità indica che la persona è obbligatoria e non parte alcun POST.
- La creazione e la riattivazione manuale da Impostazioni hanno permesso di confermare il bonifico sintetico di 1.000 €, verificando dopo il refresh il saldo e il movimento di cassa collegato. Nel test separato di risposta persa dopo un salvataggio, il modulo continua a indicare esito incerto e il ritentativo con la stessa chiave conferma una sola registrazione.
- Lint, TypeScript, 2.519 test e build superati. Il primo giro dei test unitari aveva ereditato il blocco SMTP specifico della demo (exit 1, sette test con trasporto simulato). Il giro con la configurazione CI e la rete esterna bloccata è passato (exit 0). Il test PostgreSQL e i due test di servizio aggiustati fallivano sulla base. Prova touch effettuata con Chromium emulato; Safari su iPhone fisico resta fuori dal banco.
- La regressione Playwright versionata sullo sheet Piloti simula il 409 per il solo pilota della prova, evitando di disattivare la categoria globale durante la CI. Sulla base il modulo mostrava il generico «Impossibile registrare la ricarica. Riprova.» anche quando riceveva quel 409 (exit 1). Sul candidato tutta la suite `e2e/accounts-topups.spec.ts` è passata (8/8, exit 0). Sul banco isolato, il percorso completo appena descritto usa risposte reali del server.
