const net = require('net');

function nowMs() { return Date.now(); }

function scanPort(target, port, timeout = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let status = 'closed';
    let banner = '';
    let finished = false;
    const hardTimer = setTimeout(() => {
      if (!finished) { finished = true; try { socket.destroy(); } catch(_){}; resolve({ port, status: 'filtered', banner: banner.trim() }); }
    }, timeout + 1500);

    socket.setTimeout(timeout);

    socket.once('error', (err) => {
      if (finished) return;
      finished = true; clearTimeout(hardTimer);
      const s = (err.code === 'ECONNREFUSED') ? 'closed' : 'filtered';
      resolve({ port, status: s, banner: '' });
    });

    socket.once('timeout', () => {
      if (finished) return;
      finished = true; clearTimeout(hardTimer); try { socket.destroy(); } catch(_){}; resolve({ port, status: 'filtered', banner: banner.trim() });
    });

    socket.on('data', (chunk) => {
      banner += chunk.toString();
      if (banner.length > 2000) banner = banner.slice(0,2000);
    });

    socket.once('connect', () => {
      status = 'open';
      if (port === 80 || port === 8080 || port === 8000) {
        socket.write('GET / HTTP/1.0\r\nHost: ' + target + '\r\n\r\n');
      }
      setTimeout(() => {
        if (finished) return;
        finished = true; clearTimeout(hardTimer); try { socket.destroy(); } catch(_){}; resolve({ port, status, banner: banner.trim() });
      }, Math.max(300, Math.min(1200, timeout)));
    });

    socket.once('close', () => {
      if (finished) return;
      finished = true; clearTimeout(hardTimer); resolve({ port, status, banner: banner.trim() });
    });

    try { socket.connect(port, target); } catch (err) { if (finished) return; finished = true; clearTimeout(hardTimer); resolve({ port, status: 'filtered', banner: '' }); }
  });
}

async function scanPorts(target, ports, options = {}) {
  const concurrency = options.concurrency || 100;
  const timeout = options.timeout || 1000;
  const onProgress = options.onProgress;
  const results = [];
  let idx = 0;

  async function worker() {
    while (true) {
      const i = idx; idx++;
      const port = ports[i];
      if (port === undefined) break;
      const started = nowMs();
      try {
        const res = await scanPort(target, port, timeout);
        res.elapsed = nowMs() - started;
        results.push(res);
        if (typeof onProgress === 'function') onProgress(res);
      } catch (err) {
        const res = { port, status: 'error', banner: String(err), elapsed: nowMs() - started };
        results.push(res);
        if (typeof onProgress === 'function') onProgress(res);
      }
    }
  }

  const workers = [];
  const realConcurrency = Math.max(1, Math.min(concurrency, ports.length));
  for (let i = 0; i < realConcurrency; i++) workers.push(worker());
  await Promise.all(workers);
  results.sort((a,b)=>a.port - b.port);
  return results;
}

module.exports = { scanPorts };
