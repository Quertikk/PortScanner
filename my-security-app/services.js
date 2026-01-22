const DB = require('./db');
const Scans = require('./scans');

class ScanService {
  constructor(scanRepo) { this.scanRepo = scanRepo; }

  async runScan(host, ports, opts = {}) {
    const started = new Date().toISOString();
    const scanId = await this.scanRepo.createScan({
      host_id: host.id,
      scan_type: 'TCPConnect',
      started_at: started,
      finished_at: null,
      status: 'running'
    });

    const onProgress = async (res) => {
      try {
        await this.scanRepo.addResult({
          scan_id: scanId,
          port: res.port,
          service: null,
          result: `${res.status}; ${res.banner || ''}`
        });
      } catch (e) { console.error('save result failed', e); }
      if (typeof opts.progressCallback === 'function') {
        try { opts.progressCallback(res); } catch (e) { /* ignore */ }
      }
    };

    const results = await Scans.scanPorts(host.ip || host.hostname, ports, {
      concurrency: opts.concurrency || 100,
      timeout: opts.timeout || 1000,
      onProgress
    });

    const finished = new Date().toISOString();
    await DB.run(`UPDATE scans SET finished_at=?, status=? WHERE id=?`, [finished, 'done', scanId]);
    return { scanId, results };
  }
}

module.exports = { ScanService };
