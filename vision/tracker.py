"""
Live CCTV YOLOv8 Person Tracker for Hikvision DS-7616NXI-K2.
Reads camera RTSP streams and pushes tracked (x, y, role, zone, activity)
updates to the RestaurantOS backend /api/v1/vision/update endpoint.
All configuration comes from root .env.
"""

import json
import os
import time
from pathlib import Path
from urllib.parse import quote

import cv2
import requests
from dotenv import load_dotenv
from ultralytics import YOLO

ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ROOT_ENV)

ZONE_BOUNDS = {
    "KITCHEN": (10.0, 46.0, 12.0, 36.0),
    "COUNTER": (66.0, 90.0, 12.0, 36.0),
    "DINING": (12.0, 68.0, 48.0, 78.0),
    "WASH": (76.0, 92.0, 54.0, 82.0),
    "ENTRANCE": (40.0, 60.0, 82.0, 93.0),
}


def map_to_floor(zone: str, nx: float, ny: float) -> tuple[float, float]:
    min_x, max_x, min_y, max_y = ZONE_BOUNDS.get(zone, ZONE_BOUNDS["DINING"])
    fx = min_x + max(0.0, min(1.0, nx)) * (max_x - min_x)
    fy = min_y + max(0.0, min(1.0, ny)) * (max_y - min_y)
    return round(fx, 1), round(fy, 1)


def role_and_activity(zone: str) -> tuple[str, str]:
    if zone == "KITCHEN":
        return "STAFF", "Cooking"
    if zone == "COUNTER":
        return "STAFF", "Billing"
    if zone == "WASH":
        return "CUSTOMER", "Wash Area"
    if zone == "ENTRANCE":
        return "CUSTOMER", "Entering"
    return "CUSTOMER", "Dining"


def main() -> None:
    nvr_ip = os.getenv("NVR_IP", "").strip()
    user = os.getenv("NVR_USER", "admin").strip()
    password = os.getenv("NVR_PASS", "").strip()
    api_url = os.getenv("VISION_API_URL", "http://localhost:3000/api/v1/vision/update").strip()
    ingest_key = os.getenv("VISION_INGEST_KEY", "").strip()
    zone_map_raw = os.getenv("CAMERA_ZONE_MAP", '{"1":"ENTRANCE","2":"COUNTER","3":"DINING","4":"KITCHEN"}')
    model_name = os.getenv("YOLO_MODEL", "yolov8n.pt").strip()

    if not nvr_ip or not password or not ingest_key:
        print("Missing NVR_IP, NVR_PASS, or VISION_INGEST_KEY in .env.")
        return

    zone_map: dict[str, str] = json.loads(zone_map_raw)
    encoded_user = quote(user, safe="")
    encoded_pass = quote(password, safe="")

    caps: dict[str, cv2.VideoCapture] = {}
    for ch, zone in zone_map.items():
        rtsp_url = f"rtsp://{encoded_user}:{encoded_pass}@{nvr_ip}:554/Streaming/Channels/{ch}02"
        cap = cv2.VideoCapture(rtsp_url)
        if cap.isOpened():
            caps[ch] = cap
            print(f"Connected Channel {ch} ({zone})")
        else:
            print(f"Warning: Could not open Channel {ch} ({zone})")

    if not caps:
        print("No active camera streams opened. Exiting.")
        return

    model = YOLO(model_name)
    seen_entrance_ids: set[int] = set()
    visitors_today = 0

    try:
        while True:
            tracks_payload = []

            for ch, cap in caps.items():
                ok, frame = cap.read()
                if not ok or frame is None:
                    continue

                zone = zone_map[ch]
                h, w = frame.shape[:2]
                results = model.track(frame, classes=[0], persist=True, verbose=False)

                if not results or results[0].boxes is None:
                    continue

                boxes = results[0].boxes
                for idx, box in enumerate(boxes):
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    nx = ((x1 + x2) / 2.0) / max(w, 1)
                    ny = ((y1 + y2) / 2.0) / max(h, 1)
                    fx, fy = map_to_floor(zone, nx, ny)
                    role, activity = role_and_activity(zone)

                    tid = int(box.id[0].item()) if box.id is not None else idx
                    if zone == "ENTRANCE" and box.id is not None and tid not in seen_entrance_ids:
                        seen_entrance_ids.add(tid)
                        visitors_today += 1

                    tracks_payload.append(
                        {
                            "id": f"ch{ch}-{tid}",
                            "label": f"{'Staff' if role == 'STAFF' else 'Guest'} #{tid}",
                            "role": role,
                            "zone": zone,
                            "activity": activity,
                            "x": fx,
                            "y": fy,
                        }
                    )

            try:
                requests.post(
                    api_url,
                    headers={"x-vision-key": ingest_key, "Content-Type": "application/json"},
                    json={"visitorsToday": visitors_today, "tracks": tracks_payload},
                    timeout=3,
                )
            except requests.RequestException as exc:
                print(f"Push error: {exc}")

            time.sleep(0.8)
    finally:
        for cap in caps.values():
            cap.release()


if __name__ == "__main__":
    main()
