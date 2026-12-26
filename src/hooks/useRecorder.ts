import { useCallback, useEffect, useRef, useState } from 'react';

interface UseRecorderOptions {
  getCompositeCanvas: () => HTMLCanvasElement | null;
  ensureMicStream: () => Promise<MediaStream | null>;
}

export function useRecorder({ getCompositeCanvas, ensureMicStream }: UseRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const ownedAudioStreamRef = useRef<MediaStream | null>(null);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    setError(null);
    const canvas = getCompositeCanvas();
    if (!canvas) {
      setError('Recording canvas is not ready yet.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('MediaRecorder is not supported in this browser.');
      return;
    }

    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Request microphone only when user presses Record
    const micStream = await ensureMicStream();
    if (micStream) {
      micStream.getAudioTracks().forEach((t) => tracks.push(t.clone()));
      ownedAudioStreamRef.current = null;
    }

    const combined = new MediaStream(tracks);
    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

    try {
      const recorder = mimeType
        ? new MediaRecorder(combined, { mimeType })
        : new MediaRecorder(combined);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.href = url;
        a.download = `gesturepen-recording-${stamp}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        combined.getTracks().forEach((t) => t.stop());
      };

      recorder.start(250);
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setDurationSec(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setDurationSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 250);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start recording.');
      combined.getTracks().forEach((t) => t.stop());
    }
  }, [ensureMicStream, getCompositeCanvas]);

  const toggleRecording = useCallback(() => {
    if (isRecording) stopRecording();
    else void startRecording();
  }, [isRecording, startRecording, stopRecording]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (ownedAudioStreamRef.current) {
        ownedAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return {
    isRecording,
    durationSec,
    recorderError: error,
    startRecording,
    stopRecording,
    toggleRecording,
  };
}
