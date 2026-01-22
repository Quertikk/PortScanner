const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const DBSOURCE = path.join(__dirname, 'security.db');

let db;

function init() {
  db = new sqlite3.Database(DBSOURCE, (err) => {
    if (err) { console.error('DB open error', err); return; }
    db.run(`CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT)`);
    db.run(`CREATE TABLE IF NOT EXISTS hosts (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER, hostname TEXT NOT NULL, ip TEXT, FOREIGN KEY(project_id) REFERENCES projects(id))`);
    db.run(`CREATE TABLE IF NOT EXISTS scans (id INTEGER PRIMARY KEY AUTOINCREMENT, host_id INTEGER, scan_type TEXT, started_at TEXT, finished_at TEXT, status TEXT)`);
    db.run(`CREATE TABLE IF NOT EXISTS scan_results (id INTEGER PRIMARY KEY AUTOINCREMENT, scan_id INTEGER, port INTEGER, service TEXT, result TEXT)`);
  });
}

function run(sql, params=[]) {
  return new Promise((res, rej) => {
    db.run(sql, params, function(err) {
      if (err) return rej(err);
      res(this.lastID);
    });
  });
}

function all(sql, params=[]) {
  return new Promise((res, rej) => {
    db.all(sql, params, (err, rows) => {
      if (err) return rej(err);
      res(rows);
    });
  });
}

module.exports = { init, run, all };
