# Form Memory

Personal Chrome extension for record-and-replay autofill.

## What It Does

- Stores multiple local profiles.
- Lets you capture any field on any website and map it to a profile value, static value, or fake generated value.
- Saves a robust field fingerprint using label text, accessibility metadata, field keys, form context, option text, and DOM anchors.
- Replays saved rules with a preview before filling.
- Fills inputs, textareas, contenteditable fields, native selects, radios, and checkboxes.
- Dispatches `input`, `change`, and `blur` events so modern React/Vue/Angular forms usually notice the filled values.

## Load It In Chrome

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this folder: `/Users/sai/Documents/phoenix/auto_job_apply/chrome_extension`.
5. Pin `Form Memory`.

## Use It

1. Click the extension icon.
2. Create or edit a profile.
3. Open any page with a form.
4. Click `Capture Field`.
5. Click a field on the page and choose the value source.
6. Repeat for fields you care about.
7. Click `Run Autofill` to preview and fill matching fields.

For a local smoke test, either enable `Allow access to file URLs` for the extension and open `fixtures/demo-form.html`, or serve this folder locally and open the fixture over `http://localhost`.

## Structure

- `src/shared/storage.js` - profile/rule persistence.
- `src/shared/dom-signature.js` - field fingerprints.
- `src/shared/fill-engine.js` - matching and fill strategies.
- `src/shared/fake-data.js` - deterministic fake values.
- `src/content/content.js` - capture mode and preview/fill UI.
- `src/popup/popup.js` - profile management and page commands.

## Notes

- Everything is local in `chrome.storage.local`.
- Nothing auto-submits.
- This is intentionally deterministic first. AI can be added later for long ambiguous text fields without making the core autofill unreliable.
