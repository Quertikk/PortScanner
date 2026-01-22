const DB = require('./db');

class ProjectRepo {
  async add(project) { return DB.run(`INSERT INTO projects(name, description) VALUES(?,?)`, [project.name, project.description]); }
  async list() { return DB.all(`SELECT * FROM projects`); }
}

class HostRepo {
  async add(host) { return DB.run(`INSERT INTO hosts(project_id, hostname, ip) VALUES(?,?,?)`, [host.project_id, host.hostname, host.ip]); }
  async listByProject(projectId) { return DB.all(`SELECT * FROM hosts WHERE project_id=?`, [projectId]); }
}

class ScanRepo {
  async createScan(scan) {
    return DB.run(`INSERT INTO scans(host_id, scan_type, started_at, finished_at, status) VALUES(?,?,?,?,?)`,
      [scan.host_id, scan.scan_type, scan.started_at, scan.finished_at, scan.status]);
  }
  async addResult(resObj) {
    return DB.run(`INSERT INTO scan_results(scan_id, port, service, result) VALUES(?,?,?,?)`,
      [resObj.scan_id, resObj.port, resObj.service, resObj.result]);
  }
  async listByHost(hostId) { return DB.all(`SELECT * FROM scans WHERE host_id=? ORDER BY id DESC`, [hostId]); }
  async listResults(scanId) { return DB.all(`SELECT * FROM scan_results WHERE scan_id=? ORDER BY id`, [scanId]); }
  async clearByHost(hostId) {
    await DB.run(`DELETE FROM scan_results WHERE scan_id IN (SELECT id FROM scans WHERE host_id=?)`, [hostId]);
    await DB.run(`DELETE FROM scans WHERE host_id=?`, [hostId]);
    return true;
  }
  async clearAll() {
    await DB.run(`DELETE FROM scan_results`);
    await DB.run(`DELETE FROM scans`);
    return true;
  }
}

function buildRepos() {
  return { projectRepo: new ProjectRepo(), hostRepo: new HostRepo(), scanRepo: new ScanRepo() };
}

module.exports = { buildRepos };
