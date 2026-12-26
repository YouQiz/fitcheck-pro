import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { DelegateType, PoseLandmarks } from '@/types/pose';

const BASE_URL = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;
const MODEL_PATH = `${BASE_URL}mediapipe/pose_landmarker_lite.task`;
const WASM_BASE = `${BASE_URL}mediapipe/wasm`;
const EXPECTED_MODEL_MIN_BYTES = 5_000_000;

export interface DetectorStatus {
  ready: boolean;
  loading: boolean;
  delegate: DelegateType | null;
  error: string | null;
  modelBytes: number | null;
}

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

async function fetchModelWithIntegrity(retries = 2): Promise<Uint8Array> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(MODEL_PATH, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!resp.ok) throw new Error(`模型 HTTP 状态异常: ${resp.status}`);
      const buffer = await resp.arrayBuffer();
      if (buffer.byteLength < EXPECTED_MODEL_MIN_BYTES) {
        throw new Error(`模型文件不完整 (${buffer.byteLength} bytes)`);
      }
      return new Uint8Array(buffer);
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('本地模型加载失败');
}

export class LocalPoseDetector {
  private landmarker: PoseLandmarker | null = null;
  private runningMode: 'IMAGE' | 'VIDEO' = 'VIDEO';
  private delegate: DelegateType | null = null;
  private modelBytes: number | null = null;
  private initPromise: Promise<DetectorStatus> | null = null;

  getStatus(): DetectorStatus {
    return {
      ready: this.landmarker !== null,
      loading: this.initPromise !== null && this.landmarker === null,
      delegate: this.delegate,
      error: null,
      modelBytes: this.modelBytes,
    };
  }

  async init(initialMode: 'IMAGE' | 'VIDEO' = 'VIDEO'): Promise<DetectorStatus> {
    if (this.landmarker) {
      await this.setRunningMode(initialMode);
      return this.getStatus();
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        const modelBuffer = await fetchModelWithIntegrity(2);
        this.modelBytes = modelBuffer.byteLength;
        const vision = await FilesetResolver.forVisionTasks(WASM_BASE);

        const tryDelegates: Array<'GPU' | 'CPU'> = isWebGLSupported()
          ? ['GPU', 'CPU']
          : ['CPU'];

        let lastErr: unknown = null;
        for (const del of tryDelegates) {
          try {
            // Create a fresh copy because MediaPipe may transfer the ArrayBuffer
            const copy = new Uint8Array(modelBuffer);
            this.landmarker = await PoseLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetBuffer: copy,
                delegate: del,
              },
              runningMode: initialMode,
              numPoses: 3, // Detect up to 3 poses so selectPrimary can cleanly filter mirrors/passersby
              minPoseDetectionConfidence: 0.45,
              minPosePresenceConfidence: 0.45,
              minTrackingConfidence: 0.45,
            });
            this.runningMode = initialMode;
            this.delegate = del;
            return {
              ready: true,
              loading: false,
              delegate: del,
              error: null,
              modelBytes: this.modelBytes,
            };
          } catch (err) {
            lastErr = err;
          }
        }

        throw lastErr ?? new Error('MediaPipe GPU 与 CPU 引擎均初始化失败');
      } catch (err) {
        this.initPromise = null;
        const message = err instanceof Error ? err.message : '姿态模型初始化异常';
        return {
          ready: false,
          loading: false,
          delegate: null,
          error: message,
          modelBytes: this.modelBytes,
        };
      }
    })();

    return this.initPromise;
  }

  async setRunningMode(mode: 'IMAGE' | 'VIDEO'): Promise<void> {
    if (!this.landmarker || this.runningMode === mode) return;
    await this.landmarker.setOptions({ runningMode: mode });
    this.runningMode = mode;
  }

  detectVideoFrame(video: HTMLVideoElement, timestampMs: number): PoseLandmarks[] {
    if (!this.landmarker || this.runningMode !== 'VIDEO') return [];
    const res = this.landmarker.detectForVideo(video, timestampMs);
    return (res.landmarks ?? []) as PoseLandmarks[];
  }

  detectImage(source: HTMLImageElement | HTMLCanvasElement): PoseLandmarks[] {
    if (!this.landmarker || this.runningMode !== 'IMAGE') return [];
    const res = this.landmarker.detect(source);
    return (res.landmarks ?? []) as PoseLandmarks[];
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.initPromise = null;
  }
}
