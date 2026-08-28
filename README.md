# Moonlight Cinema

Moonlight Cinema ticket booking system for Render.

## Render
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Branch: `main`

## Required Environment Variables
- `ADMIN_USER`
- `ADMIN_PASSWORD`
- `ADMIN_PHONE=95999102`

Optional:
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM`
- `OPENAI_API_KEY`
- `OPENAI_MODEL=gpt-5-mini`

## Important
Upload the **contents of this folder** to the GitHub repository root. Do not upload the ZIP file itself. `package.json` and `server.js` must be visible at the repository root.

Admin page: `/admin.html`
Health check: `/api/health`

The current version uses `data.json` for storage. For durable production ticket sales, migrate orders/seats to PostgreSQL before relying on the system for long-term data retention across service restarts.
