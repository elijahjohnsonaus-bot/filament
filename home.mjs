// Talks to the app's own worker. GitHub gives each run of a job a pass that proves it's this repo's own job on main,
// so there's no password to keep anywhere.
export const HOME = process.env.FILAOZ_URL || 'https://filament.elijahjohnsonaus.workers.dev';

export async function ask(path, body) {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: u, ACTIONS_ID_TOKEN_REQUEST_TOKEN: t } = process.env;
  if (!u) throw new Error('not running on GitHub Actions, so nothing was sent');
  const pass = (await (await fetch(`${u}&audience=filaoz`, { headers: { authorization: 'bearer ' + t } })).json()).value;
  const res = await fetch(HOME + path, { method: 'POST', headers: { authorization: 'Bearer ' + pass, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`worker said HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.text();
}
