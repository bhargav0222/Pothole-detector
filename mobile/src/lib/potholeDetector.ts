import { Asset } from 'expo-asset';
import * as ImageManipulator from 'expo-image-manipulator';
import jpeg from 'jpeg-js';
import { toByteArray } from 'base64-js';

const MODEL_SIZE = 640;
const CONFIDENCE_THRESHOLD = 0.25;

type OrtModule = typeof import('onnxruntime-react-native');
type OrtSession = Awaited<ReturnType<OrtModule['InferenceSession']['create']>>;
type OrtTensor = InstanceType<OrtModule['Tensor']>;

let ortPromise: Promise<OrtModule> | null = null;
let sessionPromise: Promise<OrtSession> | null = null;

export interface PotholeDetection {
  label: string;
  confidence: number;
  box: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
}

export interface PotholeDetectionResult {
  isPothole: boolean;
  confidence: number;
  detections: PotholeDetection[];
}

async function loadSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await loadOrt();
      const asset = Asset.fromModule(require('../../assets/models/pothole_nano_best.onnx'));
      await asset.downloadAsync();
      const modelPath = asset.localUri || asset.uri;
      return ort.InferenceSession.create(modelPath);
    })();
  }

  return sessionPromise;
}

async function loadOrt() {
  if (!ortPromise) {
    ortPromise = import('onnxruntime-react-native');
  }

  return ortPromise;
}

async function imageToTensor(uri: string) {
  const ort = await loadOrt();
  const resized = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: MODEL_SIZE, height: MODEL_SIZE } }],
    {
      compress: 1,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }
  );

  if (!resized.base64) {
    throw new Error('Could not read image data');
  }

  const bytes = toByteArray(resized.base64);
  const decoded = jpeg.decode(bytes, { useTArray: true });
  const { data } = decoded;
  const tensorData = new Float32Array(1 * 3 * MODEL_SIZE * MODEL_SIZE);
  const channelSize = MODEL_SIZE * MODEL_SIZE;

  for (let y = 0; y < MODEL_SIZE; y += 1) {
    for (let x = 0; x < MODEL_SIZE; x += 1) {
      const pixelIndex = (y * MODEL_SIZE + x) * 4;
      const tensorIndex = y * MODEL_SIZE + x;
      tensorData[tensorIndex] = data[pixelIndex] / 255;
      tensorData[channelSize + tensorIndex] = data[pixelIndex + 1] / 255;
      tensorData[channelSize * 2 + tensorIndex] = data[pixelIndex + 2] / 255;
    }
  }

  return new ort.Tensor('float32', tensorData, [1, 3, MODEL_SIZE, MODEL_SIZE]);
}

function parseDetections(output: OrtTensor): PotholeDetection[] {
  const data = output.data as Float32Array;
  const detections: PotholeDetection[] = [];

  for (let i = 0; i + 5 < data.length; i += 6) {
    const confidence = data[i + 4];
    if (confidence < CONFIDENCE_THRESHOLD) {
      continue;
    }

    detections.push({
      label: 'pothole',
      confidence,
      box: {
        x1: data[i],
        y1: data[i + 1],
        x2: data[i + 2],
        y2: data[i + 3],
      },
    });
  }

  return detections.sort((a, b) => b.confidence - a.confidence);
}

export async function detectPotholes(uri: string): Promise<PotholeDetectionResult> {
  const session = await loadSession();
  const input = await imageToTensor(uri);
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const result = await session.run({ [inputName]: input });
  const detections = parseDetections(result[outputName] as OrtTensor);
  const confidence = detections[0]?.confidence || 0;

  return {
    isPothole: detections.length > 0,
    confidence,
    detections,
  };
}
