"""Build the four static language editions from the English pages."""
from pathlib import Path
from html import escape
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("index", "essays", "research", "projects", "books", "photographs", "about")
LANGUAGES = {"en": "English", "fr": "Français", "sa": "संस्कृतम्", "ta": "தமிழ்", "hi": "हिन्दी"}
ORIGIN = "https://ananth.hariharan.uk"
MARKED = re.compile(r'(<(?P<tag>p|h2)\b[^>]* data-i18n="(?P<key>[^"]+)"[^>]*>)(.*?)(</(?P=tag)>)')
INLINE = re.compile(r'(<(?:a|strong)\b[^>]*>)(.*?)(</(?:a|strong)>)')
ALTERNATES = re.compile(r'  <!-- Languages:start -->.*?  <!-- Languages:end -->', re.S)
TOOLS = re.compile(r'    <!-- Display:start -->.*?    <!-- Display:end -->', re.S)
CHECK = "--check" in sys.argv
STALE = []


def save(path, output):
    if CHECK:
        if not path.exists() or path.read_text() != output:
            STALE.append(str(path.relative_to(ROOT)))
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(output)


def page_url(lang, page):
    prefix = "" if lang == "en" else lang + "/"
    return "/" + prefix + ("" if page == "index" else page + ".html")


def display(page, lang, strings):
    choices = []
    for code, name in LANGUAGES.items():
        current = ' aria-current="page"' if code == lang else ""
        choices.append(f'        <a href="{page_url(code, page)}" lang="{code}" hreflang="{code}"{current}>{name}</a>')
    return "\n".join([
        '    <!-- Display:start -->',
        f'    <div class="page-tools" aria-label="{escape(strings["display"])}">',
        f'      <button class="theme-toggle" type="button" aria-label="{escape(strings["dark"])}" data-dark="{escape(strings["dark"])}" data-light="{escape(strings["light"])}" aria-pressed="false"><span aria-hidden="true">☾</span></button>',
        '      <details class="language-menu">',
        f'        <summary aria-label="{escape(strings["language"])}"><span aria-hidden="true">🌐︎</span></summary>',
        '        <div class="language-options">',
        *choices,
        '        </div>',
        '      </details>',
        '    </div>',
        '    <!-- Display:end -->',
    ])


def translate_body(html, strings):
    def replace(match):
        key = match["key"]
        tags = INLINE.findall(match[4])
        parts = re.split(r'\[\[(.*?)\]\]', strings[key])
        if len(parts[1::2]) != len(tags):
            raise ValueError(f"{key}: translation must have {len(tags)} marked inline phrases")
        translated = [escape(parts[0])]
        for (opening, _, closing), phrase, tail in zip(tags, parts[1::2], parts[2::2]):
            translated.extend((opening, escape(phrase), closing, escape(tail)))
        return match[1] + "".join(translated) + match[5]

    return MARKED.sub(replace, html)


def render(source, page, lang, strings):
    html = source
    if lang != "en":
        common = {
            "Essays": "essays", "Research": "research", "Projects": "projects",
            "Books": "books", "Explorer": "photographs", "CV": "cv",
            "Email": "email", "Skip to content": "skip", "Publication": "publication",
            "Presentation": "presentation", "Website": "website", "Paper": "paper",
        }
        def translate_link(match):
            label, _, suffix = match[1].partition(" (")
            if label not in common:
                return match[0]
            translated = strings[common[label]] + (" (" + suffix if suffix else "")
            return f'>{escape(translated)}</a>'

        html = re.sub(r'>([^<>]+)</a>', translate_link, html)
        html = translate_body(html, strings)
        html = re.sub(
            r'(data-filter-label="([^"]+)"[^>]*>)[^<]+',
            lambda m: m[1] + escape(strings["filter." + m[2]]),
            html,
        )
        labels = {
            "Primary": "primary", "Social links": "social", "Ananth Hariharan, home": "homeLabel",
            "Explorer breadcrumb": "breadcrumb", "Interactive atlas": "atlas",
            "Map. Use the arrow keys to rotate the globe and Tab to reach visible pins.": "map",
            "Photographs": "photos",
        }
        html = re.sub(r'aria-label="([^"]+)"', lambda m: f'aria-label="{escape(strings[labels[m[1]]])}"' if m[1] in labels else m[0], html)
        html = html.replace('>Loading the atlas…<', f'>{escape(strings["loading"])}<')
        html = html.replace('>Enable JavaScript to use the atlas.<', f'>{escape(strings["noscript"])}<')
        if lang in {"sa", "ta", "hi"}:
            family = "Tamil" if lang == "ta" else "Devanagari"
            html = html.replace('&amp;display=swap', f'&amp;family=Noto+Serif+{family}:wght@400;700&amp;display=swap')
        html = html.replace('<html lang="en">', f'<html lang="{lang}" data-site-root="../">')
        html = re.sub(r'<title>.*?</title>', f'<title>{escape(strings[page] + " — " if page != "index" else "")}Ananth Hariharan</title>', html)
        html = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m[1] + escape(strings[page + ".meta"]), html)
        # Main and logo links remain in the current edition. Files such as PDFs
        # and shared assets continue to point at the same originals.
        html = re.sub(r'\b(href|src)="\./([^"]*)"', lambda m: m[0] if not m[2] or m[2] in {p + ".html" for p in PAGES} else f'{m[1]}="../{m[2]}"', html)

    url = ORIGIN + page_url(lang, page)
    html = re.sub(r'(<link rel="canonical" href=")[^"]+', lambda m: m[1] + url, html)
    alternate = "\n".join([
        '  <!-- Languages:start -->',
        *(f'  <link rel="alternate" hreflang="{code}" href="{ORIGIN}{page_url(target, page)}" />'
          for code, target in [*((x, x) for x in LANGUAGES), ("x-default", "en")]),
        '  <!-- Languages:end -->',
    ])
    html = ALTERNATES.sub(lambda _: alternate, html)
    return TOOLS.sub(lambda _: display(page, lang, strings), html)


def catalog(lang):
    entries = {}
    for line in (ROOT / "data/i18n" / f"{lang}.txt").read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        key, value = line.split(" = ", 1)
        if key in entries or not value.strip():
            raise ValueError(f"{lang}: duplicate or empty key {key}")
        entries[key] = value
    return entries


catalogs = {lang: catalog(lang) for lang in LANGUAGES}
for page in PAGES:
    template = ROOT / (page + ".html")
    source = template.read_text()
    if not ALTERNATES.search(source) or not TOOLS.search(source):
        raise ValueError(f"{page}: missing language edition markers")
    for lang, strings in catalogs.items():
        save(ROOT / ("" if lang == "en" else lang) / template.name, render(source, page, lang, strings))

dynamic_keys = (
    "photographs", "back", "noRegions", "noCoords", "noBoundary", "mapError",
    "atlasError", "photoAlt", "openPhoto", "viewer", "viewerClose", "viewerPrev",
    "viewerNext", "viewerError",
)
explorer = json.loads((ROOT / "data/explorer/locations.json").read_text())
albums = json.loads((ROOT / "data/explorer/r2-albums.json").read_text())["places"]
place_ids = {album["id"] for album in albums}
region_ids = {group["id"] for group in explorer["groups"]} | {place[:6] for place in place_ids}
for lang, strings in catalogs.items():
    if lang == "en":
        continue
    dynamic = {key: strings[key] for key in dynamic_keys}
    for key, value in strings.items():
        if key.startswith(("region.", "place.", "note.", "label.")):
            kind, place = key.split(".", 1)
            dynamic.setdefault(kind, {})[place] = value
    for kind, expected in (("place", place_ids), ("note", place_ids), ("region", region_ids)):
        missing = expected - dynamic.get(kind, {}).keys()
        if missing:
            raise ValueError(f"{lang}: missing Explorer {kind} translations for {', '.join(sorted(missing))}")
    save(ROOT / "data/i18n" / f"{lang}-explorer.json", json.dumps(dynamic, ensure_ascii=False, indent=2) + "\n")

if STALE:
    sys.exit("Rebuild language editions: " + ", ".join(STALE))
