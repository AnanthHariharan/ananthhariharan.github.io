# vCard - Personal portfolio

![GitHub repo size](https://img.shields.io/github/repo-size/codewithsadee/vcard-personal-portfolio)
![GitHub stars](https://img.shields.io/github/stars/codewithsadee/vcard-personal-portfolio?style=social)
![GitHub forks](https://img.shields.io/github/forks/codewithsadee/vcard-personal-portfolio?style=social)
[![Twitter Follow](https://img.shields.io/twitter/follow/codewithsadee_?style=social)](https://twitter.com/intent/follow?screen_name=codewithsadee_)
[![YouTube Video Views](https://img.shields.io/youtube/views/SoxmIlgf2zM?style=social)](https://youtu.be/SoxmIlgf2zM)

vCard is a fully responsive personal portfolio website, responsive for all devices, built using HTML, CSS, and JavaScript.

## Demo

![vCard Desktop Demo](./website-demo-image/desktop.png "Desktop Demo")
![vCard Mobile Demo](./website-demo-image/mobile.png "Mobile Demo")

## Prerequisites

Before you begin, ensure you have met the following requirements:

* [Git](https://git-scm.com/downloads "Download Git") must be installed on your operating system.

## Installing vCard

To install **vCard**, follow these steps:

Linux and macOS:

```bash
sudo git clone https://github.com/codewithsadee/vcard-personal-portfolio.git
```

Windows:

```bash
git clone https://github.com/codewithsadee/vcard-personal-portfolio.git
```

## Essays

Add a Markdown file under `_essays/` with a `title` in its YAML front matter.
The filename becomes the page slug. Jekyll builds the essay page and adds
its title to the Essays index in every language edition. The essays share
their original language across those indexes.

Write Sanskrit directly in UTF-8. In an essay, place the language and style
attributes on the line immediately below each paragraph. Use `sa-Deva` for
Devanagari and `sa-Latn` for transliteration. Mark the English translation
with `.sanskrit-translation` to center and italicize it.

```markdown
भज गोविन्दम् ।
{: lang="sa-Deva" .sanskrit-verse}

bhaja govindam.
{: lang="sa-Latn" .sanskrit-transliteration}

Worship Govinda.
{: .sanskrit-translation}
```

For an inline passage, use `<span lang="sa-Deva">…</span>` or
`<span lang="sa-Latn">…</span>`.

Preview the full site with `jekyll serve --host 127.0.0.1 --port 8765` from the
repository root. The Essays pages need a Jekyll build to resolve their links.

## Language editions

The main site has English, French, Sanskrit, Tamil, and Hindi editions.
Edit the root HTML for English and the corresponding catalogs in `data/i18n/`
for the other languages. The generator preserves any links or emphasis in a
translated paragraph. Surround the corresponding translated phrases with
`[[...]]`, in the same order as in the English paragraph.

```sh
python3 scripts/build-languages.py
python3 scripts/build-languages.py --check
```

Commit the generated language pages and Explorer dictionaries with their
sources. Place IDs are shared across editions, so album links remain valid
when readers switch languages.

## Contact

If you want to contact me you can reach me at [Twitter](https://www.twitter.com/codewithsadee).

## License

MIT
