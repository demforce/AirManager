---
title: Istante UTC per le scadenze della posta
status: done
baseline: a41baaa163d68cea385bdd9aedfc68b98ac2822c
---

## Obiettivo

Il link di accesso deve indicare dieci minuti dalla richiesta e il primo invito sette giorni dall’emissione, anche quando la sessione PostgreSQL usa Europe/Rome. Sul banco invernale, con il driver fissato nel lock, lo stesso campione di `clock_timestamp()` letto da Prisma differiva dall’epoch SQL di 3.600 secondi. L’outbox, il token e il testo inviato ereditavano lo scarto. Nelle letture su credenziali fresche anche l’orologio del validatore si spostava. Questa osservazione non misura l’ultimo istante in cui un accesso sarebbe accettato.

## Piano e criteri di accettazione

- Dimostrare prima della correzione lo scarto dell’orologio con un test PostgreSQL locale e un riferimento numerico indipendente. Provare la finestra di quindici minuti del pulsante di test con trasporto finto.
- Convertire l’orologio di parete del database in millisecondi Unix nella query, conservando il punto di lettura dopo i lock. Condividere questa lettura con il test manuale della Preview. Nella pulizia del candidato di cambio indirizzo confrontare colonne senza fuso e orologio secondo la stessa convenzione UTC.
- Confrontare richiesta, emissione, token, API, contenuto HTML e testo e letture del validatore a Node fisso. Esercitare UTC ed Europe/Rome in inverno ed estate, inclusa una scadenza a cavallo del cambio d’ora. Un link nuovo deve riportare lo stesso istante su tutti i percorsi, con localizzazione Roma riservata alla presentazione.
- Ricollaudare i 17 tipi SMTP su dati sintetici, con worker e Mailpit senza inoltro. Verificare anche uso singolo e scadenza ordinaria, canali spenti, assenza di arretrati, retry e separazione del destinatario. Registrare classificazione, errori e risultati dei gate e della revisione indipendente.

## Dati già presenti e passaggio tra versioni

Le colonne PostgreSQL interessate conservano timestamp senza il fuso di origine. Una riga storica non distingue un’emissione UTC corretta da un valore già spostato. La correzione conserva i valori persistiti: un messaggio in coda e un suo retry mantengono la scadenza originale. Passare a un orologio corretto mentre restano credenziali emesse dall’orologio precedente può alterare il tempo residuo osservato dal validatore. Anche le prenotazioni del test manuale possono temporaneamente apparire più recenti. La verifica su emissioni nuove non certifica quei record.

Prima dell’eventuale attivazione, mantenere sospesa l’emissione interessata e verificare separatamente che credenziali, intenti e tentativi preesistenti siano scaduti o gestiti con le procedure già autorizzate, tenendo conto dei primi inviti di sette giorni. Per stimare il residuo usare l’istante assoluto corrente e lo stato persistito. Il banco di sviluppo usa copie usa-e-getta. Non è necessaria una migrazione per le nuove emissioni. Nessuna conversione automatica di righe storiche è prevista.

## Orologi del canale SMTP

La prima revisione ha identificato due orologi SQL locali. Il primo è scritto dal trigger esistente quando cambia la configurazione SMTP. Il banco Roma ha mostrato un ritardo di un’ora nella prova automatica di ripresa. Durante il salvataggio attraverso l’applicazione, solo le scritture delle impostazioni SMTP devono essere in UTC. La transazione deve recuperare il suo fuso prima di proseguire. Un salvataggio senza variazioni deve conservare la data del prossimo tentativo. Restano validi il controllo della versione e il limite di una sola prova automatica concorrente.

Il secondo orologio è il valore iniziale di `MailChannel.monitorStartedAt`, creato da PostgreSQL come ora locale priva di offset. Prima del primo heartbeat, il monitor deve conservare i quattro minuti di grazia rispetto a quell’origine. Le installazioni nuove devono inizializzare e leggere questo valore nello stesso fuso, preferibilmente UTC. Un fuso cambiato dopo la migrazione o un’ora locale duplicata al passaggio all’ora solare rendono ambiguo il valore storico. Il primo heartbeat ordinario sostituisce questo riferimento con un istante assoluto. Collaudare separatamente il primo battito e il primo allarme. Le scritture SQL dirette sulle impostazioni SMTP saltano il servizio che normalizza i salvataggi dell’applicazione.

## Controlli per un eventuale passaggio

Oltre a credenziali, intenti e prove manuali, controllare i marker di retry, l’ultimo heartbeat, i limiti di richiesta e reinvio, i contatori a minuto e l’orario di un cambio indirizzo recente. Se furono scritti con un orologio locale spostato, le decisioni che dipendono da quei valori possono restare alterate nel periodo di transizione. Sospendere i percorsi interessati, attendere il termine persistito e osservare il normale ricambio dei marker temporanei prima del riavvio. Per uno storico con provenienza incerta serve una decisione operativa sui dati: questo intervento non la presume. Conservare il trial spento e la configurazione di chiusura della Preview durante questa verifica.

## Esito verificato

- Base `a41baaa163d68cea385bdd9aedfc68b98ac2822c`. Albero verificato `b31a620b3bfcd098250b5f63fd7248664028aad1`. Gli unici cambi dopo le prove riguardano la chiusura di questo documento.
- PostgreSQL 16.16, Node 22.23.5 in UTC, Chromium, worker e Mailpit in loopback senza inoltro. I 17 tipi di messaggio sono arrivati all’unico destinatario atteso con parti HTML e testo. I sei interruttori spenti hanno prodotto zero transazioni SMTP. Il collaudo del ramo HTTPS usa un trasporto finto.
- Dodici emissioni osservate dal browser, sei primi inviti e sei link di login. Provati inverno ed estate con sessioni UTC e Roma, più entrambi i cambi d’ora in Roma. Per ogni emissione concordano il termine del token, l’intento e le due parti MIME. Il dettaglio API è verificato per l’invito. L’orologio del validatore differisce dal campione Node di al massimo 2 ms. Il primo invito conserva 604.800 secondi e il login 600 secondi anche nel salto e nella ripetizione dell’ora. Il test permanente dello sweep conserva esattamente il candidato futuro in ciascuno dei due fusi.
- `npm run gates` exit 0 con lint, typecheck, 2.491 test unitari e build. `node --import tsx --test scripts/test-access-security.ts` 25/25 in UTC e 25/25 in Roma. `playwright test --grep @email-trial --workers=1 --no-deps --retries=0` 17/17. Prove browser mirate per gli invii ordinari e due prove IT/EN della schermata invito in ciascun fuso. La finestra del pulsante Preview è verificata a 899.999 e 900.000 ms.
- Sono stati eseguiti test inizialmente rossi sullo scarto di +3.600 s, la cancellazione prematura del candidato, la ripresa SMTP e la grazia del monitor. Una fixture che scriveva il marker iniziale con il fuso sbagliato è stata corretta dopo la revisione. Tre letture indipendenti BMAD hanno esaminato codice, casi limite e criteri di accettazione. Riesame positivo sul delta finale della fixture.
- Il test del contatore flotta `e2e/aog-overview-count.spec.ts:163` resta rosso in Roma e verde in UTC, come nel confronto già documentato sulle due basi precedenti. L’avviso di fermo velivolo passa in entrambe le lingue. La regressione browser generale fuori dal perimetro posta resta separata.

## Ordine suggerito per il riesame

- Campionamento numerico dell’istante assoluto. [credential-mail.service.ts:12](../../src/server/services/credential-mail.service.ts#L12)
- Pulizia del candidato prima dei lock e riserva successiva. [credential-mail-worker.ts:259](../../src/server/services/credential-mail-worker.ts#L259)
- Prenotazione della prova manuale sotto il lock esistente. [preview-mail-probe.ts:70](../../src/server/services/preview-mail-probe.ts#L70)
- Confine delle scritture SMTP e protezione del backoff. [app-settings.service.ts:264](../../src/server/services/app-settings.service.ts#L264)
- Interpretazione del marker precedente al primo heartbeat. [access-security.ts:72](../../src/server/services/access-security.ts#L72)
- Confronti con un riferimento UTC indipendente e test del limite di quindici minuti. [test-access-security.ts:99](../../scripts/test-access-security.ts#L99) · [preview-mail-probe.test.ts:255](../../src/server/services/preview-mail-probe.test.ts#L255)
