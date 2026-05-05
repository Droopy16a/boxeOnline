import { useCallback, useEffect, useRef, useState } from "react";

export interface Landmark {
  x: number; // 0-1, left→right
  y: number; // 0-1, top→bottom
  z: number; // depth (negative = toward cam)
  v: number; // visibility 0-1
}

export interface PoseData {
  ts: number;
  landmarks: Landmark[];
}

export type ConnectionState = "connecting" | "connected" | "disconnected";

interface UsePoseLandmarksOptions {
  url?: string;
  reconnectDelay?: number;
}

export function usePoseLandmarks({
  url = "ws://localhost:8000/ws/pose",
  reconnectDelay = 1500,
}: UsePoseLandmarksOptions = {}) {
  const [pose, setPose] = useState<PoseData | null>(null);
  const [status, setStatus] = useState<ConnectionState>("connecting");
  const wsRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const connect = useCallback(() => {
    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus("connected");
        console.log("[WS] Connecté au serveur de pose");
      };

      ws.onmessage = (e: MessageEvent) => {
        try {
          const data: PoseData = JSON.parse(e.data);
          setPose(data);
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setStatus("disconnected");
        timerRef.current = setTimeout(connect, reconnectDelay);
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      setStatus("disconnected");
      timerRef.current = setTimeout(connect, reconnectDelay);
    }
  }, [url, reconnectDelay]);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(timerRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  return { pose, status };
}