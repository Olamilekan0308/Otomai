# OTOM AI — Zero-Budget Foundation (Phase 1+2)

© 2026 OTOM. All rights reserved. Official OTOM logo unchanged (`public/logo.png`).

## Architecture
PWA (`public/`, Cloudflare Pages free subdomain) → Worker (`worker/index.js`: auth, limits, provider router) → Gemini primary → Groq fallback (free tiers only, env secrets) → D1 (`worker/schema.sql`).
Browser never sees provider keys. No paid fallback, no unlimited claims, no card/billing.

## Features built
Responsive dark charcoal/green chat UI, sidebar conversations (rename/delete, localStorage + API-ready), copy response, usage 10/day display, auth register/login/logout UI, PWA manifest + service-worker offline shell (AI does not work offline), prompt chips, mobile drawer.
Worker: PBKDF2 password hashing (120k iterations, per-user salt), hashed session tokens in HttpOnly Secure cookies, ownership via user_id, limits 10/day/user, 3/min/user, 100/day beta, kill switch (`AI_KILL_SWITCH=1` var or settings table), Turnstile verify env-gated (`TURNSTILE_SECRET`), provider fallback, quota-exhaustion pause message.

## Deploy (after approval, free only)
1. Create private GitHub repo `otom-ai`, push this folder (no secrets — see .gitignore).
2. Cloudflare: create D1 `otom-ai`, run `worker/schema.sql`; create Worker, bind D1 as `DB`.
3. Owner creates Gemini key (AI Studio) + Groq key, pastes as Worker secrets `GEMINI_API_KEY`, `GROQ_API_KEY` personally — never in chat/Git. Verify model free-tier eligibility; set `GEMINI_MODEL`/`GROQ_MODEL` if needed.
4. Optional Turnstile site → secret `TURNSTILE_SECRET` + frontend widget.
5. Pages project from `public/`; route `/api/*` to Worker (same domain or Pages Functions copy).
6. Test two accounts for data isolation before beta invites.

## Env
Secrets: GEMINI_API_KEY, GROQ_API_KEY, TURNSTILE_SECRET (optional). Vars: GEMINI_MODEL, GROQ_MODEL, AI_KILL_SWITCH.
Privacy: warn users not to submit sensitive data; free-tier provider terms may use data for improvement (verify current terms). Email verification/password reset NOT included (no free email infra configured).
