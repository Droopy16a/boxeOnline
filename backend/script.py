"""
Pose Motion Server
Streams MediaPipe landmarks via WebSocket at ~30fps.
Run: pip install fastapi uvicorn[standard] mediapipe opencv-python
Then: python server.py
"""

import asyncio
import json
import threading
from pathlib import Path
from time import monotonic
from typing import Optional

import cv2
import mediapipe as mp
import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

# ──────────────────────────────────────────────
# Config
# ──────────────────────────────────────────────
MODEL_PATH = Path(__file__).with_name("pose_landmarker_lite.task")
WS_FPS = 30
SCALE = 2.0  # world-space scale for landmarks

app = FastAPI(title="Pose Motion Server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ──────────────────────────────────────────────
# Shared state  (capture thread → WS handler)
# ──────────────────────────────────────────────
_lock = threading.Lock()
_latest: Optional[dict] = None


def _set_latest(data: dict):
    global _latest
    with _lock:
        _latest = data


def _get_latest() -> Optional[dict]:
    with _lock:
        return _latest


# ──────────────────────────────────────────────
# WebSocket connection manager
# ──────────────────────────────────────────────
class ConnectionManager:
    def __init__(self):
        self._clients: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self._clients.append(ws)

    def disconnect(self, ws: WebSocket):
        if ws in self._clients:
            self._clients.remove(ws)

    @property
    def count(self) -> int:
        return len(self._clients)


manager = ConnectionManager()


@app.websocket("/ws/pose")
async def pose_stream(websocket: WebSocket):
    await manager.connect(websocket)
    print(f"[WS] Client connected  ({manager.count} total)")
    interval = 1 / WS_FPS
    try:
        while True:
            data = _get_latest()
            if data:
                await websocket.send_text(json.dumps(data))
            await asyncio.sleep(interval)
    except (WebSocketDisconnect, Exception):
        manager.disconnect(websocket)
        print(f"[WS] Client disconnected ({manager.count} total)")


@app.get("/health")
def health():
    return {"status": "ok", "clients": manager.count}


# ──────────────────────────────────────────────
# Capture thread  (blocking OpenCV + MediaPipe)
# ──────────────────────────────────────────────
def capture_loop():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Modèle MediaPipe introuvable : {MODEL_PATH}\n"
            "Télécharge pose_landmarker_lite.task dans le dossier backend."
        )

    options = vision.PoseLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(MODEL_PATH)),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
        min_pose_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    )

    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        raise RuntimeError("Impossible d'ouvrir la webcam.")

    print("[CAP] Webcam ouverte — streaming des landmarks…")

    with vision.PoseLandmarker.create_from_options(options) as landmarker:
        start_time = monotonic()

        while cap.isOpened():
            ret, frame = cap.read()
            if not ret:
                break

            frame = cv2.flip(frame, 1)
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

            ts_ms = int((monotonic() - start_time) * 1000)
            result = landmarker.detect_for_video(mp_image, ts_ms)

            if result.pose_landmarks:
                lm = result.pose_landmarks[0]
                _set_latest(
                    {
                        "ts": ts_ms,
                        "landmarks": [
                            {
                                "x": float(l.x),
                                "y": float(l.y),
                                "z": float(l.z),
                                "v": float(l.visibility),
                            }
                            for l in lm
                        ],
                    }
                )

            # Optional: show local preview (comment out for headless)
            if result.pose_landmarks:
                h, w = frame.shape[:2]
                for conn in vision.PoseLandmarksConnections.POSE_LANDMARKS:
                    s = result.pose_landmarks[0][conn.start]
                    e = result.pose_landmarks[0][conn.end]
                    cv2.line(
                        frame,
                        (int(s.x * w), int(s.y * h)),
                        (int(e.x * w), int(e.y * h)),
                        (0, 255, 0),
                        2,
                    )

            cv2.imshow("Pose (q pour quitter)", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

    cap.release()
    cv2.destroyAllWindows()
    print("[CAP] Capture terminée.")


# ──────────────────────────────────────────────
# Entrypoint
# ──────────────────────────────────────────────
if __name__ == "__main__":
    t = threading.Thread(target=capture_loop, daemon=True)
    t.start()
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="warning")