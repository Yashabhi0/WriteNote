import { useCallback, useEffect, useRef, useState } from 'react';
import type { SensorState } from '../types.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function explainMicError(err: unknown): { error: string; fix: string } {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      error: 'Microphone permission was denied.',
      fix: 'Allow microphone access in your browser address bar, then retry Voice or Recording.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      error: 'No microphone was found.',
      fix: 'Connect a microphone or disable the optional Voice sensor.',
    };
  }
  return {
    error: err instanceof Error ? err.message : 'Unable to access microphone.',
    fix: 'Close apps locking your microphone or continue without Voice.',
  };
}

export interface UseVoiceOptions {
  onCommand?: (command: string) => void;
}

/**
 * Only requests the microphone when explicitly called (when Voice is chosen
 * OR when the user presses Record). When `withCommands` is true, also listens
 * for hands-free spoken commands via Web Speech API (if supported).
 */
export function useVoice({ onCommand }: UseVoiceOptions = {}) {
  const [state, setState] = useState<SensorState>({ status: 'disabled' });
  const [level, setLevel] = useState<number | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string>('');
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const keepListeningRef = useRef(false);
  const onCommandRef = useRef(onCommand);

  onCommandRef.current = onCommand;

  const stopVoice = useCallback(() => {
    keepListeningRef.current = false;
    if (recogRef.current) {
      try {
        recogRef.current.onend = null;
        recogRef.current.stop();
      } catch {
        /* ignore */
      }
      recogRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setLevel(null);
    setLastTranscript('');
    setState({ status: 'disabled' });
  }, []);

  const startSpeechCommands = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor || recogRef.current) return;

    const recog = new Ctor();
    recog.continuous = true;
    recog.interimResults = false;
    recog.lang = 'en-US';
    keepListeningRef.current = true;

    recog.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (!res.isFinal) continue;
        const phrase = res[0].transcript.trim().toLowerCase();
        if (!phrase) continue;
        setLastTranscript(phrase);
        onCommandRef.current?.(phrase);
      }
    };

    recog.onerror = () => {
      // Keep audio stream alive even if speech recognition isn't available offline
    };

    recog.onend = () => {
      if (keepListeningRef.current) {
        try {
          recog.start();
        } catch {
          /* ignore */
        }
      }
    };

    try {
      recog.start();
      recogRef.current = recog;
    } catch {
      /* ignore */
    }
  }, []);

  const startVoice = useCallback(async (withCommands = false): Promise<MediaStream | null> => {
    if (streamRef.current && streamRef.current.active) {
      if (withCommands) startSpeechCommands();
      return streamRef.current;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setState({
        status: 'error',
        error: 'Microphone API unavailable.',
        fix: 'Use a modern browser on localhost or HTTPS.',
      });
      return null;
    }
    setState({ status: 'loading' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      streamRef.current = stream;

      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const measure = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.min(1, Math.sqrt(sumSq / data.length) * 3.2);
        setLevel(rms);
        rafRef.current = requestAnimationFrame(measure);
      };
      rafRef.current = requestAnimationFrame(measure);

      if (withCommands) {
        startSpeechCommands();
      }

      setState({ status: 'ready' });
      return stream;
    } catch (err) {
      setState({ status: 'error', ...explainMicError(err) });
      return null;
    }
  }, [startSpeechCommands]);

  useEffect(() => {
    return () => stopVoice();
  }, [stopVoice]);

  return {
    voiceState: state,
    voiceLevel: level,
    lastTranscript,
    micStreamRef: streamRef,
    startVoice,
    stopVoice,
  };
}
