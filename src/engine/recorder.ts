import { recordingType } from '../lib/camera';

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!recordingType((t) => MediaRecorder.isTypeSupported(t));

export interface Recording {
  /** Ends the recording and gives the finished video. */
  stop: () => Promise<Blob>;
}

/** Films a canvas, with sound when there is a microphone track. Everything stays in memory. */
export function record(canvas: HTMLCanvasElement, mic: MediaStreamTrack | null, onError: (e: unknown) => void): Recording {
  const type = recordingType((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("this browser can't record video");
  const stream = canvas.captureStream(30);
  if (mic) stream.addTrack(mic);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data);
  };
  recorder.onerror = (e) => onError((e as Event & { error?: unknown }).error ?? e);
  const done = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start(1000); // in one-second pieces, so stopping a long clip is quick
  return {
    stop: async () => {
      if (recorder.state !== 'inactive') recorder.stop();
      await done;
      stream.getVideoTracks().forEach((t) => t.stop()); // the microphone belongs to the camera screen
      return new Blob(parts, { type: type.split(';')[0] });
    },
  };
}
