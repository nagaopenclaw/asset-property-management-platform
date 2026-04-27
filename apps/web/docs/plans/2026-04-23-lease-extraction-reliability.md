# Lease Extraction Reliability Upgrade Plan

> For Hermes: use subagent-driven-development to implement this plan task-by-task.

Goal: make lease upload extraction more reliable for Thai/English lease files and surface extraction quality clearly in the review UI.

Architecture: keep the existing lease upload + review flow, improve `src/lib/lease-extraction.ts`, and surface warnings/diagnostics from `extractedJson` in the upload pages. Prefer the existing gateway for structured extraction and use vision-assisted parsing for image uploads while preserving regex fallback behavior.

Tech Stack: Next.js 16 App Router, Prisma, existing upload actions, `tesseract.js`, `pdf-parse`, SML gateway helpers.

---

### Task 1: Improve extraction pipeline
- Preserve line structure in raw extracted text instead of collapsing everything to one line.
- Add Thai numeral/date support and stronger regex extraction.
- Use `eng+tha` OCR for image uploads.
- Add image vision extraction through the gateway for image uploads.
- Add diagnostics metadata and missing-field warnings to the extraction result.

### Task 2: Surface extraction quality in review UI
- Parse `extractedJson` in lease upload detail page.
- Show extraction warnings and diagnostics (text source, AI mode, readable text length).
- Keep the current review-before-save workflow intact.

### Task 3: Surface extraction warnings in uploads list
- Parse `extractedJson` in lease upload index page.
- Show warning count on recent uploads for fast triage.

### Task 4: Verify
- `npm run lint`
- `npm run build`
- Run a direct extraction check against a sample lease text file
- Load `/lease-uploads` and a detail page to confirm UI renders without console errors
