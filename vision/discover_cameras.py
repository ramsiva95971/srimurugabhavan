"""
Auto-discovers Hikvision NVR (DS-7616NXI-K2) on the local shop Wi-Fi,
tests channels 1..16 via RTSP substream, and saves 1 snapshot per active camera.
Reads all credentials from root .env (never hardcoded).
"""

import os
import socket
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import cv2
from dotenv import load_dotenv

ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ROOT_ENV)

SNAPSHOT_DIR = Path(__file__).resolve().parent / "snapshots"
SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)


def get_local_subnet_prefix() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        local_ip = s.getsockname()[0]
    finally:
        s.close()
    parts = local_ip.split(".")
    return ".".join(parts[:3])


def check_rtsp_port(ip: str, port: int = 554, timeout: float = 0.35) -> str | None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(timeout)
    try:
        if sock.connect_ex((ip, port)) == 0:
            return ip
    except OSError:
        pass
    finally:
        sock.close()
    return None


def find_nvr_ip() -> str | None:
    env_ip = os.getenv("NVR_IP", "").strip()
    if env_ip:
        return env_ip

    prefix = get_local_subnet_prefix()
    print(f"Scanning {prefix}.1-254 for RTSP port 554...")
    candidates = [f"{prefix}.{i}" for i in range(1, 255)]
    with ThreadPoolExecutor(max_workers=64) as pool:
        for res in pool.map(check_rtsp_port, candidates):
            if res:
                return res
    return None


def main() -> None:
    nvr_ip = find_nvr_ip()
    if not nvr_ip:
        print("No NVR/camera found on port 554. Make sure you are on the shop Wi-Fi or set NVR_IP in .env.")
        return

    user = os.getenv("NVR_USER", "admin").strip()
    password = os.getenv("NVR_PASS", "").strip()
    if not password:
        print(f"Found NVR at {nvr_ip}, but NVR_PASS is not set in .env.")
        return

    encoded_user = quote(user, safe="")
    encoded_pass = quote(password, safe="")
    max_channels = int(os.getenv("NVR_MAX_CHANNELS", "16"))

    print(f"Testing Hikvision RTSP channels 1..{max_channels} on {nvr_ip}...")
    active_channels: list[int] = []

    for ch in range(1, max_channels + 1):
        rtsp_url = f"rtsp://{encoded_user}:{encoded_pass}@{nvr_ip}:554/Streaming/Channels/{ch}02"
        cap = cv2.VideoCapture(rtsp_url)
        ok, frame = cap.read()
        cap.release()
        if ok and frame is not None:
            active_channels.append(ch)
            out_path = SNAPSHOT_DIR / f"cam_{ch}.jpg"
            cv2.imwrite(str(out_path), frame)
            print(f"  [OK] Channel {ch} -> saved {out_path}")

    print(f"\nDiscovery complete. Active channels: {active_channels}")
    print("Inspect vision/snapshots/cam_*.jpg and set CAMERA_ZONE_MAP in .env.")


if __name__ == "__main__":
    main()
