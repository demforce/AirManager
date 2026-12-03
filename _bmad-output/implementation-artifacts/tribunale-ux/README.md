# Tribunale UX di AirManager

Dodici tester distinti hanno effettuato interazioni in Chromium. Tre giurati diversi dai tester hanno ricevuto lo stesso fascicolo con identificativi anonimi, senza accesso alle altre schede prima del voto. Le tre schede includono gli stessi tre casi nei primi tre posti.

**Base verificata** — `demo/preview-chiusa` a `c4be55b65f880f3114f6af6e78bd5de0ee184b0a`. Banco locale con PostgreSQL 16, utenti e dati sintetici e rete applicativa limitata al loopback. La Preview ospitata, la posta e il rollout sono rimasti fuori dal collaudo.

## Verdetto

| Posizione | Problema | Punteggi J1 / J2 / J3 | Mediana /24 |
|---:|---|---|---:|
| 1 | Lo stesso volo mostra 10:00–11:35 nel dettaglio mobile. Dal desktop il pilota vede soltanto la durata; l’admin deve aprire Modifica. | 18 / 20 / 18 | 18 |
| 2 | La lista desktop delle prenotazioni presenta sei colonne visive. Nell’albero di accessibilità iniziale non si trovano intestazioni, righe o celle; inizio e fine sono difficili da associare alla persona. | 18 / 18 / 18 | 18 |
| 3 | Per gli stessi versamenti, a 1280 px «Rettifica» è disponibile ma il titolare ha larghezza zero. A 1440 px il nome è visibile. Nessun saldo modificato. | 17 / 19 / 17 | 17 |

L’ordine fra orari del volo e tabella accessibile è stato deciso dalla somma dei punteggi, 56 contro 54, dopo pari mediana e tre presenze su tre. La frequenza è una stima dei giurati, non una misurazione su utenti umani. Le segnalazioni T04/T10 riguardano lo stesso segnaposto da due ruoli e non cambiano la terna.

## Dodici riscontri dal browser

| Tester | Scenario | Critica verificata | Mediana /24 |
|---|---|---|---:|
| T01 | Admin · 1366×768 | Il conteggio delle due prenotazioni in attesa sulla Panoramica non porta alle due richieste. «Approva» compare dopo quattro righe di altri stati. | 8 |
| T02 | Pilota · 1366×900 | Dopo aver scelto giorno e velivolo dal calendario, «Nuova prenotazione» apre con velivolo, inizio e fine vuoti; l’occupazione da consultare viene coperta dal pannello. | 11 |
| T03 | Istruttore · 1440×900 | La lista desktop delle prenotazioni presenta sei colonne visive. Nell’albero di accessibilità iniziale non si trovano intestazioni, righe o celle; inizio e fine sono difficili da associare alla persona. | 18 |
| T04 | Allievo · 390×844 | La scheda personale indica «Disponibile prossimamente» per le prenotazioni. Pianificazione offre già l’elenco e lo stato vuoto. | 10 |
| T05 | Admin · 1366×900 | Il filtro per istruttore nasconde un’occupazione del velivolo sulla timeline mentre rimane l’indicazione «Disponibile». La prenotazione è ancora presente nell’elenco. Non è stato tentato un doppio inserimento. | 15 |
| T06 | Admin e pilota · 1366×900 e 390×844 | Lo stesso volo mostra 10:00–11:35 nel dettaglio mobile. Dal desktop il pilota vede soltanto la durata; l’admin deve aprire Modifica. | 18 |
| T07 | Admin · 390×844 | Due aerei «Disponibili» mostrano «Stato attuale: —» aprendo «Metti fuori servizio». Annullamento e ritorno del focus funzionano. | 11 |
| T08 | Admin · 1280×800 | Il riepilogo indica zero scadenze entro sette giorni. Il filtro «≤ 7 gg» mostra anche cinque arretrati. La differenza di significato non è spiegata. PDF scaricato dal menu, dove è disponibile anche Excel. | 11 |
| T09 | Admin · 1280×800 e 1440×900 | Per gli stessi versamenti, a 1280 px «Rettifica» è disponibile ma il titolare ha larghezza zero. A 1440 px il nome è visibile. Nessun saldo modificato. | 17 |
| T10 | Pilota · 1100×740 | Panoramica e Pianificazione mostrano una prenotazione approvata; nella scheda del pilota il segnaposto «Disponibile prossimamente» non la mostra né conduce ad essa. | 14 |
| T11 | Pilota · 320 e 390 px | Nel pannello Profilo il focus Tab alterna lingua ed Esci. Manca una chiusura visibile che mantenga la sessione. Escape e Indietro riportano il focus correttamente. | 16 |
| T12 | Admin · 1280×850 | L’elenco persone mostra «Ruolo —» per un account admin attivo. La scheda espone solo profili operativi; per leggere il ruolo di accesso occorre entrare in Modifica → Accesso. | 12 |

## Correzioni verificate

- [Registro voli desktop](01-orari-registro-desktop.md)
- [Semantica delle prenotazioni](02-semantica-tabella-prenotazioni.md)
- [Titolare del movimento](03-titolare-movimenti-compatto.md)

Le tre prove di accettazione sullo stesso insieme di dati sono passate da tre fallimenti a tre successi. Il banco Chromium ha verificato l’albero accessibile, la sola lettura del pilota e la geometria a 390, 768, 1024, 1280 e 1440 px.

## Schede indipendenti e graduatoria

I quattro valori per ciascuna scheda indicano impatto, frequenza stimata, barriera di accessibilità e difficoltà di recupero. Il totale è 3I + 2F + 2A + R.

| Ordine | Osservazione | Tester | Giuria 1 | Giuria 2 | Giuria 3 | Mediana /24 | Presenze in top 3 |
|---:|---|---|---:|---:|---:|---:|---:|
| 1 | C12 | T06 | 18 | 20 | 18 | 18 | 3 |
| 2 | C07 | T03 | 18 | 18 | 18 | 18 | 3 |
| 3 | C08 | T09 | 17 | 19 | 17 | 17 | 3 |
| 4 | C11 | T11 | 16 | 17 | 16 | 16 | 0 |
| 5 | C09 | T05 | 15 | 15 | 12 | 15 | 0 |
| 6 | C01 | T10 | 11 | 14 | 14 | 14 | 0 |
| 7 | C04 | T12 | 12 | 12 | 12 | 12 | 0 |
| 8 | C05 | T02 | 11 | 13 | 11 | 11 | 0 |
| 9 | C06 | T08 | 11 | 13 | 11 | 11 | 0 |
| 10 | C03 | T07 | 11 | 11 | 11 | 11 | 0 |
| 11 | C02 | T04 | 10 | 10 | 10 | 10 | 0 |
| 12 | C10 | T01 | 8 | 10 | 8 | 8 | 0 |

### Giurato 1

Scelte in ordine: C12, C07, C08.

| Caso | I | F | A | R | Totale /24 | Motivazione |
|---|---:|---:|---:|---:|---:|---|
| C01 | 1 | 3 | 0 | 2 | 11 | La scheda promette le prenotazioni ma lascia un segnaposto. La prenotazione confermata è visibile in altre due viste che il pilota deve trovare. Frequenza stimata per chi consulta questa sezione. |
| C02 | 1 | 3 | 0 | 1 | 10 | Lo stesso segnaposto impedisce di distinguere l'assenza di lezioni da una funzionalità futura. Pianificazione nella barra inferiore risponde in un tocco. È lo stesso ostacolo di C01. |
| C03 | 2 | 2 | 0 | 1 | 11 | Due velivoli disponibili mostrano un trattino nel modulo di fermo. Annulla permette di ricontrollare lo stato, con un passaggio in più. Non ci sono prove su aeromobili già fermi. |
| C04 | 2 | 2 | 0 | 2 | 12 | Il trattino nella colonna Ruolo e i tre profili inattivi possono celare un accesso amministrativo alla consultazione. Si trova la risposta entrando in modifica. La distinzione tra profili e account è legittima. |
| C05 | 2 | 2 | 0 | 1 | 11 | Il form richiede di reinserire velivolo e giorno, mentre copre parte della timeline. La ripetizione è osservata e può causare una scelta errata. La prova non ha inviato la prenotazione. |
| C06 | 2 | 2 | 0 | 1 | 11 | Per preparare l'elenco settimanale, il confronto tra zero nel riepilogo e cinque righe nel filtro obbliga a controllarne gli stati. Tutte indicano Scaduta. L'evidenza riguarda il significato delle etichette. |
| C07 | 2 | 3 | 2 | 2 | 18 | L'albero accessibile perde le relazioni fra intestazioni e sei appuntamenti. Restano i dati in lettura lineare, ma chi usa navigazione strutturata deve ricostruire gli abbinamenti per ogni confronto. Nessuna prova audio. |
| C08 | 3 | 3 | 0 | 2 | 17 | Alla larghezza di un portatile il registro impedisce di riconoscere il titolare di un versamento dalla riga, pur offrendo Rettifica. Il filtro richiede già un nome e allargare la finestra funziona solo avendo spazio. Nessun danno contabile osservato. |
| C09 | 3 | 2 | 0 | 2 | 15 | Il blocco delle 15 scompare sotto il filtro istruttore, mentre la prenotazione resta approvata sotto. La scritta Disponibile è presente anche prima del filtro: è l'aspetto dello slot vuoto a suggerire una disponibilità errata. Occorre incrociare le viste o azzerare il filtro. Frequenza stimata per il caso di occupazione non corrispondente. Non è dimostrata una doppia prenotazione. |
| C10 | 1 | 2 | 0 | 1 | 8 | Il conteggio statico lascia l'admin a cercare le due richieste fra prenotazioni già decise. È sufficiente scorrere. Il totale e i comandi sulle singole righe funzionano. |
| C11 | 2 | 2 | 2 | 2 | 16 | Il ciclo Tab del pannello mobile offre due sole azioni. L'unica che suggerisce un'uscita termina la sessione. Escape e Indietro funzionano e ripristinano il focus, ma non sono proposti fra i comandi del pannello. Il fraintendimento è plausibile, non ne è nota la frequenza. |
| C12 | 3 | 3 | 0 | 3 | 18 | Il pilota in sola lettura non ha un comando per consultare gli orari del proprio volo nel registro desktop. La stessa sessione li mostra in dettaglio sul telefono. Per l'admin è necessario entrare in modifica. Per il pilota nessun recupero visibile nel flusso desktop. |

### Giurato 2

Scelte in ordine: C12, C08, C07.

| Caso | I | F | A | R | Totale /24 | Motivazione |
|---|---:|---:|---:|---:|---:|---|
| C01 | 2 | 3 | 0 | 2 | 14 | Il pilota ha un appuntamento approvato domani, ma dalla scheda personale manca perfino un rimando. Panoramica e Pianificazione consentono di ritrovarlo se se ne conosce il percorso. Stimo sistematico il vicolo cieco dentro questa sezione. |
| C02 | 1 | 3 | 0 | 1 | 10 | Nella scheda dell’allievo il segnaposto impedisce anche di distinguere un elenco vuoto da una funzione futura. La barra inferiore offre Pianificazione in un tocco. La fixture dimostra solo il caso senza lezione futura. Lo stesso problema di C01 emerge su un altro ruolo. |
| C03 | 2 | 2 | 0 | 1 | 11 | Per due aerei disponibili la finestra di fermo mostra un trattino al posto dello stato verificato nella scheda. Per controllarlo basta annullare. La prova riguarda il solo stato disponibile e nessun fermo è stato salvato. |
| C04 | 2 | 2 | 0 | 2 | 12 | La riga con Ruolo vuoto e la scheda senza profili operativi appartengono a un amministratore attivo. Il ruolo di accesso si scopre nella sezione Accesso del modulo di modifica. Il rischio comprovabile riguarda la lettura delle informazioni sui permessi. |
| C05 | 2 | 2 | 1 | 1 | 13 | Il pilota deve riscegliere il velivolo già filtrato e riportare il giorno su due campi mentre il modulo nasconde l’orario occupato. Il sovraccarico di memoria è visibile. Data o aereo inseriti erroneamente restano conseguenze ipotetiche. |
| C06 | 2 | 2 | 1 | 1 | 13 | Cinque scadenze arretrate appaiono sotto il filtro ≤ 7 gg a fronte del conteggio zero. Per preparare l’elenco futuro l’amministratore deve leggere stati e date delle righe. La diversa inclusione è compatibile con due regole deliberate. Il download non dimostra errori nel PDF. |
| C07 | 2 | 3 | 2 | 2 | 18 | Sul prospetto delle sei prenotazioni manca nell’albero accessibile l’associazione visibile fra persona e due colonne orarie. Occorre ricostruire ogni riga dall’ordine delle parole. È una barriera marcata per la consultazione non visiva; la prova documenta il browser, senza sessione con un lettore di schermo. |
| C08 | 3 | 3 | 1 | 2 | 19 | A 1280 px la riga di un incasso consente Rettifica ma non permette di rispondere a chi ha versato 500 euro. Cercare per persona presuppone di sapere la risposta. Allargare la finestra rende visibile il nome. Lo stimerei sistematico alla larghezza osservata. Nessuna rettifica sbagliata è stata eseguita. |
| C09 | 3 | 2 | 0 | 2 | 15 | Applicando il filtro istruttore scompare il blocco delle 15 pur restando approvata la prenotazione dello stesso velivolo. La griglia vuota con la scritta Disponibile può orientare male la scelta dell’orario. L’evidenza riguarda la lettura del calendario; occorre incrociare l’elenco o togliere il filtro. Frequenza stimata per l’uso dei filtri combinati. |
| C10 | 1 | 2 | 1 | 1 | 10 | Il conteggio delle due richieste pendenti non conduce alle azioni. A 768 px d’altezza la prima resta sotto la piega dopo quattro righe già decise. Scorrendo l’elenco si ritrovano entrambe; l’ostacolo cresce con il numero di righe da esaminare. |
| C11 | 2 | 3 | 2 | 1 | 17 | Chi percorre il pannello mobile con Tab incontra solo il cambio lingua e il logout, che in prova ha terminato la sessione. Escape e Indietro hanno chiuso correttamente il pannello. Manca un comando di chiusura individuabile nel ciclo di focus a entrambe le larghezze provate. |
| C12 | 3 | 3 | 1 | 3 | 20 | Il pilota in sola lettura vede la durata ma sul desktop non può raggiungere gli orari del proprio volo dalla riga. Riducendo la stessa pagina a 390 px legge 10:00–11:35. Un amministratore ha il ripiego di entrare in modifica. Cambiare larghezza non è un recupero suggerito dall’interfaccia. |

### Giurato 3

Scelte in ordine: C12, C07, C08.

| Caso | I | F | A | R | Totale /24 | Motivazione |
|---|---:|---:|---:|---:|---:|---|
| C01 | 2 | 3 | 0 | 2 | 14 | Il pilota ha una prenotazione confermata per domani. La sua scheda promette l’elenco ma mostra un segnaposto senza collegamento. Il recupero richiede di conoscere Pianificazione o Panoramica. La stima di frequenza riguarda la consultazione di quella sezione. |
| C02 | 1 | 3 | 0 | 1 | 10 | Sulla scheda dell’allievo il segnaposto tace anche quando Pianificazione può confermare che non ci sono lezioni. La destinazione è sempre disponibile nella barra inferiore. Con questa utenza non si è osservata una lezione nascosta. È la stessa lacuna di C01. |
| C03 | 2 | 2 | 0 | 1 | 11 | Nel passaggio operativo due aerei disponibili avevano un trattino come stato attuale. Si può annullare e ricontrollare il dettaglio. La prova non riguarda un fermo già in atto. |
| C04 | 2 | 2 | 0 | 2 | 12 | L’elenco mostra un trattino sotto Ruolo per una persona amministratrice. La separazione fra profilo operativo e ruolo dell’account è sensata, ma l’informazione sui permessi si trova solo cercando Accesso in Modifica. Un errore di attribuzione non è stato osservato. |
| C05 | 2 | 2 | 0 | 1 | 11 | Il pilota deve reinserire velivolo e giorno dopo averli scelti in Pianificazione. La richiesta di compilazione è chiara, mentre l’occupazione appena consultata rimane coperta. È plausibile ricopiare male il giorno, senza evidenza di prenotazione errata. |
| C06 | 2 | 2 | 0 | 1 | 11 | Per preparare l’estratto settimanale l’admin deve spiegarsi come possano coesistere zero imminenti e cinque risultati. Lo stato Scaduta su ogni riga chiarisce il caso. La prova riguarda le etichette, non una discrepanza del PDF. |
| C07 | 2 | 3 | 2 | 2 | 18 | Nell’elenco a sei colonne la navigazione assistita perde l’associazione fra persona, inizio e fine a ogni riga. Il contenuto resta raggiungibile in sequenza, ma chi non vede le colonne deve ricostruire gli appuntamenti a memoria. L’albero Chromium documenta la barriera; manca la prova con lettore vocale. |
| C08 | 3 | 3 | 0 | 2 | 17 | A 1280 px mancano i titolari di entrambe le ricariche proprio accanto a Rettifica. Chi parte dalla sola somma non può risalire direttamente alla persona dal registro. Il confronto sullo stesso movimento a 1440 px dimostra il problema. La possibilità di una rettifica sbagliata non è stata messa alla prova. |
| C09 | 2 | 2 | 0 | 2 | 12 | Con lo stesso aereo e la stessa giornata il filtro istruttore nasconde dalla griglia l’occupazione delle 15. Disponibile è accanto all’aereo e la prenotazione è ancora visibile sotto. Si rischia una proposta sbagliata, ma non è dimostrato alcun errore del controllo di sovrapposizione. |
| C10 | 1 | 2 | 0 | 1 | 8 | Il conteggio segnala due richieste, ma chi cerca Approva deve scorrere manualmente oltre prenotazioni già decise. Numero e azioni sono corretti e nella stessa schermata. La frequenza dipende dal numero e dall’ordine delle richieste. |
| C11 | 2 | 2 | 2 | 2 | 16 | Il ciclo di Tab del pannello Profilo offre solo Cambia lingua ed Esci. La seconda azione ha chiuso la sessione. Per mantenere l’accesso chi dipende dai controlli a fuoco deve conoscere Escape o usare Indietro. Entrambi i recuperi sono stati provati; la frequenza del fraintendimento è stimata. |
| C12 | 3 | 3 | 0 | 3 | 18 | Il pilota in sola lettura non ha alcuna azione nella riga desktop che permetta di leggere decollo e atterraggio. Il dettaglio mobile del medesimo volo mostra entrambi gli orari allo stesso pilota. L’admin può recuperarli entrando in modifica. Il blocco riguarda il percorso desktop di consultazione. |

## Esito tecnico

Node 22.23.5 e PostgreSQL 16.16. Lint (301 avvisi, nessun errore), tipi, build e preflight superati; 2.489 test unitari e 56 verifiche della demo superati. Cinque regressioni browser mirate sul candidato finale, zero skip. Controllo mobile supplementare: quattro successi e un fallimento riprodotto a cavallo di mezzanotte; il quinto scenario è passato alla ripetizione controllata su DB dedicato, mantenendo tutti i suoi appuntamenti nello stesso giorno. Entrambi i revisori BMAD hanno approvato. Gli screenshot e i log sanificati sono nel pacchetto locale consegnato. La verifica riguarda Chromium sintetico; schermi fisici, lettori vocali nativi e suite browser completa rimangono fuori dal collaudo.
