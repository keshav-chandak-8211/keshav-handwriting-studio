# Keshav Handwriting Studio

A static, browser-based handwriting converter built from the handwriting samples supplied for this project.

## Features

- Live handwriting preview using extracted handwritten glyphs
- Uppercase A–Z, lowercase a–z and digits 0–9
- Blue, black and green ink
- Ruled, blank and grid paper
- Adjustable writing size, line spacing and letter spacing
- Optional small size/angle variation
- Multi-page A4 and US Letter layouts
- PNG export for the selected page
- Print dialog for saving all pages as PDF
- No server, API key, account, analytics, or external font required

## Run locally

With Python installed, run this from the repository folder:

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

## Publish with GitHub Pages

The repository includes a GitHub Actions workflow at `.github/workflows/pages.yml`. In the repository settings:

1. Open **Settings → Pages**.
2. Set **Build and deployment → Source** to **GitHub Actions**.
3. Save the setting.
4. Open **Actions** and check the **Deploy Keshav Handwriting Studio to GitHub Pages** workflow.

After the first successful deployment, the site should be available at:

https://keshav-chandak-8211.github.io/keshav-handwriting-studio/

A push to `main` automatically triggers another deployment.

## How the renderer works

`assets/handwriting-data.js` contains an embedded transparent glyph atlas and character metrics. The browser draws those character images onto paper canvases. Unsupported punctuation and symbols use a cursive fallback.

This is a character-by-character renderer, not a connected-cursive handwriting model. It cannot reproduce natural ligatures between letters, and repeated letters are variations of the same sampled glyph rather than separately learned handwriting forms. Hindi/Devanagari is not included in the supplied Roman-script samples.

## Privacy

All text rendering and export happen locally in your browser. The app does not send typed text to a server.
