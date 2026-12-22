#!/usr/bin/env python3
"""Fetch recent official public health updates as draft candidates for review.

Sources (zero third-party dependencies — Python stdlib only):
  1. WHO Disease Outbreak News (DON) JSON API
  2. PubMed E-utilities (India + Community Medicine / NTEP / NFHS / UIP)
  3. PIB Press Releases RSS (filtered for MoHFW / ICMR / health keywords)

Safety design:
  This script NEVER overwrites verified statistics in data/updates.json.
  Newly detected items are appended to data/pending_drafts.json so a human
  editor can verify numbers, add exam notes, and promote them via PR merge.
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UPDATES_PATH = ROOT / "data" / "updates.json"
DRAFTS_PATH = ROOT / "data" / "pending_drafts.json"
REPORT_PATH = ROOT / "scripts" / "last_run_report.md"

USER_AGENT = "CommMedPulseBot/1.0 (https://github.com/RS2255/commmed-pulse)"
TIMEOUT = 15

HEALTH_KEYWORDS = (
    "mohfw", "health ministry", "icmr", "tb ", "tuberculosis", "ntep",
    "vaccine", "vaccination", "immunization", "immunisation", "hpv",
    "nfhs", "srs ", "maternal mortality", "infant mortality", "mpox",
    "dengue", "malaria", "measles", "rubella", "leprosy", "kala-azar",
    "filariasis", "trachoma", "cholera", "ayushman", "poshan", "ncd",
    "non-communicable", "obesity", "hiv", "aids", "who ", "epidemic",
    "outbreak", "public health", "nutrition", "anaemia", "anemia",
)


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        return resp.read()


def clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    text = re.sub(r"<[^>]+>", " ", html.unescape(raw))
    return re.sub(r"\s+", " ", text).strip()


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:64] or "update"


def fetch_who_don(limit: int = 8) -> list[dict]:
    url = (
        "https://www.who.int/api/news/diseaseoutbreaknews"
        f"?$orderby=PublicationDate%20desc&$top={limit}"
    )
    data = json.loads(fetch_bytes(url).decode("utf-8"))
    items = []
    for row in data.get("value", []):
        title = clean_text(row.get("Title"))
        pub_date = (row.get("PublicationDate") or "")[:10]
        url_name = row.get("UrlName") or ""
        link = (
            f"https://www.who.int/emergencies/disease-outbreak-news/item/{url_name}"
            if url_name
            else "https://www.who.int/emergencies/disease-outbreak-news"
        )
        summary = clean_text(row.get("Summary") or row.get("Overview"))[:360]
        if not title:
            continue
        items.append({
            "id": f"draft-who-{slugify(url_name or title)}",
            "sourceAgency": "WHO DON",
            "scope": "Global",
            "category": "Global Health",
            "date": pub_date or dt.date.today().isoformat(),
            "title": title,
            "summary": summary or "Official WHO Disease Outbreak News alert. Open source link to verify figures.",
            "sourceUrl": link,
            "status": "draft",
        })
    return items


def fetch_pubmed_india(limit: int = 6) -> list[dict]:
    query = (
        '("community medicine"[Title/Abstract] OR "NTEP"[Title/Abstract] '
        'OR "NFHS-6"[Title/Abstract] OR "Universal Immunization Programme"[Title/Abstract] '
        'OR "Sample Registration System"[Title/Abstract]) AND "India"[Title/Abstract]'
    )
    esearch = (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
        f"?db=pubmed&sort=pub+date&retmax={limit}&retmode=json"
        f"&term={urllib.parse.quote(query)}"
    )
    ids = json.loads(fetch_bytes(esearch).decode("utf-8")).get("esearchresult", {}).get("idlist", [])
    if not ids:
        return []
    esummary = (
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi"
        f"?db=pubmed&retmode=json&id={','.join(ids)}"
    )
    payload = json.loads(fetch_bytes(esummary).decode("utf-8")).get("result", {})
    items = []
    for pmid in ids:
        rec = payload.get(pmid) or {}
        title = clean_text(rec.get("title"))
        journal = clean_text(rec.get("source"))
        pubdate = clean_text(rec.get("pubdate"))
        if not title:
            continue
        items.append({
            "id": f"draft-pmid-{pmid}",
            "sourceAgency": f"PubMed · {journal}" if journal else "PubMed",
            "scope": "India",
            "category": "Policy & Health Systems",
            "date": dt.date.today().isoformat(),
            "publishedLabel": pubdate,
            "title": title.rstrip("."),
            "summary": f"Indexed in PubMed ({journal}, {pubdate}). Review abstract before promoting to data/updates.json.",
            "sourceUrl": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
            "status": "draft",
        })
    return items


def fetch_pib_health(limit: int = 8) -> list[dict]:
    url = "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"
    xml_data = fetch_bytes(url)
    root = ET.fromstring(xml_data)
    items = []
    for node in root.findall(".//item"):
        title = clean_text(node.findtext("title"))
        link = clean_text(node.findtext("link"))
        desc = clean_text(node.findtext("description"))
        hay = f"{title} {desc}".lower()
        if not title or not any(k in hay for k in HEALTH_KEYWORDS):
            continue
        items.append({
            "id": f"draft-pib-{slugify(title)}",
            "sourceAgency": "PIB · GoI",
            "scope": "India",
            "category": "Policy & Health Systems",
            "date": dt.date.today().isoformat(),
            "title": title,
            "summary": desc[:320] or "Government of India press release matching public health keywords.",
            "sourceUrl": link,
            "status": "draft",
        })
        if len(items) >= limit:
            break
    return items


def load_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch draft Community Medicine updates")
    parser.add_argument("--dry-run", action="store_true", help="Print findings without writing files")
    args = parser.parse_args()

    live = load_json(UPDATES_PATH, {"updates": []})
    drafts_payload = load_json(DRAFTS_PATH, {"lastChecked": None, "drafts": []})

    seen_urls = {
        u.get("sourceUrl", "").rstrip("/")
        for u in live.get("updates", [])
        if u.get("sourceUrl")
    } | {
        d.get("sourceUrl", "").rstrip("/")
        for d in drafts_payload.get("drafts", [])
        if d.get("sourceUrl")
    }
    seen_ids = {u.get("id") for u in live.get("updates", [])} | {
        d.get("id") for d in drafts_payload.get("drafts", [])
    }

    fetchers = [
        ("WHO Disease Outbreak News", fetch_who_don),
        ("PubMed (India Community Medicine)", fetch_pubmed_india),
        ("PIB Health Releases RSS", fetch_pib_health),
    ]

    discovered: list[dict] = []
    source_status: list[str] = []

    for name, fn in fetchers:
        try:
            batch = fn()
            kept = 0
            for item in batch:
                norm_url = (item.get("sourceUrl") or "").rstrip("/")
                if item["id"] in seen_ids or (norm_url and norm_url in seen_urls):
                    continue
                seen_ids.add(item["id"])
                if norm_url:
                    seen_urls.add(norm_url)
                discovered.append(item)
                kept += 1
            source_status.append(f"- **{name}**: {len(batch)} checked, {kept} new draft(s)")
        except Exception as exc:  # noqa: BLE001
            source_status.append(f"- **{name}**: skipped ({exc.__class__.__name__}: {exc})")

    today = dt.date.today().isoformat()
    report_lines = [
        f"## Weekly Community Medicine Feed Check ({today})",
        "",
        *source_status,
        "",
        f"**Total new draft candidates:** {len(discovered)}",
    ]
    if discovered:
        report_lines.extend(["", "### Newly Detected Drafts (Review Before Merging)"])
        for item in discovered:
            report_lines.append(
                f"- **[{item['scope']}] {item['title']}** — {item['sourceAgency']} ([source]({item['sourceUrl']}))"
            )
    report_md = "\n".join(report_lines) + "\n"

    print(report_md)

    if args.dry_run:
        return 0

    if discovered:
        drafts_payload["lastChecked"] = today
        drafts_payload["drafts"] = discovered + drafts_payload.get("drafts", [])
        DRAFTS_PATH.write_text(json.dumps(drafts_payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        REPORT_PATH.write_text(report_md, encoding="utf-8")

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write(report_md)

    return 0


if __name__ == "__main__":
    sys.exit(main())
