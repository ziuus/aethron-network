const api = process.env.API_URL ?? 'http://127.0.0.1:4400';
const watch = process.argv.includes('--watch');
async function check() {
  const at = new Date().toISOString();
  try {
    const response = await fetch(api + '/metrics', { signal: AbortSignal.timeout(2500) });
    const data = await response.text();
    const count = data.match(/^sc_incidents_open (\d+)$/m);
    if (!response.ok || !count) throw new Error('Metrics unavailable');
    console.log(JSON.stringify({ at, status: Number(count[1]) ? 'ALERT' : 'OK', openIncidents: Number(count[1]) }));
  } catch {
    console.error(JSON.stringify({ at, status: 'ALERT', reason: 'API unreachable or invalid metrics' }));
    if (!watch) process.exitCode = 1;
  }
}
await check();
if (watch) setInterval(check, 10000);
