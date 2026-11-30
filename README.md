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

**Controlla ora** avvia lo stesso workflow dal sito, dopo la verifica della chiave. Il sito segue la singola esecuzione e rilegge i dati quando il controllo è riuscito e l’ora dell’ultimo controllo è disponibile su GitHub Pages.

### Cloudflare Worker

- Dalla cartella `cloudflare` eseguire `npx wrangler@4 deploy`. Per verificare la configurazione prima di distribuire usare `npx wrangler@4 deploy --dry-run`.
- Nel Worker aprire **Settings → Variables and Secrets**. Aggiungere come **Secret** `ADMIN_PASSWORD` (una chiave casuale di almeno 24 caratteri, con lettere, numeri, trattino o trattino basso) e `GITHUB_TOKEN` (fine-grained, solo repository `veyra-star/reba-u13`, permesso **Actions: Read and write**).
- Il Worker limita le richieste per IP e gli avvii autorizzati per sede Cloudflare. I limiti Cloudflare sono approssimativi. Lo stato si legge con una ricevuta che scade dopo un’ora.
- Per eseguire il collaudo aprire `/collaudo.html` sull’URL del Worker. Verificare il rifiuto di una chiave errata, poi avviare un controllo con la chiave impostata e attendere «Dati pubblicati sul sito». Prima di introdurre il pulsante sul sito, verificare anche che l’origine GitHub Pages sia autorizzata dal Worker.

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
