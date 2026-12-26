# Inkwell — handwritten notes for iPad

A GoodNotes / Notability-style note-taking app built for iPad and Apple Pencil. It runs as a web app you add to your Home Screen (full-screen, works offline, no App Store needed), and it's set up so it can be wrapped as a native iOS app later.

**Open it on your iPad:** https://adphil06-stack.github.io/Inkwell/

## Install on iPad
1. Open the link above in **Safari**.
2. Tap the **Share** button → **Add to Home Screen** → **Add**.
3. Open **Inkwell** from the Home Screen. It launches full-screen and works offline.

## Features
| | |
|---|---|
| **Apple Pencil** | **Pressure**: press harder for thicker/darker lines (Pencil 1/2/Pro; speed-based on the USB-C Pencil). **Tilt shading**: lean the Pencil over to shade wide and light with the Pencil pen; the Brush widens when tilted. **Palm rejection**: after you use the Pencil, a resting hand can't draw, scroll, zoom, turn pages or trigger undo, and a palm that landed first is undone the moment the Pencil touches. **Hover dot**: a translucent preview of where the tip will land (Pencil hover needs an M2+ iPad; also works with a trackpad), toggle in Settings. Double-tap/squeeze need a native App Store build. |
| **Rotate** | Lasso something, then drag the round handle below the box. The angle shows as you turn. |
| **Mirror** | Lasso something, then the two flip buttons mirror it in place, left-right or top-bottom. |
| **Any color** | Rainbow button → *Any color*: drag the selector around one pane to reach every color. |
| **Fill** | Draw around any area, pick a color, then tap *Fill*. The fill color follows the pen color until you pick a different one. Fills sit behind your ink; tap one with the eraser to remove it, or lasso it to move, resize or recolor it. |
| **Zoom slider** | Bottom left of the page, from 25% to 800% (100% = fitted to the screen's width). Tap the number to fit the page again. |
| **Select several** | *Select* on the library screen: tap notebooks and folders, then move, recolor, duplicate or delete them together. |
| **Handwriting cleanup** | Optional (Settings → Handwriting). When you pause, the line you just wrote is tidied: words line up on one baseline, sizes even out, gaps between words even out and shaky strokes are smoothed. Letters themselves aren't redrawn. Drawings, shapes, underlines and highlighter are left alone; Undo puts it back. ••• → *Clean up handwriting on this page* tidies a whole page on demand. |
| **Pens** | Ballpoint, fountain, brush and pencil styles, true black plus 9 pastel colors on the toolbar plus a full color picker, 3 preset sizes plus a custom size slider |
| **Highlighter** | Translucent, doesn't cover the ink underneath |
| **Eraser** | **Whole line** (removes any stroke it touches) or **Smooth** (rubs out only what's under it), 3 sizes plus a custom size slider |
| **Shapes** | Shape tool, or *draw and hold* with the pen to snap to a perfect line, circle, rectangle or triangle |
| **Lasso** | Select ink, text and images; move, resize, recolor, duplicate, copy/paste between pages, delete |
| **Text boxes** | Type with the keyboard; move and resize them |
| **Images** | Insert photos from your library or Files |
| **Paper** | Blank, college ruled, narrow ruled, lined with no margin, grid, dotted, Cornell notes, music staff — white, cream, gray or dark |
| **Import** | PDFs, PowerPoint slideshows (.pptx) and images become pages you can write on, as a new notebook or inserted into an open one. Export any notebook as a PDF through the share sheet. Keynote, old .ppt and Google Slides: export as PDF or .pptx first. |
| **Audio** | Record a lecture while you write. On playback, ink appears in sync with the audio, and tapping any ink jumps to that moment (like Notability) |
| **Organize** | Layered folders: the top level shows folders and loose notebooks; tap a folder to go in (folders can hold folders), with a path bar to go back up. New and imported notebooks start at the top level — hold and drag them onto a folder to file them (it opens and catches them), onto the path bar to move up, or onto the trash (asks first). Search looks inside every folder. sort by recent or name, page thumbnails, reorder/duplicate/delete pages |
| **Gestures** | **Edge arrows**: tap the arrows on the screen edges to turn pages (toggle in Settings) · **Three-finger swipe left/right to change pages** · Pinch to zoom to any level — it stays locked where you leave it, across pages and when you reopen the notebook (••• → Fit page to screen resets it), two fingers to scroll, **two-finger tap to undo**, swipe to change pages |
| **Fonts** | System, Rounded, New York, Mono, Nunito, Quicksand, Inter, Lora, Fraunces, Patrick Hand — Settings → Font (bundled for offline use, SIL Open Font License) |
| **Themes** | Paper (default), Auto (follows iPad light/dark), Classic, Forest, Lavender, Graphite, Midnight, Ocean — Settings → Theme, or ••• → Theme… inside a notebook |
| **Backup** | One-file backup and restore of every notebook (save it to iCloud Drive) |

## Your data
Notes are stored on the iPad in the app's local storage (IndexedDB). Nothing is uploaded anywhere. Use **Settings → Back up all notebooks** now and then. If the Home Screen app is deleted, its data is deleted too.

## Project layout
```
docs/                 The app (served by GitHub Pages)
  index.html
  css/app.css
  js/app.js           Startup, install hint, service worker
  js/library.js       Notebook grid, folders, search, settings, backup
  js/editor.js        Canvas editor: Pencil input, gestures, tools, selection, pages, audio replay
  js/ink.js           Paper templates, stroke rendering, hit testing, shape recognition
  js/export.js        PDF import (pdf.js) and PDF export (jsPDF)
  js/slides.js        PowerPoint (.pptx) and image import
  js/db.js            IndexedDB storage, backup/restore
  js/audio.js         Audio recording
  js/ui.js            Icons, menus, dialogs, color picker, toasts
  js/theme.js         App color themes
  sw.js               Offline cache
  vendor/             perfect-freehand, pdf.js, jsPDF (bundled for offline use)
capacitor.config.json Native iOS wrapper config
```
No build step. Edit the files in `docs/` and push. GitHub Pages updates in about a minute. After an update, close and reopen the app on the iPad (twice if needed) so it picks up the new version, and bump `VERSION` in `docs/sw.js` when you change files.

## Run locally
```
npx http-server docs -p 8080
```
Then open http://localhost:8080.

## Making it a real App Store app (later)
The app is ready to wrap with [Capacitor](https://capacitorjs.com/). Building an iOS app needs **Xcode, which only runs on a Mac** (or a cloud Mac service such as Codemagic or a GitHub Actions macOS runner), plus an Apple Developer account ($99/year) to install it outside development or publish it.
```
npm install
npx cap add ios
npx cap sync ios
npx cap open ios     # opens Xcode; pick your team, then Run on your iPad
```
Add `NSMicrophoneUsageDescription` and `NSPhotoLibraryUsageDescription` to `ios/App/App/Info.plist` for audio recording and photo insertion.

## Credits
- [perfect-freehand](https://github.com/steveruizok/perfect-freehand) (MIT) — pressure-sensitive stroke shapes
- [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0) — PDF import
- [jsPDF](https://github.com/parallax/jsPDF) (MIT) — PDF export
- [pptx-preview](https://www.npmjs.com/package/pptx-preview) (ISC) — PowerPoint rendering
- Fonts: Nunito, Quicksand, Inter, Lora, Fraunces, Patrick Hand via [Fontsource](https://fontsource.org) (SIL Open Font License)
- [html2canvas-pro](https://github.com/yorickshan/html2canvas-pro) (MIT) — turning rendered slides into images
