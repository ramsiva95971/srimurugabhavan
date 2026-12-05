# Hikvision DS-7616NXI-K2 Vision Tracker

Connects your shop's Hikvision NVR to the **Live Shop Floor Map** (`/floor-live`).

## 1. Install Python Dependencies
```bash
cd vision
pip install -r requirements.txt
```

## 2. Add Camera Config to Root `.env`
```env
NVR_IP=                # Optional: leave blank to auto-scan shop Wi-Fi
NVR_USER=admin
NVR_PASS=your_nvr_password
VISION_INGEST_KEY=your_secret_key_matching_backend
VISION_API_URL=http://localhost:3000/api/v1/vision/update
CAMERA_ZONE_MAP={"1":"ENTRANCE","2":"COUNTER","3":"DINING","4":"KITCHEN"}
```

## 3. Discover Active Cameras & Snapshots
Connect your laptop to the shop Wi-Fi and run:
```bash
python vision/discover_cameras.py
```
Check `vision/snapshots/cam_*.jpg` to see which channel is Entrance, Counter, Dining, and Kitchen, then update `CAMERA_ZONE_MAP` in `.env`.

## 4. Start Live Tracking
```bash
python vision/tracker.py
```
Open `/floor-live` (tap the **Eye** icon next to the date in the app header) — it switches from **Demo Simulation** to **Live CCTV Connected** automatically!
