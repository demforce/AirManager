# Configurazione dello stage email

Lo sviluppo locale e la CI ordinaria usano i propri servizi di test. Per la build del solo stage protetto si usa `node scripts/private-demo-preflight.mjs --email-stage` prima di `npm run build`. Il controllo è offline. La configurazione Git del progetto lascia disabilitati i deployment automatici.

| Impostazione lato server | Contratto |
| --- | --- |
| `AIRMANAGER_EMAIL_STAGE_PROJECT_ID`, `AIRMANAGER_DEMO_PROJECT_ID` | Pin amministrati nella configurazione fidata della destinazione. Entrambi devono corrispondere al project ID assegnato dalla piattaforma. |
| `AIRMANAGER_DEMO_ACCESS_TRANSPORT` | Il valore esplicito `resend-staging` abilita il solo trasporto di accesso. Per un rollback deliberato indicare `0`. La build dello stage richiede una scelta esplicita. |
| `AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN` | Dominio ASCII canonico configurato per il mittente server `AirManager <no-reply@…>`. La build con trasporto attivo richiede il dominio. |
| `AIRMANAGER_DEMO_MAIL_TO`, `AIRMANAGER_DEMO_RESEND_API_KEY` | Destinatario unico e chiave del trasporto disponibili solo nella configurazione privata della Preview. |
| `AIRMANAGER_PDF_STATIONERY_JSON` | Oggetto JSON con le sole chiavi `name`, `legalName`, `address`, `contact`. Quattro righe di testo distinte, ciascuna di 1–120 caratteri, al massimo 4096 byte in totale. Lo stage richiede l'intestazione completa. In sviluppo la configurazione omessa usa il nome del campo. |
| `AIRMANAGER_DEMO_MAIL_DISABLED`, `AIRMANAGER_DEMO_NEON_HOST`, `DATABASE_URL`, `DATABASE_POOL_MAX`, `AIRMANAGER_EMAIL_STAGE_AUTH_SECRET` | Restano necessari i controlli di isolamento già previsti per SMTP, database e sessioni. Usare il ruolo applicativo ristretto. |

L'origine consentita è l'URL immutabile fornito dalla piattaforma. Gli eventuali pin URL espliciti devono coincidere. Le impostazioni richieste durante la build devono essere coerenti a runtime. Il preflight non verifica lo stato del dominio presso il provider o la protezione dell'hosting. La pubblicazione richiede il controllo distinto di destinazione Preview, protezione del progetto e corrispondenza della revisione con i test.

Il preflight e la build non avviano il seed, invii o job pianificati. Per provare il contratto di configurazione con sole fixture eseguire `node --test scripts/private-demo-preflight.test.mjs`.
