import { useCallback, useEffect, useRef, useState } from 'react';
import type { SensorState } from '../types.ts';

function explainCameraError(err: unknown): { error: string; fix: string } {
  const name = err instanceof DOMException ? err.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return {
        error: 'Camera permission was denied.',
        fix: 'Click the camera/lock icon in your browser address bar, set Camera to Allow, then click Retry Camera.',
      };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return {
        error: 'No webcam was detected on this device.',
        fix: 'Plug in a USB webcam or enable the built-in camera in Windows Settings → Privacy → Camera.',
      };
    case 'NotReadableError':
    case 'TrackStartError':
      return {
        error: 'Your webcam is already in use by another app.',
        fix: 'Close Zoom, Teams, OBS, or other browser tabs using the camera, then click Retry Camera.',
      };
    case 'OverconstrainedError':
      return {
        error: 'Requested camera resolution is unsupported.',
        fix: 'Retry to fall back to the webcam default resolution.',
      };
    default:
      return {
        error: err instanceof Error ? err.message : 'Unable to start camera stream.',
        fix: 'Check camera permissions and ensure you are running on http://localhost or HTTPS.',
      };
  }
}

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestIdRef = useRef(0);
  const [state, setState] = useState<SensorState>({ status: 'idle' });
  const [resolution, setResolution] = useState<{ width: number; height: number } | null>(null);

  const stopCamera = useCallback(() => {
    // Invalidate any in-flight getUserMedia promise so a late stream cannot turn the camera back on
    requestIdRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.enabled = false;
        track.stop();
      });
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      const srcObj = video.srcObject as MediaStream | null;
      if (srcObj) {
        srcObj.getTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
        });
      }
      video.pause();
      video.srcObject = null;
    }
    setResolution(null);
    setState({ status: 'idle' });
  }, []);

  const startCamera = useCallback(async (): Promise<boolean> => {
    const reqId = ++requestIdRef.current;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setState({
        status: 'error',
        error: 'This browser does not expose camera APIs.',
        fix: 'Use a modern Chromium/Chrome, Edge, or Firefox browser over localhost or HTTPS.',
      });
      return false;
    }

    setState({ status: 'loading' });

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            // 960x540 @ 60fps ideal gives sharp display + 2-3x faster MediaPipe inference than 720p/1080p
            width: { ideal: 960 },
            height: { ideal: 540 },
            frameRate: { ideal: 60, min: 30 },
          },
          audio: false,
        });
      } catch (firstErr) {
        if (firstErr instanceof DOMException && firstErr.name === 'OverconstrainedError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw firstErr;
        }
      }

      // If the user clicked Stop Camera while permission/stream was opening, shut it off immediately
      if (reqId !== requestIdRef.current) {
        stream.getTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
        });
        return false;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
        });
      }
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
        if (reqId !== requestIdRef.current) {
          stream.getTracks().forEach((track) => {
            track.enabled = false;
            track.stop();
          });
          video.pause();
          video.srcObject = null;
          return false;
        }
        setResolution({
          width: video.videoWidth || 960,
          height: video.videoHeight || 540,
        });
      }

      setState({ status: 'ready' });
      return true;
    } catch (err) {
      if (reqId !== requestIdRef.current) return false;
      const details = explainCameraError(err);
      setState({ status: 'error', ...details });
      return false;
    }
  }, []);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
        });
      }
    };
  }, []);

  return { videoRef, cameraState: state, resolution, startCamera, stopCamera };
}
