# Security Manager (Network Security Analyzer)

## Description
Desktop app to manage projects and hosts, run simple checks (ping, TCP connect) and store results in SQLite.

## Tech
- Electron (Node.js)
- SQLite (sqlite3 npm)

## Run
1. npm install  
2. npm start

## SOLID notes
- SRP: separate modules for DB, repos, scans, services, renderer (UI)
- OCP: add new scan strategy (class in scans.js) without changing service
- LSP: all scan strategies expose run(target, ports)
- ISP: scanner interface small and focused
- DIP: services depend on repo interfaces, not UI

## DRY notes
