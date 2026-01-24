const { ipcRenderer } = require('electron');

const projectsEl = document.getElementById('projects');
const hostsEl = document.getElementById('hosts');
const scansEl = document.getElementById('scans');
const resultsEl = document.getElementById('results');
const statusEl = document.getElementById('status');

const progressEl = document.getElementById('progress');
const progressLabel = document.getElementById('progressLabel');
const exportBtn = document.getElementById('exportScan');

let currentProjectId = null;
let currentHost = null;
let currentScan = null;
let lastScanTotalPorts = 0;
let lastScanCompleted = 0;

function clearSelection(listEl) {
  Array.from(listEl.children).forEach(li => li.classList.remove('selected'));
}
function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  return String(text).replace(/[&<>"'`]/g, function (m) {
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'})[m];
  });
}
function setStatus(text) { statusEl.textContent = text; }
function setProgress(percent) {
  progressEl.value = percent;
  progressLabel.textContent = `${percent}%`;
}
function disableScanButton(flag) {
  const btn = document.getElementById('runScan');
  btn.disabled = flag;
  btn.textContent = flag ? 'Scanning...' : 'Run TCP quick scan';
}
function clearListsExcept(name) {
  if (name !== 'projects') projectsEl.innerHTML = '';
  if (name !== 'hosts') hostsEl.innerHTML = '';
  if (name !== 'scans') scansEl.innerHTML = '';
  if (name !== 'results') resultsEl.innerHTML = '';
}

// --- loaders ---
async function loadProjects() {
  try {
    const projects = await ipcRenderer.invoke('list-projects');
    projectsEl.innerHTML = '';
    for (const p of projects) {
      const li = document.createElement('li');
      li.innerHTML = `<div class="row-top"><span class="title">${escapeHtml(p.name)}</span><span class="meta">#${p.id}</span></div>`;
      li.onclick = async () => {
        currentProjectId = p.id;
        currentHost = null;
        currentScan = null;
        clearSelection(projectsEl);
        li.classList.add('selected');
        clearListsExcept('projects');
        await loadHosts(p.id);
        scansEl.innerHTML = '';
        resultsEl.innerHTML = '';
      };
      projectsEl.appendChild(li);
    }
  } catch (e) {
    console.error('loadProjects error', e);
    setStatus('Failed to load projects');
  }
}

async function loadHosts(projectId) {
  try {
    const hosts = await ipcRenderer.invoke('list-hosts', projectId);
    hostsEl.innerHTML = '';
    for (const h of hosts) {
      const li = document.createElement('li');
      const displayIp = h.ip ? escapeHtml(h.ip) : 'no ip';
      li.innerHTML = `<div class="row-top"><span class="title">${escapeHtml(h.hostname)}</span><span class="meta">${displayIp}</span></div>`;
      li.onclick = () => {
        currentHost = h;
        currentScan = null;
        clearSelection(hostsEl);
        li.classList.add('selected');
        clearListsExcept('hosts');
        loadScans(h.id);
        resultsEl.innerHTML = '';
        setProgress(0);
      };
      hostsEl.appendChild(li);
    }
  } catch (e) {
    console.error('loadHosts error', e);
    setStatus('Failed to load hosts');
  }
}

async function loadScans(hostId) {
  try {
    const scans = await ipcRenderer.invoke('list-scans', hostId);
    scansEl.innerHTML = '';
    for (const s of scans) {
      const li = document.createElement('li');
      li.innerHTML = `<div class="row-top"><span class="title">${escapeHtml(s.scan_type)}</span><span class="meta">${escapeHtml(s.status||'')}</span></div>
                      <div class="meta">${escapeHtml(s.started_at||'')}</div>`;
      li.onclick = () => {
        currentScan = s;
        clearSelection(scansEl);
        li.classList.add('selected');
        loadResults(s.id);
        setProgress(0);
      };
      scansEl.appendChild(li);
    }
  } catch (e) {
    console.error('loadScans error', e);
    setStatus('Failed to load scans');
  }
}

async function loadResults(scanId) {
  try {
    const results = await ipcRenderer.invoke('list-results', scanId);
    resultsEl.innerHTML = '';
    if (!results || results.length === 0) {
      resultsEl.innerHTML = '<li class="meta">(no results)</li>';
      return;
    }
    for (const r of results) {
      let statusText = '';
      let bannerText = '';
      if (r.result) {
        const parts = r.result.split(';');
        statusText = parts[0] ? parts[0].trim() : '';
        bannerText = parts.slice(1).join(';').trim();
      }
      const li = document.createElement('li');
      li.innerHTML = `<div class="row-top"><span class="title">Port ${r.port || '-'}</span><span class="meta">${escapeHtml(statusText)}</span></div>
                      ${bannerText ? `<div class="result-banner">${escapeHtml(bannerText)}</div>` : ''}`;
      resultsEl.appendChild(li);
    }
  } catch (e) {
    console.error('loadResults error', e);
    setStatus('Failed to load results');
  }
}

// --- events ---
document.getElementById('addProj').onclick = async () => {
  const name = document.getElementById('projName').value.trim();
  if (!name) return alert('Enter project name');
  try {
    await ipcRenderer.invoke('add-project', name);
    document.getElementById('projName').value = '';
    loadProjects();
  } catch (err) {
    console.error('add-project error', err);
    setStatus('Failed to add project');
  }
};

// Robust addHost
document.getElementById('addHost').onclick = async () => {
  try {
    if (!currentProjectId) {
      const projects = await ipcRenderer.invoke('list-projects');
      if (projects && projects.length > 0) {
        currentProjectId = projects[0].id;
      } else {
        return alert('Select or create a project first');
      }
    }

    const text = document.getElementById('hostInput').value.trim();
    if (!text) return alert('Enter hostname (optionally: hostname ip)');

    const parts = text.split(/\s+/);
    let hostname = parts[0];
    let ip = parts[1] || null;
    hostname = hostname.trim();
    if (!hostname) return alert('Hostname is empty');

    const res = await ipcRenderer.invoke('add-host', currentProjectId, hostname, ip);
    if (res && (res.id || Number(res) > 0)) {
      document.getElementById('hostInput').value = '';
      await loadHosts(currentProjectId);
      setStatus('Host added');
    } else if (res && res.error) {
      setStatus('Failed to add host: ' + res.error);
    } else {
      setStatus('Failed to add host');
    }
  } catch (err) {
    console.error('addHost error', err);
    setStatus('Error adding host: ' + (err.message || err));
  }
};

// default ports for scan
const DEFAULT_PORTS = [21,22,23,25,53,80,110,143,443,3306,3389,8080];

document.getElementById('runScan').onclick = async () => {
  try {
    if (!currentHost) return alert('Select a host first');

    disableScanButton(true);
    setStatus('Starting scan...');
    resultsEl.innerHTML = '';
    setProgress(0);
    lastScanTotalPorts = DEFAULT_PORTS.length;
    lastScanCompleted = 0;

    const scanId = await ipcRenderer.invoke('run-tcp-scan', currentHost, DEFAULT_PORTS);
    if (scanId) {
      setStatus('Scan started, id=' + scanId);
      currentScan = { id: scanId };
      await loadScans(currentHost.id);
    } else {
      setStatus('Scan start failed');
    }
  } catch (err) {
    console.error('runScan error', err);
    setStatus('Scan error: ' + (err.message || err));
  } finally {
    disableScanButton(false);
  }
};

document.getElementById('viewScans').onclick = async () => {
  if (!currentHost) return alert('Select a host to view scans');
  await loadScans(currentHost.id);
};

document.getElementById('clearHistory').onclick = async () => {
  if (!currentHost) return alert('Select a host first');
  const ok = confirm('Clear all scans and results for this host? This cannot be undone.');
  if (!ok) return;
  setStatus('Clearing history...');
  const res = await ipcRenderer.invoke('clear-history', currentHost.id);
  if (res && res.ok) {
    setStatus('History cleared');
    scansEl.innerHTML = '';
    resultsEl.innerHTML = '';
    setProgress(0);
  } else {
    setStatus('Failed to clear history');
  }
};

exportBtn.onclick = async () => {
  if (!currentScan || !currentScan.id) return alert('Select a scan to export');
  setStatus('Exporting...');
  const res = await ipcRenderer.invoke('export-scan', currentScan.id);
  if (res && res.ok) {
    setStatus('Exported to ' + res.path);
  } else {
    setStatus('Export failed: ' + (res && res.error ? res.error : 'unknown'));
  }
};

// receive progress events from main
ipcRenderer.on('scan-progress', (event, data) => {
  try {
    if (!currentScan || currentScan.id !== data.scanId) return;

    if (typeof data.percent === 'number') {
      setProgress(Number(data.percent));
    } else {
      lastScanCompleted++;
      const percent = lastScanTotalPorts ? Math.round((lastScanCompleted / lastScanTotalPorts) * 100) : 0;
      setProgress(percent);
    }

    const li = document.createElement('li');
    const statusText = data.status || '';
    const bannerText = data.banner || '';
    li.innerHTML = `<div class="row-top"><span class="title">Port ${data.port}</span><span class="meta">${escapeHtml(statusText)} (${data.elapsed}ms)</span></div>
                    ${bannerText ? `<div class="result-banner">${escapeHtml(bannerText)}</div>` : ''}`;
    resultsEl.insertBefore(li, resultsEl.firstChild);
  } catch (e) {
    console.error('scan-progress handler error', e);
  }
});

// scan complete event
ipcRenderer.on('scan-complete', (event, data) => {
  if (!currentScan || currentScan.id !== data.scanId) return;
  setProgress(100);
  setStatus('Scan complete');
  loadResults(data.scanId);
});

// initial load
loadProjects();
