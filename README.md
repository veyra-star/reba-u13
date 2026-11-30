# REBA U13F — Dashboard Piemonte 2026/27

Sito statico a pagina unica. Aprire con un server locale, ad esempio `python3 -m http.server 8000` dalla cartella, quindi visitare `http://localhost:8000`.

## Stato
- Layout e navigazione single-page: pronti.
- 25 squadre e calendario da PDF FIP del 23/10/2026: importazione iniziale. **Verificata e corretta nella v03**: 100 gare, 20 per girone e 8 per squadra, con coppie casa/trasferta univoche.
- Classifiche e play-in: calcolati dai punteggi nel JSON; le regole di parità e l'eleggibilità play-in necessitano verifica sui comunicati FIP.
- Risultati FIP sincronizzati da GitHub Actions in `data/campionato.json`.
- Per pubblicare su GitHub Pages: caricare i file di questa cartella nella root di un repository pubblico, poi Settings > Pages > Deploy from branch > main / root.

## Controllo FIP

Il [workflow dei risultati](https://github.com/veyra-star/reba-u13/actions/workflows/update.yml) è pianificato ogni giorno alle 07:17, 12:17, 15:17, 18:17, 20:17 e 22:47. GitHub Actions interpreta gli orari in `Europe/Rome` e applica automaticamente l'ora legale. Gli avvii possono arrivare in ritardo. Il workflow può partire anche manualmente o in seguito a modifiche ai file di sincronizzazione su `main`.

**Controlla ora** apre GitHub Actions in una nuova scheda. Accedi con un account con accesso in scrittura al repository, seleziona **Run workflow** sul ramo `main` e segui lì lo stato dell'esecuzione. A pubblicazione completata, ricarica il sito per vedere l'ultimo controllo e i dati disponibili.

### Avvio diretto tramite Cloudflare Worker

Per abilitare l'avvio diretto servono un account Cloudflare con accesso a Workers e Zero Trust, un URL del Worker pubblicato, una policy Cloudflare Access con gli operatori autorizzati e una credenziale GitHub limitata a questo repository con permesso **Actions: write**. Al momento questa configurazione e le relative credenziali non sono disponibili in questo progetto.

Il Worker dovrebbe verificare l'identità e l'autorizzazione dell'operatore, accettare l'avvio con `POST` protetto da CSRF e inviare il dispatch di `update.yml` su `main`. La credenziale GitHub va conservata come [segreto del Worker](https://developers.cloudflare.com/workers/configuration/secrets/). L'avanzamento va associato all'esecuzione restituita da GitHub e il sito va aggiornato quando i dati sono effettivamente pubblicati. [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [API GitHub per il dispatch](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)

## Formato risultati
Ogni partita contiene `risultato: null`. Quando disponibile, impostare `risultato: [puntiCasa, puntiOspiti]`.

## Release v03.2 — 24/10/2026
- Consolidato archivio v03 e confrontato lo script FIP con GitHub `veyra-star/reba-u13`, ramo `main`: SHA Git blob identico `8f4604f800e8c8e7f9d41a69ee1b77d7c827ec37`.
- Lo script FIP non e stato modificato: il parser rimane da validare su risultati reali.
- Il workflow `update-fip.yml` e presente in questa release, ma assente nel repository GitHub al momento della verifica: nessuna automazione live confermata.
- La versione web su GitHub NON e stata aggiornata da questa operazione.

## Release v03 — 24/10/2026
- Corrette le associazioni delle gare 8725, 8730 e 8738 nel girone D.
- Ripristinate le sei gare 8741, 8744, 8746, 8750, 8751 e 8755 del girone E.
- Integrato app.js aggiornato (Elo e simulazione completa) e nuovo logo.
- Controllo automatico di integrità del calendario all’avvio.
- La sincronizzazione FIP resta da validare prima di considerarla operativa.
