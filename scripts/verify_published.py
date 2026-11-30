#!/usr/bin/env python3
"""Verify the latest FIP check and scores served by GitHub Pages."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import time
from pathlib import Path
import requests


def compare(expected, actual):
    live = {str(g['id']): g.get('risultato') for g in actual['partite']}
    return [str(g['id']) for g in expected['partite']
            if str(g['id']) not in live or live[str(g['id'])] != g.get('risultato')]



def last_check(data):
    value = data.get('ultimo_controllo_fip')
    if not isinstance(value, str):
        return None
    try:
        timestamp = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None
    return timestamp if timestamp.tzinfo is not None else None


def recovery_needed(data, now):
    timestamp = last_check(data)
    return timestamp is None or now - timestamp >= timedelta(hours=2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--attempts', type=int, default=18)
    parser.add_argument('--recovery-needed', action='store_true')
    args = parser.parse_args()
    expected = json.loads((Path(__file__).resolve().parents[1] / 'data/campionato.json').read_text())
    if args.recovery_needed:
        print('true' if recovery_needed(expected, datetime.now(timezone.utc)) else 'false')
        return 0
    expected_check = last_check(expected)
    if expected_check is None:
        print('ERRORE: ora del controllo FIP assente o non valida nei dati da pubblicare.')
        return 1
    for attempt in range(args.attempts):
        try:
            r = requests.get('https://veyra-star.github.io/reba-u13/data/campionato.json',
                             params={'verification': time.time_ns()},
                             headers={'Cache-Control': 'no-cache'}, timeout=20)
            r.raise_for_status()
            actual = r.json()
            missing = compare(expected, actual)
            actual_check = last_check(actual)
            if actual_check is None or actual_check < expected_check:
                print('Pubblicazione in attesa del controllo FIP delle ' + expected_check.isoformat())
            elif missing:
                print('Pubblicazione non ancora allineata: ' + ', '.join(missing))
            else:
                print('Pubblicazione verificata: ora del controllo e punteggi confermati sul sito.')
                return 0
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            print(f'Pubblicazione non verificabile: {exc}')
        if attempt + 1 < args.attempts:
            time.sleep(10)
    print('ERRORE: dati GitHub salvati, pubblicazione del sito non confermata.')
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
