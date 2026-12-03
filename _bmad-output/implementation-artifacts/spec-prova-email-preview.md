---
title: Prova manuale della posta nella Preview protetta
type: feature
created: 2026-12-03
status: done
baseline_commit: 6cf7ed53fdd86faf80ef11b43b4e6674c93f8a68
review_loop_iteration: 0
---

# Prova manuale della posta nella Preview

<frozen-after-approval>

L'amministratore deve poter provare il template bilingue dal pulsante in Impostazioni e verificarne la ricezione nella sua Gmail. Il destinatario viene configurato solo sul server. L'invio è disponibile esclusivamente sul progetto Preview dedicato, con protezione Vercel su tutti i deployment e autorizzazione applicativa. Il clic non accetta mittente, destinatario, token o contenuto personalizzabile. Il template non contiene link. L'esito positivo indica la presa in carico da parte del provider.

Gli SMTP ordinari, il trial di accesso, il worker e gli invii automatici restano disabilitati nella demo. Il test non cambia gli account, le preferenze SMTP o il contatto club. La transazione termina prima della richiesta HTTPS. Nessun valore di configurazione personale, credenziale o risposta grezza nei log. Nessun nuovo schema o modifica al database ospitato.

</frozen-after-approval>

## Piano di implementazione

Un unico sviluppatore applica il piano alla route e al pulsante esistenti. Un contesto indipendente verifica il candidato.

1. Scrivere i test negativi e il caso admin positivo per il POST di Impostazioni. In Preview, controllare origine esatta, progetto, flag, trial chiuso, assenza di body e query, configurazione e UUID del clic. Un GET, un altro ruolo e le configurazioni incomplete non effettuano invii.
2. Aggiungere un servizio dedicato con quota globale di un tentativo ogni 15 minuti. Usare il registro di idempotenza esistente e serializzare le prenotazioni nel DB. Più istanze, sessioni o admin condividono la quota. Una richiesta già prenotata non riparte dopo un timeout o un arresto del processo. Ripresentando lo stesso clic si legge il risultato registrato. Il provider riceve una chiave di idempotenza stabile. Nessuna migrazione.
3. Costruire messaggio e singolo destinatario nel servizio e fare una sola chiamata HTTPS a Resend con scadenza e redirect disabilitati. Esiti distinguibili per accettazione, rifiuto, incertezza e attesa. Conservare entrambi i formati del template e isolare questo percorso dal worker.
4. Collegare il pulsante esistente in IT/EN, spiegare il destinatario fisso e conservare il flusso SMTP originale fuori demo. Provare dal browser locale con risposte sintetiche, ripetizioni concorrenti e casistiche di errore. Verificare preflight, test, lint, tipi e build.
5. Riesame indipendente di chiusura, trattamento di crash e timeout, duplicati e isolamento dei segreti. Pubblicazione del solo ramo demo dopo verifiche verdi. Il collaudo della ricezione Gmail richiede una successiva Preview protetta e una verifica nella casella.

## Mappa del codice

- `src/server/services/preview-mail-probe.ts` gestisce configurazione a runtime, prenotazione, invio ed esito.
- `src/app/api/v1/settings/smtp/test-email/route.ts` instrada il POST autenticato.
- `src/app/[locale]/dashboard/settings/` presenta la modalità manuale e il risultato usando i cataloghi `messages/{it,en}.json`.
- `src/server/services/preview-mail-probe.test.ts` controlla la matrice di autorizzazione, dati in uscita e anomalie del provider.

## Criteri di accettazione

- Con configurazione completa e sessione admin, un POST valido produce una sola chiamata e un esito sanitizzato.
- Funzione spenta o malformata, altro progetto o origine, campi inattesi e assenza di permesso impediscono la chiamata.
- Due clic concorrenti, due istanze e ripetizione dello stesso clic rispettano idempotenza e limite persistente.
- Con server remoto incerto non avviene alcun reinvio automatico. Inviti, login, notifiche e letture dello stato non possono usare il trasporto di prova.
- Su un ambiente ordinario il pulsante usa ancora il contatto club e le impostazioni SMTP salvate.

## Configurazione per il coordinatore

Variabili server da impostare esclusivamente nel progetto demo e nell'ambiente Preview dopo il controllo indipendente di protezione Vercel «All Deployments». L'applicazione controlla a runtime progetto, ambiente, host HTTPS immutabile e origine del POST; lo stato amministrativo della protezione Vercel si verifica sul provider prima del rollout.

| Nome | Valore o fonte |
|---|---|
| `AIRMANAGER_DEMO_MAIL_PROBE` | Esattamente `1` per abilitare la sola prova manuale. Assente per tenerla spenta. |
| `AIRMANAGER_DEMO_MAIL_TO` | Valore privato: una sola Gmail in minuscolo, esattamente quella dell'account Resend. I punti e gli eventuali suffissi vengono conservati. |
| `AIRMANAGER_DEMO_RESEND_API_KEY` | Chiave dedicata con il solo permesso di invio. Inserirla direttamente nel secret store Vercel. |
| `AIRMANAGER_DEMO_MAIL_DISABLED` | Resta `1` per la posta ordinaria. |
| `AIRMANAGER_EMAIL_TRIAL` | Resta assente o `0`. |

Per il collaudo, aprire l’URL HTTPS immutabile del singolo deployment, accedere come amministratore e selezionare **Impostazioni → Invia email di prova**. Un alias del ramo non supera il controllo di origine del POST.

Nessuna delle tre nuove variabili è necessaria per compilare. La pagina autorizzata trasmette al client soltanto la modalità. Il clic viene elaborato dal server, che crea il payload bilingue, sceglie il mittente di test e attende Resend per un massimo di cinque secondi. Ogni nuova prenotazione consuma la finestra globale di 15 minuti anche in caso di rifiuto o incertezza. La ripetizione con lo stesso identificatore restituisce l'esito registrato. Un tentativo rimasto sospeso ha esito incerto e non viene rispedito.

Il deployment corrente conserva il proprio ambiente. Per disabilitare immediatamente la chiave su tutte le Preview già create, revocarla in Resend. In seguito rimuovere la configurazione di prova e costruire una Preview con la funzione spenta. La verifica finale di consegna richiede l'osservazione del messaggio nella Gmail del titolare. Per la verifica del login usare il banco sintetico in loopback dedicato alle credenziali.

## Evidenze

Il [resoconto del collaudo](./prova-email-preview-verifica.md) riporta comandi, risultati, recuperi e limiti.

## Suggested Review Order

- Il POST autenticato seleziona il trasporto e restituisce gli esiti pubblici.
  [route.ts:6](../../src/app/api/v1/settings/smtp/test-email/route.ts#L6)

- I vincoli su progetto, ambiente, origine e configurazione delimitano la prova.
  [preview-mail-probe.ts:15](../../src/server/services/preview-mail-probe.ts#L15)

- Il lock e il registro esistente rendono la quota condivisa tra istanze.
  [preview-mail-probe.ts:62](../../src/server/services/preview-mail-probe.ts#L62)

- Il servizio costruisce un singolo invio con scadenza e destinatario fisso.
  [preview-mail-probe.ts:90](../../src/server/services/preview-mail-probe.ts#L90)

- Il pulsante genera la chiave del clic e presenta l’esito.
  [smtp-card.tsx:63](../../src/app/%5Blocale%5D/dashboard/settings/smtp-card.tsx#L63)

- La matrice esercita configurazione, autorizzazione, ripetizioni ed errori del provider.
  [preview-mail-probe.test.ts:50](../../src/server/services/preview-mail-probe.test.ts#L50)
