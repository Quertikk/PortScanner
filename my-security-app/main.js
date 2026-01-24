const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const dns = require('dns').promises;

const DB = require('./db');
const Repos = require('./repositories');
const ServicesModule = require('./services');

process.on('unhandledRejection', (reason) => { console.error('Unhandled Rejection:', reason); });
process.on('uncaughtException', (err) => { console.error('Uncaught Exception:', err); });

class SecurityApp {
  constructor() {
    this.mainWindow = null;
    this.repos = null;
    this.scanService = null;
  }

  async init() {
    DB.init();
    this.repos = Repos.buildRepos();
    this.scanService = new ServicesModule.ScanService(this.repos.scanRepo);
    this.createWindow();
    this.registerIpcHandlers();
  }

  createWindow() {
    this.mainWindow = new BrowserWindow({
      width: 1000,
      height: 760,
      webPreferences: { nodeIntegration: true, contextIsolation: false }
    });
    this.mainWindow.loadFile(path.join(__dirname, 'index.html'));
    // this.mainWindow.webContents.openDevTools();
  }

  registerIpcHandlers() {
    ipcMain.handle('list-projects', async () => {
      try { return await this.repos.projectRepo.list(); } catch (e) { console.error(e); return []; }
    });

    ipcMain.handle('add-project', async (e, name) => {
      try {
        if (!name) throw new Error('name required');
        return await this.repos.projectRepo.add({ id: null, name, description: null });
      } catch (e) {
        console.error('add-project error', e);
        throw e;
      }
    });

    ipcMain.handle('list-hosts', async (e, projectId) => {
      try {
        if (!projectId) return [];
        return await this.repos.hostRepo.listByProject(projectId);
      } catch (e) {
        console.error('list-hosts error', e);
        return [];
      }
    });

    // robust add-host: validate ip or try dns.lookup
    ipcMain.handle('add-host', async (event, projectId, hostname, ip) => {
      try {
        if (!projectId) throw new Error('projectId required');
        if (!hostname) throw new Error('hostname is required');
        hostname = String(hostname).trim();
        ip = ip ? String(ip).trim() : null;

        if (ip) {
          if (!net.isIP(ip)) {
            ip = null; // invalid ip, will attempt lookup
          }
        }

        if (!ip) {
          try {
            const r = await dns.lookup(hostname);
            ip = r && r.address ? r.address : null;
          } catch (lookupErr) {
            // not fatal - we can still store hostname without ip
            ip = null;
          }
        }

        const id = await this.repos.hostRepo.add({ id: null, project_id: projectId, hostname, ip });
        return id;
      } catch (e) {
        console.error('add-host handler error', e);
        return { error: String(e) };
      }
    });

    ipcMain.handle('list-scans', async (e, hostId) => {
      try { if (!hostId) return []; return await this.repos.scanRepo.listByHost(hostId); } catch (e) { console.error(e); return []; }
    });

    ipcMain.handle('list-results', async (e, scanId) => {
      try { if (!scanId) return []; return await this.repos.scanRepo.listResults(scanId); } catch (e) { console.error(e); return []; }
    });

    ipcMain.handle('clear-history', async (e, hostId) => {
      try {
        if (!hostId) return { ok: false, error: 'hostId required' };
        await this.repos.scanRepo.clearByHost(hostId);
        return { ok: true };
      } catch (e) {
        console.error('clear-history error', e);
        return { ok: false, error: String(e) };
      }
    });

    // Run scan with custom ports array
    ipcMain.handle('run-tcp-scan', async (event, host, ports) => {
      if (!host) throw new Error('host required');
      if (!Array.isArray(ports) || ports.length === 0) {
        ports = [22,80,443,8080];
      }

      let completed = 0;
      const total = ports.length;

      const { scanId } = await this.scanService.runScan(host, ports, {
        concurrency: 150,
        timeout: 1000,
        progressCallback: (res) => {
          completed++;
          const percent = Math.round((completed / total) * 100);
          try {
            if (this.mainWindow && this.mainWindow.webContents) {
              this.mainWindow.webContents.send('scan-progress', { scanId, hostId: host.id, percent, ...res });
            }
          } catch (e) {
            console.error('Failed to send scan-progress', e);
          }
        }
      });

      try {
        if (this.mainWindow && this.mainWindow.webContents) this.mainWindow.webContents.send('scan-complete', { scanId, hostId: host.id });
      } catch (_) {}

      return scanId;
    });

    // export results to CSV
    ipcMain.handle('export-scan', async (event, scanId) => {
      try {
        if (!scanId) throw new Error('scanId required');
        const rows = await this.repos.scanRepo.listResults(scanId);
        if (!rows || rows.length === 0) throw new Error('No results to export');

        const header = 'port,result\n';
        const lines = rows.map(r => {
          const port = r.port || '';
          const text = (r.result || '').replace(/"/g, '""');
          return `${port},"${text}"`;
        });
        const csv = header + lines.join('\n');

        const { canceled, filePath } = await dialog.showSaveDialog(this.mainWindow, {
          title: 'Save scan results as CSV',
          defaultPath: `scan_${scanId}.csv`,
          filters: [{ name: 'CSV', extensions: ['csv'] }]
        });

        if (canceled || !filePath) return { ok: false, error: 'cancelled' };
        fs.writeFileSync(filePath, csv, 'utf8');
        return { ok: true, path: filePath };
      } catch (e) {
        console.error('export-scan error', e);
        return { ok: false, error: String(e) };
      }
    });
  }
}

app.whenReady().then(async () => {
  const sa = new SecurityApp();
  await sa.init();
});

app.on('window-all-closed', () => { app.quit(); });
