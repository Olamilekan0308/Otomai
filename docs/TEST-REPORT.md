# Test report (local, pre-deploy)
- JS syntax: app.js, sw.js, worker/index.js — node --check
- Static serve public/ + HTTP 200 for /, style, app, manifest, logo
- NOT TESTED yet: live auth, D1, Gemini/Groq keys, Turnstile, PWA install on Android, two-account isolation (require deployment + owner keys)
