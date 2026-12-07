"""Blocks phone numbers / WhatsApp links in Student/Teacher messages, and sanitises teacher HTML."""
import re

import nh3

_SEQ = re.compile(r"\+?\d[\d\s().\-]{6,}\d")
_LINKS = re.compile(r"(wa\.me/|whatsapp\.com/|api\.whatsapp)", re.I)
_WORDS = {"nol": "0", "kosong": "0", "satu": "1", "dua": "2", "tiga": "3", "empat": "4", "lima": "5",
          "enam": "6", "tujuh": "7", "delapan": "8", "sembilan": "9"}

PHONE_REJECT = "Pesan ditolak: dilarang membagikan nomor telepon / WhatsApp. Hubungi Admin bila perlu."


def has_phone(text: str) -> bool:
    if _LINKS.search(text):
        return True
    for m in _SEQ.finditer(text):
        if sum(ch.isdigit() for ch in m.group()) >= 9:
            return True
    spelled = re.sub(r"[a-z]+", lambda w: _WORDS.get(w.group(), " "), text.lower())
    return any(sum(ch.isdigit() for ch in m.group()) >= 9 for m in _SEQ.finditer(spelled.replace(" ", "")))


_EMBED = ("https://www.youtube.com/embed/", "https://www.youtube-nocookie.com/embed/", "https://player.vimeo.com/")


def _attr(tag: str, attr: str, value: str):
    if tag == "iframe" and attr == "src":
        return value if value.startswith(_EMBED) else None
    return value


def clean_html(html: str) -> str:
    tags = set(nh3.ALLOWED_TAGS) | {"iframe", "figure", "figcaption", "u", "s", "mark", "hr"}
    attrs = {k: set(v) for k, v in nh3.ALLOWED_ATTRIBUTES.items()}
    attrs.setdefault("img", set()).update({"src", "alt", "width", "height"})
    attrs["iframe"] = {"src", "width", "height", "allowfullscreen", "frameborder"}
    attrs.setdefault("a", set()).update({"href", "target"})
    for t in ("p", "h1", "h2", "h3", "h4"):
        attrs.setdefault(t, set()).add("style")
    return nh3.clean(html, tags=tags, attributes=attrs, attribute_filter=_attr, url_schemes={"http", "https"},
                     link_rel="noopener noreferrer")
