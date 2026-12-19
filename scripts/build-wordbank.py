#!/usr/bin/env python3
"""
Builds the open-source Italian CEFR A1-C2 WordBank JSON files under public/wordbank/.
Sources:
  1. vbvss199/Language-Learning-decks (italian/italian.json) - CEFR words, translations, examples, POS, frequency
  2. natema/wordhoard (v0.1.0 wordhoard-it.csv) - Italian grammatical gender (m/f) for nouns
"""

import csv
import io
import json
import os
import re
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "wordbank"
OUT_DIR.mkdir(parents=True, exist_ok=True)

DECKS_URL = "https://raw.githubusercontent.com/vbvss199/Language-Learning-decks/refs/heads/main/italian/italian.json"
WORDHOARD_ZIP_URL = "https://github.com/natema/wordhoard/releases/download/v0.1.0/wordhoard-csv-v0.1.0.zip"

LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]
VOWELS = set("aeiouàèéìòóùh")


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "ParolaWordBankBuilder/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def italian_article(word: str, gender: str | None) -> str | None:
    if gender not in ("m", "f") or not word:
        return None
    w = word.strip().lower()
    if not w:
        return None
    first = w[0]
    if gender == "f":
        if first in ("a", "e", "i", "o", "u", "à", "è", "é", "ì", "ò", "ó", "ù"):
            return "l'"
        return "la"
    # masculine
    if first in ("a", "e", "i", "o", "u", "à", "è", "é", "ì", "ò", "ó", "ù"):
        return "l'"
    if w.startswith(("z", "gn", "ps", "pn", "x", "y")) or (w.startswith("s") and len(w) > 1 and w[1] not in VOWELS):
        return "lo"
    return "il"


def clean_translation(raw: str) -> str:
    parts = [p.strip() for p in raw.split(";") if p.strip()]
    seen = set()
    out = []
    for p in parts:
        key = p.lower()
        if key not in seen:
            seen.add(key)
            out.append(p)
    return ", ".join(out)


def normalize_pos(raw: str) -> str:
    p = (raw or "").strip().lower()
    if p in ("noun", "verb", "adjective", "adverb", "pronoun", "interjection", "preposition", "conjunction"):
        return p
    if "adverb" in p:
        return "adverb"
    return "other"


def main() -> None:
    print("Downloading WordHoard Italian gender table...")
    zbytes = fetch_bytes(WORDHOARD_ZIP_URL)
    genders: dict[str, str] = {}
    with zipfile.ZipFile(io.BytesIO(zbytes)) as zf:
        it_csv = next(name for name in zf.namelist() if "it" in name and name.endswith(".csv"))
        with zf.open(it_csv) as f:
            reader = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8"))
            for row in reader:
                if row.get("pos") == "NOUN" and row.get("gender") in ("m", "f"):
                    lemma = row["lemma"].strip().lower()
                    if lemma and lemma not in genders:
                        genders[lemma] = row["gender"]
    print(f"Loaded {len(genders):,} Italian noun genders.")

    print("Downloading Italian flashcard dataset...")
    raw_items = json.loads(fetch_bytes(DECKS_URL))
    print(f"Loaded {len(raw_items):,} raw entries.")

    by_level: dict[str, list[dict]] = {lvl: [] for lvl in LEVELS}
    seen_keys: set[str] = set()

    for idx, item in enumerate(raw_items):
        if item.get("useful_for_flashcard") is False:
            continue
        level = (item.get("cefr_level") or "").strip().upper()
        if level not in by_level:
            continue
        word = (item.get("word") or "").strip()
        translation = clean_translation(item.get("english_translation") or "")
        if not word or not translation:
            continue
        if len(word) < 1 or re.fullmatch(r"[\d\W_]+", word):
            continue

        key = f"wb:{word.lower()}"
        if key in seen_keys:
            continue
        seen_keys.add(key)

        pos = normalize_pos(item.get("pos") or "")
        gender = genders.get(word.lower()) if pos == "noun" else None
        article = italian_article(word, gender) if gender else None

        entry = {
            "id": key,
            "word": word,
            "translation": translation,
            "level": level,
            "pos": pos,
            "rank": int(item.get("word_frequency") or (idx + 1)),
            "exampleIt": (item.get("example_sentence_native") or "").strip(),
            "exampleEn": (item.get("example_sentence_english") or "").strip(),
        }
        if gender:
            entry["gender"] = gender
        if article:
            entry["article"] = article

        by_level[level].append(entry)

    meta = {
        "language": "it",
        "languageName": "Italian",
        "totalWords": 0,
        "levels": {},
        "sources": [
            "vbvss199/Language-Learning-decks (Italian CEFR flashcards)",
            "natema/wordhoard v0.1.0 (Italian noun grammatical genders)",
        ],
    }

    for lvl in LEVELS:
        entries = sorted(by_level[lvl], key=lambda x: x["rank"])
        out_path = OUT_DIR / f"{lvl}.json"
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(entries, f, ensure_ascii=False, separators=(",", ":"))
        size_kb = os.path.getsize(out_path) / 1024
        meta["levels"][lvl] = len(entries)
        meta["totalWords"] += len(entries)
        print(f"Wrote {out_path.name}: {len(entries):,} words ({size_kb:.1f} KB)")

    index_path = OUT_DIR / "index.json"
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"Done! Total: {meta['totalWords']:,} Italian words.")


if __name__ == "__main__":
    main()
