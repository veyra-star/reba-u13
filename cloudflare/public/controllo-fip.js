const panel = document.querySelector('[data-fip-worker]');
if (panel) {
  const api = new URL(panel.dataset.fipWorker || location.origin);
  const storageKey = `reba-fip:${api.origin}`;
  const button = panel.querySelector('button[type="button"]');
  const form = panel.querySelector('form');
  const key = form.querySelector('input');
  const status = panel.querySelector('[role="status"]');
  const pollDelay = 10000;
  const wait = delay => new Promise(resolve => setTimeout(resolve, delay));

  let receipt;
  try { receipt = sessionStorage.getItem(storageKey); } catch {}

  function remember(value) {
    receipt = value;
    try {
      if (value) sessionStorage.setItem(storageKey, value);
      else sessionStorage.removeItem(storageKey);
    } catch {}
  }

  async function request(path, method, authorization) {
    const response = await fetch(new URL(path, api), {
      method,
      headers: { Authorization: `Bearer ${authorization}` },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    return { response, data: await response.json() };
  }

  const dispatchErrors = {
    github_token_format: 'Il valore salvato come GITHUB_TOKEN non ha il formato di un token fine-grained.',
    github_connection_error: 'Il Worker non ha potuto contattare GitHub. Attendi un minuto prima di riprovare.',
    github_reply_invalid: 'GitHub ha risposto senza un identificativo del controllo. Verifica le esecuzioni prima di riprovare.',
    worker_dispatch_error: 'Il Worker ha avuto un errore interno durante l’avvio.',
    unavailable: 'Il Worker richiede entrambi i segreti e i limiti Cloudflare attivi.',
    github_token_invalid: 'GitHub ha rifiutato il token configurato nel Worker.',
    github_access_denied: 'GitHub ha negato l’accesso. Verifica che il token abbia Actions: Read and write.',
    github_workflow_inaccessible: 'GitHub non rende disponibile il workflow a questo token.',
    github_dispatch_rejected: 'GitHub ha rifiutato la richiesta di avvio del workflow.',
    github_rate_limited: 'GitHub ha limitato le richieste. Riprova tra qualche minuto.',
  };
  const messages = {
    queued: 'Controllo in coda…',
    running: 'Verifica dei risultati FIP in corso…',
    publishing: 'Controllo concluso. Attendo i dati sul sito…',
    failed: 'Il controllo FIP è terminato con un errore.',
    cancelled: 'Il controllo FIP è stato annullato.',
  };

  async function follow() {
    button.disabled = true;
    form.hidden = true;
    status.textContent = messages.queued;
    let failures = 0;
    try {
      while (receipt) {
        await wait(pollDelay);
        let result;
        try { result = await request('/api/status', 'GET', receipt); } catch {}
        if (result?.response.status === 401) {
          remember(null);
          status.textContent = 'Il periodo per consultare lo stato è scaduto.';
          return;
        }
        if (!result?.response.ok) {
          failures++;
          if (failures >= 3) {
            status.textContent = 'Stato temporaneamente indisponibile. Puoi riprendere la verifica.';
            return;
          }
          status.textContent = 'Riprovo a leggere lo stato del controllo…';
          if (result?.response.status === 429) await wait(60000);
          continue;
        }
        failures = 0;
        const { state, checkedAt } = result.data;
        if (state === 'published') {
          remember(null);
          const checked = new Date(checkedAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome' });
          status.textContent = `Controllo completato. Dati pubblicati sul sito (${checked}).`;
          panel.dispatchEvent(new CustomEvent('fip:published', { detail: checkedAt, bubbles: true }));
        } else {
          status.textContent = messages[state] || 'Stato del controllo in aggiornamento…';
          if (state === 'failed' || state === 'cancelled') remember(null);
        }
      }
    } finally {
      button.textContent = receipt ? 'Riprendi verifica' : 'Controlla ora';
      button.disabled = false;
    }
  }

  button.addEventListener('click', () => {
    if (receipt) {
      void follow();
    } else {
      form.hidden = !form.hidden;
      button.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) key.focus();
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const candidate = key.value;
    key.value = '';
    const submit = form.querySelector('button');
    submit.disabled = true;
    button.disabled = true;
    status.textContent = 'Avvio del controllo…';
    try {
      const { response, data } = await request('/api/check', 'POST', candidate);
      if (response.status === 202 && data.receipt) {
        remember(data.receipt);
        form.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        void follow();
      } else if (response.status === 401) {
        status.textContent = 'Chiave non valida.';
        key.focus();
      } else if (response.status === 429) {
        status.textContent = 'Limite di richieste raggiunto. Riprova tra un minuto.';
      } else {
        status.textContent = dispatchErrors[data.error] || (Number.isInteger(data.upstreamStatus)
          ? `GitHub ha risposto con il codice ${data.upstreamStatus}. Verifica le esecuzioni prima di riprovare.`
          : `Avvio non confermato dal Worker (codice ${response.status}).`);
      }
    } catch {
      status.textContent = 'Il browser non ha ricevuto una risposta valida dal Worker.';
    } finally {
      submit.disabled = false;
      if (!receipt) button.disabled = false;
    }
  });

  panel.hidden = false;
  if (receipt) void follow();
}
