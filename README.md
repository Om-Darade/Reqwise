# Reqwise

Paste a vague client request, get a draft project brief: **confirmed** vs **unclear** vs **missing**, every confirmed item backed by an exact quote, plus a deliverables checklist and questions for the client. Everything is editable and copyable.

website = https://briefready-l7xc.onrender.com

**No API key. No external AI service. No environment variables.** The analysis engine (`public/js/engine.js`) is rule-based and runs in the browser (and in Node for `/api/analyse`), so the "API key not configured" error cannot occur.

## Run locally
```bash
npm install
npm start        # http://localhost:3000
```

## Deploy on Render
New + → Web Service → connect the repo. Build `npm install`, start `npm start`. Nothing else to configure (see `render.yaml`).

## Structure
```
public/
  index.html      landing page with live demo
  input.html      paste a request
  analysis.html   results dashboard (readiness score, highlighted source, tabs)
  brief.html      editable brief: edit, add/remove, copy, download, print
  about.html      method and limits
  js/engine.js    the analysis engine (shared by browser and server)
  js/app.js       shared helpers
  css/app.css     design system
server.js         static server + POST /api/analyse + GET /api/health
```

## Tuning the analysis
Edit the lists at the top of `public/js/engine.js` (vague-word lexicon, feature catalogue, missing-decision rules).
