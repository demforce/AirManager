# Verifica della prova email manuale in Preview

Base `6cf7ed53fdd86faf80ef11b43b4e6674c93f8a68`. Il collaudo usa il pulsante esistente in Impostazioni e la route autenticata `POST /api/v1/settings/smtp/test-email`. Il banco locale usa Node 22.23.5, npm 10.9.9, Chromium 156 e PostgreSQL 16.16 con le 73 migrazioni del progetto e utenti sintetici.

## Prove dal punto di vista dell’amministratore

Il server applicativo di Next.js gira su HTTPS locale. Il browser risolve l’host Preview sintetico su loopback. Un doppio del provider intercetta l’esatto endpoint HTTPS di Resend e controlla il payload. Due processi dell’applicazione condividono lo stesso database. Un terzo usa lo stesso build con la funzione spenta.

| Prova | Osservazione |
|---|---|
| Sessione anonima e sessione pilota | Il POST restituisce rispettivamente 401 e 403. Nessun invio. |
| Clic admin dalla scheda italiana | Il provider simulato riceve un messaggio bilingue con HTML e testo, un solo destinatario, nessun link e una chiave di idempotenza. L’interfaccia mostra la presa in carico. |
| Ripetizione dello stesso clic sulla seconda istanza | Stesso esito salvato, nessun secondo invio. Una prenotazione rimasta sospesa dopo un arresto simulato restituisce esito incerto. |
| Due clic distinti e simultanei su istanze diverse | HTTP 200 e 429, un solo invio. Un nuovo clic nella stessa finestra continua a ricevere 429. |
| Scadenza dei cinque secondi e rifiuto esplicito | La scheda inglese distingue esito incerto e rifiuto. La ripetizione dopo il timeout non contatta il provider. |
| Compatibilità del browser | Se l’UUID del clic non è disponibile il pulsante mostra l’indisponibilità, resta utilizzabile e non parte alcun POST. |
| Modalità spenta | Il pulsante è disabilitato. Anche il POST diretto di un amministratore restituisce 403, con zero invii. |

La prova con modalità attiva ha prodotto quattro richieste simulate, previste dai quattro casi di invio. La tabella della coda credenziali e lo stato del canale SMTP sono rimasti invariati. Il worker sulla configurazione demo sintetica con la prova manuale attiva ha rifiutato l’elaborazione. Comando `tsx scripts/mail-worker.ts --once`, exit atteso 1, messaggio `credential-mail: cycle unavailable`.

## Test-first e revisione

- Sulla base originale, la prima matrice della route ha dato 49 fallimenti e un successo, exit 1. Nel browser il vecchio pulsante non generava l’identificatore del clic, exit 1.
- Il riesame indipendente con le skill di progetto `bmad-review-adversarial-general` e `bmad-review-edge-case-hunter` ha portato due correzioni funzionali. L’errore locale del template ora precede la prenotazione. Il browser gestisce la mancata generazione dell’UUID prima di impostare lo stato di invio. Entrambi i revisori hanno approvato il candidato corretto. Lo storico SMTP è identificato nella scheda e la guida specifica l’host immutabile.
- Prova rossa del template: `vitest run src/server/services/preview-mail-probe.test.ts -t 'local template'`, exit 1, `expected 500 to be 403`. La nuova regressione verifica il successivo successo dello stesso clic a template ripristinato.
- Prova rossa in Chromium prima della correzione UUID: clic con API del browser indisponibile, exit 1, `Timeout 2500ms exceeded` in attesa del feedback.
- Nel primo allestimento del banco, `tar -x` ha dato exit 2 perché il filesystem temporaneo apparteneva a un’altra sessione. Installazione e collaudo sono proseguiti nella medesima sessione. Per il seed, `prisma db seed` ha dato exit 1, `spawn tsx ENOENT`; l’esecuzione locale di `node_modules/.bin/tsx prisma/seed.ts` ha completato il seed.
- Nel banco separato del test mirato, il runner iniziale non aveva l’alias SMTP del lock (exit 1), poi mancavano il binario Vitest (exit 127) e le variabili sintetiche richieste all’importazione (exit 1). Una disconnessione del runner non ha prodotto un exit code. Dopo il ripristino, quattro file mirati hanno superato tutti i 143 test, inclusi i 59 del servizio.

## Gate sul candidato finale

| Comando o prova | Esito |
|---|---|
| `npm ci --strict-peer-deps --prefer-offline --fetch-retries=0` | Exit 0. Installazione pulita del lock su Node 22, con generazione del client Prisma. |
| `npm run lint` | Exit 0, nessun errore e 301 avvisi. |
| `npm run typecheck` | Exit 0. |
| `npm run test:quiet` | Exit 0, 2.489 test superati in 100 file. |
| `node --test scripts/private-demo-preflight.test.mjs scripts/private-demo-run.test.mjs` | Exit 0, 56 controlli superati, zero saltati. |
| `node scripts/private-demo-preflight.mjs` e `npm run build` | Exit 0, build Next.js 16.4.6 con configurazione sintetica senza le tre nuove variabili. Lo stesso build è stato avviato con la funzione attiva e spenta. |
| Chromium dalla pagina di login a Impostazioni, su tre processi Next.js | Exit 0. Modalità attiva, spenta e API UUID indisponibile, senza ripetizioni o casi saltati. |

Gli 11 file di codice, cataloghi e test usati dal banco corrispondevano byte per byte al candidato. Entrambe le review finali riguardano il medesimo diff applicativo.

## Limiti operativi

Il collaudo esercita l’applicazione e il database reali del banco locale. Disponibilità del progetto Resend, validità della chiave privata, protezione «All Deployments» del progetto ospitato e ricezione in Gmail richiedono il successivo collaudo coordinato della Preview. Un esito di accettazione descrive la risposta del provider. Nessuna Preview è stata distribuita per questa verifica. Le due suite E2E generali normal/trial di main e dev non sono state eseguite per questa modifica dedicata al ramo demo.
