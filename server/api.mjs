import { getBudgetState, getDbStats, saveBudgetState } from './db.mjs';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function errorStatus(err) {
  return err?.code === 'SUPABASE_CONFIG_MISSING' ? 503 : 500;
}

/**
 * Shared Node HTTP middleware for /api/health and /api/budget.
 * Mounted inside Vite's dev server so `npm run dev` serves both React and Supabase seamlessly.
 */
export function createBudgetApiMiddleware() {
  return async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];

    if (urlPath === '/api/health' && req.method === 'GET') {
      try {
        return sendJson(res, 200, { ok: true, ...(await getDbStats()) });
      } catch (err) {
        return sendJson(res, errorStatus(err), { ok: false, error: String(err?.message || err) });
      }
    }

    if (urlPath === '/api/budget' && req.method === 'GET') {
      try {
        const state = await getBudgetState();
        if (!state) {
          return sendJson(res, 200, { empty: true, state: null });
        }
        return sendJson(res, 200, { empty: false, state });
      } catch (err) {
        return sendJson(res, errorStatus(err), { error: String(err?.message || err) });
      }
    }

    if (urlPath === '/api/budget' && req.method === 'PUT') {
      try {
        const body = await readJsonBody(req);
        if (!body || !Array.isArray(body.accounts) || !Array.isArray(body.transactions)) {
          return sendJson(res, 400, { error: 'Invalid BudgetState payload.' });
        }
        await saveBudgetState(body);
        return sendJson(res, 200, { ok: true, ...(await getDbStats()) });
      } catch (err) {
        return sendJson(res, errorStatus(err), { error: String(err?.message || err) });
      }
    }

    if (next) return next();
    sendJson(res, 404, { error: 'Not found' });
  };
}
