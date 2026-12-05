# AirManager · Due tribunali e dieci correzioni

Base `eb4c74800c754e77069152a97c169ec6df4017ea`. Candidato applicativo `890ce1b5a8a7cf4fe625e299932d6210d908e016`, albero `b539b756926433300b0c7108a53bd5293693557f`. Ramo locale `tribunali/eb4c-integrato`.

Ventiquattro revisori distinti hanno consegnato una scheda ciascuno. Per ogni tribunale, tre giudici indipendenti hanno valutato dodici schede anonimizzate. Gravità pesa 35%, frequenza stimata 20%, accessibilità o possibilità di recupero 20%, certezza 25%. La somma dei tre voti dà un massimo di 300. Le dieci correzioni sono affidate a dieci sviluppatori diversi in worktree separati.

| Story | Scheda · voto /300 | Comportamento verificato | Regressione permanente |
|---|---:|---|---|
| FB1 | B02 · 270 | Una rettifica da una vecchia scheda riceve 409. Restano durata, cicli e addebito salvati; dopo la rilettura la seconda rettifica riesce. | `e2e/flight-delete-update.spec.ts` |
| FB2 | B05 · 236.25 | Un invito pendente non conta come sostituto dell’ultimo amministratore. Il passaggio di consegne è serializzato; quando i link sono sospesi deve rimanere un amministratore con accesso utilizzabile. | `src/server/services/users.service.test.ts` |
| FB3 | B03 · 228.75 | Due attribuzioni concorrenti di un movimento senza metodo producono un successo e un conflitto. Resta salvato il solo metodo vincente. | `src/server/services/cash.service.test.ts` |
| FB4 | B08 · 213.75 | La creazione e l’approvazione ricontrollano l’istruttore sotto il lock sulla persona. Con istruttore archiviato la lezione resta in attesa e può essere annullata. | `src/server/services/bookings.service.test.ts` |
| FB5 | B01 · 197.5 | Uno spostamento in uno slot futuro richiede un titolare ancora idoneo. Un rifiuto conserva aereo, orario e stato; la nota e l’annullamento restano disponibili. | `src/server/services/bookings.service.test.ts` |
| FU1 | U10 · 258.75 | Nelle Statistiche l’utente apre da tastiera una tabella accessibile con mese, ricavi e ore delle stesse serie dei grafici in IT/EN, compresi gli zeri. | `e2e/reports.spec.ts` |
| FU2 | U12 · 253.75 | Il Registro voli e la Panoramica descrivono l’addebito effettivamente selezionato in IT/EN, anche nella descrizione accessibile dello switch. | `e2e/flight-no-charge.spec.ts` |
| FU3 | U08 · 243.75 | La ricerca Piloti conserva il cursore mentre arrivano i risultati, rispetta Tab e cronologia, e disarma le azioni riferite a una vecchia lista o utenza. | `e2e/people-management.spec.ts` |
| FU4 | U04 · 228.75 | Indietro e Avanti in Scadenze ripristinano insieme URL, categoria, ricerca e risultati; il filtro successivo usa la categoria mostrata. Su mobile la bozza conserva applica e annulla. | `e2e/expiries-registry.spec.ts` |
| FU5 | U06 · 220 | Contabilità segnala le date invertite e conserva l’ultimo intervallo valido per righe ed export. Un vecchio segnalibro già invalido sospende registro ed export fino alla correzione. | `e2e/billing.spec.ts` |

## Verifica integrata

Database PostgreSQL 16 usa-e-getta, applicazione Next compilata e Chromium su loopback. Il banco browser completo usa account sintetici, una casella Mailpit senza inoltro e un database dedicato per ogni modalità. La proprietà del socket, la directory del processo Next e gli hash dei file modificati identificano l’albero servito.

### Controlli del repository

```
PASS  lint (41s)
PASS  typecheck (39s)
PASS  test (19s)
PASS  build (12s)
 Test Files  101 passed (101)
      Tests  2516 passed (2516)
```

### Browser con prova email attiva

```
Running 17 tests using 1 worker
  17 passed (2.4m)
```

### Browser in modalità ordinaria

```
Running 747 tests using 3 workers
  1 flaky
  12 skipped
  734 passed (27.3m)
  1) [chromium] › e2e/navigation-feedback.spec.ts:6:5 › 18.3b: a tab shows pending before destination content
```

## Giuria e revisione

Gli altri quattordici casi e le motivazioni di voto sono nel verbale completo. B07 e B11 descrivono lo stesso problema di ordinamento degli omonimi, sotto la soglia di selezione. B04 ha isolato nel banco precedente un problema della fixture giorno/fuso della flotta. Nessuno dei dieci fix modifica le regole di disponibilità flotta.

Le skill applicate sono `bmad-quick-dev` e `bmad-code-review` del progetto. Il riesame indipendente ha usato le tre letture Blind Hunter, Edge Case Hunter e Acceptance Auditor. Lavoro e prove restano locali. Dispositivi mobili fisici, screen reader vocali e prestazioni su traffico reale sono fuori dalla misurazione.

## Che cosa ha cambiato il riesame

- L’approvazione e la creazione di una lezione rileggono lo stato di archiviazione dalla riga dell’istruttore già bloccata. PostgreSQL ha osservato le tre normali operazioni attendere prima di restituire 409, 403 e 409. La lezione pendente resta annullabile.
- Durante il passaggio di consegne, un successore che può entrare solo via email viene considerato in base alla pausa applicativa esplicita dei link. Se il successore dispone di una password utilizzabile, il passaggio riesce anche a canale sospeso. Il controllo non interroga SMTP.
- Ricerca Piloti disarma le conferme desktop e chiude la scheda mobile quando cambia il contesto. Tornare allo stesso elenco con Indietro ripristina la selezione di ricerca senza riportare in primo piano un’azione riferita a una vecchia utenza.
- Un vecchio segnalibro di Contabilità con date invertite conserva i campi e gli aggregati indipendenti dal periodo. Davanti alla coppia invalida l’utente vede cosa correggere; registro ed export diventano disponibili al primo periodo valido.

## Prove ripetute e limiti

I primi replay integrati hanno individuato due errori nei test. Nel Registro voli la prima rettifica cambia anche il saldo risultante e la descrizione del movimento. Il test ora acquisisce il movimento dopo quella rettifica, verifica ID e importo di 60 €, e controlla che i successivi conflitti lo lascino identico. In Statistiche, in un replay, Invio è stato ricevuto dal corpo della pagina durante il caricamento. La regressione verifica ora il focus sulla voce «Dati mensili» dopo la navigazione con Tab. A 320 px si attraversa anche il riquadro KPI scorrevole. Il replay è passato tre volte in italiano e inglese. In una prova separata tutte le celle dei dodici mesi rientravano nella tabella a 320 px in entrambe le lingue.

Il primo giro dei cinque casi PostgreSQL e dei replay mirati usava il build di `05e9e2f`. Il confronto Git con `890ce1b` contiene due soli file Playwright modificati. Entrambe le suite complete del collaudo finale identificano il server avviato dalla directory del candidato, il PID proprietario della porta e gli hash Git dei 36 file della modifica. Il banco backend riserva un database usa-e-getta a ogni scenario. Il banco CI rigenera il database usa-e-getta dalla stessa fixture prima di ciascuna modalità browser.

La protezione del Registro contro una scheda già obsoleta richiede che il client trasmetta la versione del volo. Il form la invia anche quando si conferma una deroga. I client precedenti mantengono il contratto esistente. Lo spostamento di prenotazione ricontrolla il titolare; una futura regola per l’istruttore di una lezione già approvata da spostare richiede una decisione distinta. Per la disattivazione di un profilo, il test FB5 verifica la rilettura prima della scrittura. La disattivazione del profilo figlio e il lock sulla persona non costituiscono un unico lock sul profilo fino al commit.

Il banco ha usato worktree e build isolati. Per liberare spazio sono state deduplicate due copie di una pagina di cache Turbopack con identico SHA-256 in precedenti banchi usa-e-getta. I commit, i sorgenti e il WIP preesistente sono stati conservati.

## Retry e casi esclusi

La modalità ordinaria ha eseguito 747 casi in 27,3 minuti: 734 passati al primo tentativo, uno passato al retry, dodici saltati e zero fallimenti finali (exit 0). Nove casi di cambio email, riattivazione, accesso e cambio password richiedono il trial e sono passati nella sessione con trial acceso, 17/17 in 2,4 minuti, exit 0. Tre verifiche METAR dipendono dal servizio esterno e sono rimaste senza esito nel banco confinato al loopback (mobile-metar.spec.ts, righe 61, 167 e 208). I due casi del contatore flotta/AOG sono passati al primo tentativo con orologio controllato.

Il primo tentativo di `e2e/navigation-feedback.spec.ts:6`, a 375 px, rete rallentata e CPU 4×, ha misurato 23,8 ms fino al marker e ha rilevato un passaggio senza contenuto visibile (atteso `gap=false`, ottenuto `true`, riga 139). Il retry ha misurato 16,4 ms e non ha rilevato quel passaggio. Una seconda esecuzione isolata di tutto il file con un worker e zero retry ha dato 4/4 in 19,8 s, marker a 17,4 ms. Il primo esito resta registrato; la causa dell’intermittenza non è stata isolata.

Comandi sul candidato sintetico: `npm ci --offline --strict-peer-deps --no-audit --no-fund`, `npm run gates`, `playwright test --grep @email-trial --no-deps --workers=1`, `playwright test --workers=3`, `playwright test e2e/navigation-feedback.spec.ts --no-deps --workers=1 --retries=0`. Tutti hanno restituito exit 0. I 2.516 test unitari sono distribuiti su 101 file. Le evidenze dei primi esiti rossi, compresi i timeout di compilazione nei worktree di sviluppo, sono nelle schede delle singole correzioni. Nel primo ingresso dati mensili il focus non era ancora sul controllo: il replay ha rilevato il tasto su BODY. La verifica finale usa il percorso tastiera effettivo, incluse le due pressioni di Tab necessarie su telefono. Il guard del banco ha mantenuto tutte le spedizioni sintetiche su loopback.
