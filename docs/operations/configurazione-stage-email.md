# Configurazione dello stage email

Lo sviluppo locale e la CI ordinaria usano i propri servizi di test. Per la nuova build Git dello stage protetto, `vercel.json` esegue `node scripts/private-demo-preflight.mjs --email-stage --github-develop` prima di `npm run build`. Il controllo offline richiede la Preview del ramo `develop` del repository GitHub originale. Il controllo manuale senza `--github-develop` rimane disponibile separatamente. Una nuova build di questa revisione senza metadati Git viene rifiutata.

Prima di collegare Git, bloccare le build sul progetto, verificare la protezione di tutti i deployment e dei fork, limitare le variabili a Preview del solo `develop` e allineare Node a 22.x come in CI. Tenere il trasporto in pausa durante il collaudo. Verificare chi può scrivere nel repository. Un altro ramo può avere un file di configurazione diverso e sostituire il comando di esclusione impostato nel progetto. Il controllo di build avviene dopo l’installazione delle dipendenze.

Aprire il filtro di progetto soltanto alla provenienza autorizzata. Una PR associata a un push del ramo originale può avere un numero anche in assenza di un evento di fork. Verificare a parte le PR ammesse nel filtro di progetto. CI e build procedono in parallelo. Verificare che SHA, origine immutabile e target Preview corrispondano alla revisione attesa prima di usare il risultato.

| Impostazione lato server | Contratto |
| --- | --- |
| `AIRMANAGER_EMAIL_STAGE_PROJECT_ID`, `AIRMANAGER_DEMO_PROJECT_ID` | Pin amministrati nella configurazione fidata della destinazione. Entrambi devono corrispondere al project ID assegnato dalla piattaforma. |
| `AIRMANAGER_DEMO_ACCESS_TRANSPORT` | Il valore esplicito `resend-staging` abilita il solo trasporto di accesso. Per un rollback deliberato indicare `0`. La build dello stage richiede una scelta esplicita. |
| `AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN` | Dominio ASCII canonico configurato per il mittente server `AirManager <no-reply@…>`. La build con trasporto attivo richiede il dominio. |
| `AIRMANAGER_DEMO_MAIL_TO`, `AIRMANAGER_DEMO_RESEND_API_KEY` | Destinatario unico e chiave del trasporto disponibili solo nella configurazione privata della Preview. |
| `AIRMANAGER_PDF_STATIONERY_JSON` | Oggetto JSON con le sole chiavi `name`, `legalName`, `address`, `contact`. Quattro righe di testo distinte, ciascuna di 1–120 caratteri, al massimo 4096 byte in totale. Lo stage richiede l'intestazione completa. In sviluppo la configurazione omessa usa il nome del campo. |
| `AIRMANAGER_DEMO_MAIL_DISABLED`, `AIRMANAGER_DEMO_NEON_HOST`, `DATABASE_URL`, `DATABASE_POOL_MAX`, `AIRMANAGER_EMAIL_STAGE_AUTH_SECRET` | Restano necessari i controlli di isolamento già previsti per SMTP, database e sessioni. Usare il ruolo applicativo ristretto. |

L'origine consentita è l'URL immutabile fornito dalla piattaforma. Lasciare che venga calcolata da `VERCEL_URL` ad ogni build. L'alias mobile del ramo è rifiutato. Gli eventuali pin URL espliciti devono coincidere. Le impostazioni richieste durante la build devono essere coerenti a runtime. Il preflight non verifica lo stato del dominio presso il provider o la protezione dell'hosting.

Il preflight e la build non avviano il seed, invii o job pianificati. Per provare il contratto di configurazione con sole fixture eseguire `node --test scripts/private-demo-preflight.test.mjs`.
