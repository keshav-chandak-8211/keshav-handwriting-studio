# Keshav Handwriting Studio

A static, client-side web app that turns typed text into handwritten-looking pages using character images extracted from the handwriting sheets supplied for this project.

## Features

- Live handwritten preview
- Uppercase, lowercase and number glyphs sampled from the uploaded handwriting
- Blue, black and green ink options
- Ruled, blank and grid paper
- Writing size, line spacing and letter spacing controls
- Small randomized rotation/scale variation
- Multi-page layout for longer text
- PNG download for the selected page
- Print / Save as PDF for all pages
- No server, API key, login, or text upload required

## Run locally

For the most reliable local preview, open it through a local static server. The handwriting atlas is embedded in a local JavaScript data file; nothing is fetched from a remote service.

With Python installed:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000> in your browser.

## Publish with GitHub Pages

1. While signed in as `keshav-chandak-8211`, create a public GitHub repository named `keshav-handwriting-studio`.
2. Upload the contents of this ZIP to the repository root (not an enclosing folder).
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Choose the `main` branch and `/ (root)`, then save.
6. After GitHub Pages publishes it, the site will be available at <https://keshav-chandak-8211.github.io/keshav-handwriting-studio/>.

## How the handwriting renderer works

`assets/handwriting-data.js` embeds the transparent handwriting atlas and character-to-glyph baseline metrics so the whole site can be published using text files only. The browser draws those glyphs onto a paper canvas and uses a cursive fallback only for punctuation and symbols not cleanly represented by the supplied sheets.

The renderer is an approximation of handwriting, not a fully context-aware handwriting model. Each character is sampled as a separate image, so connected cursive joins and fully natural word-level ligatures are not reconstructed. Small size/angle variation helps soften the repeated-glyph effect.

## Privacy

All text rendering and exports happen locally in the browser. The app does not transmit typed text to a backend. It uses no analytics, external APIs, or external fonts.

## Current character coverage

The current source sheets provide A–Z, a–z and 0–9. Common punctuation and symbols not present as clean glyphs use an italic cursive fallback. Hindi/Devanagari is not included because the supplied samples are Roman-script only.
