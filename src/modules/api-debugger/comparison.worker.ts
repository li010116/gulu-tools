import { formatJsonText } from './jsonText';

self.onmessage = ({ data }: MessageEvent<[string, string]>) => {
  try {
    self.postMessage([formatJsonText(data[0]), formatJsonText(data[1])]);
  } catch {
    // Non-JSON and malformed responses can still be compared as raw text.
    self.postMessage(null);
  }
};
