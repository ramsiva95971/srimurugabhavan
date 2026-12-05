# RestaurantOS — Windows 11 LAN Production Deployment Guide

## 1. Architecture Overview (2 Windows 11 Computers over Ethernet LAN)
- **Computer 1 (Server + Terminal 1):** Runs Docker Desktop (`restaurantos_postgres` bound to `127.0.0.1:5433` only) and the RestaurantOS Node.js server (`0.0.0.0:3000`), which serves both `/api/v1/*` and the built React SPA (`frontend/dist`).
- **Computer 2 (Terminal 2):** Opens `http://<RESERVED_SERVER_LAN_IP>:3000` in Microsoft Edge or Google Chrome. No database or Node.js installation is needed on Computer 2.

---

## 2. Production Build Steps (Computer 1)
```powershell
cd C:\Dokumen\sri_murugabhavan
npm install
npm run prisma:generate
npm run build

cd frontend
npm install
npm run build
```

Verify `.env` on Computer 1:
- `NODE_ENV=production`
- `HOST=0.0.0.0`
- `PORT=3000`
- `SERVE_FRONTEND=true`
- Strong random `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (minimum 32 chars, no placeholder text).

---

## 3. Reserved LAN IP & Windows Firewall (Computer 1)
1. **Reserve a static IP** on your router DHCP reservation (or Windows Ethernet adapter IPv4 settings), e.g. `192.168.1.50`.
2. **Allow port 3000 on Private LAN** (run PowerShell as Administrator):
   ```powershell
   New-NetFirewallRule -DisplayName "RestaurantOS Web & API (TCP 3000)" `
     -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow -Profile Private
   ```
3. **PostgreSQL stays private:** `docker-compose.yml` binds `127.0.0.1:5433:5432`, so port 5432/5433 is **never** exposed to the LAN.

---

## 4. Prevent Sleep During Business Hours (Computer 1)
Run PowerShell as Administrator:
```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
```

---

## 5. Automatic Startup After Windows Boot (Computer 1)
1. Enable **Start Docker Desktop when you sign in to your computer** in Docker Desktop Settings.
2. `docker-compose.yml` uses `restart: unless-stopped`, so `restaurantos_postgres` starts automatically with Docker.
3. Register a Windows Task Scheduler job (or NSSM Windows Service) to run `scripts/start-production.ps1` at startup/logon (which waits up to 90s for PostgreSQL health before starting `node dist/server.js`):
   ```powershell
   $Action = New-ScheduledTaskAction -Execute "powershell.exe" `
     -Argument "-NoProfile -ExecutionPolicy Bypass -File C:\Dokumen\sri_murugabhavan\scripts\start-production.ps1"
   $Trigger = New-ScheduledTaskTrigger -AtLogOn
   $Settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 365)
   Register-ScheduledTask -TaskName "RestaurantOS-Server" -Action $Action -Trigger $Trigger -Settings $Settings -RunLevel Highest
   ```

---

## 6. Daily Backups (30-Day Retention) & Restoration
### Schedule Daily Backup (e.g. 11:30 PM)
```powershell
$Action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File C:\Dokumen\sri_murugabhavan\scripts\backup-postgres.ps1"
$Trigger = New-ScheduledTaskTrigger -Daily -At 11:30PM
Register-ScheduledTask -TaskName "RestaurantOS-DailyBackup" -Action $Action -Trigger $Trigger -RunLevel Highest
```

### Verify Backup Restoration (Safe Isolated Test DB)
```powershell
powershell -ExecutionPolicy Bypass -File C:\Dokumen\sri_murugabhavan\scripts\restore-postgres-test.ps1
```

### Full Production Restore (Emergency Only)
1. Stop the Node.js server (`RestaurantOS-Server`).
2. Restore into a fresh database or target database after taking a safety backup of current state:
   ```powershell
   cmd /c "docker compose exec -T postgres pg_restore -U restaurantos -d restaurantos_db --clean --if-exists --no-owner --no-acl < C:\Dokumen\sri_murugabhavan\backups\restaurantos_db_YYYYMMDD_HHMMss.dump"
   ```
3. Restart `RestaurantOS-Server`.

---

## 7. Multi-Computer Validation Checklist
- [ ] Computer 1 opens `http://localhost:3000` and logs in.
- [ ] Computer 2 opens `http://<RESERVED_SERVER_LAN_IP>:3000` and logs in.
- [ ] Refreshing a deep route (e.g. `http://<RESERVED_SERVER_LAN_IP>:3000/food-entry`) loads the SPA without 404.
- [ ] Simultaneous entry from Computer 1 and Computer 2 updates the shared PostgreSQL database.
- [ ] Daily closing locks the meal session across both computers.
- [ ] Rebooting Computer 1 brings up Docker PostgreSQL + RestaurantOS automatically.
