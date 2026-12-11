export const sampleRate = 16_000;
export const wavHeaderLength = 44;
export const headerReadLimit = 32_768;
export const maxUploadBytes = 25 * 1024 * 1024;
const metadataChunk = 0x554e4c50; // UNLP

export function encodeRecording(samples, message) {
  const metadata = new TextEncoder().encode(JSON.stringify(message));
  const metadataLength = metadata.length + (metadata.length % 2);
  const dataOffset = 36 + 8 + metadataLength;
  if (dataOffset > headerReadLimit) throw new Error('설명과 자막이 너무 깁니다. 내용을 줄여 주세요.');

  const audioBytes = samples.length * 2;
  const bufferLength = dataOffset + 8 + audioBytes;
  if (bufferLength > maxUploadBytes) throw new Error('GitHub에 게시할 음원이 25 MiB를 넘습니다. 더 짧은 파일을 선택해 주세요.');

  const wav = new ArrayBuffer(bufferLength);
  const view = new DataView(wav);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, bufferLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, metadataChunk);
  view.setUint32(40, metadata.length, true);
  new Uint8Array(wav, 44, metadata.length).set(metadata);
  view.setUint32(dataOffset, 0x64617461); // data
  view.setUint32(dataOffset + 4, audioBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const amplitude = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(dataOffset + 8 + i * 2, amplitude < 0 ? amplitude * 32768 : amplitude * 32767, true);
  }
  return new Blob([wav], { type: 'audio/wav' });
}

export function readRecordingMetadata(bytes) {
  if (bytes.byteLength < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645) return null;
  for (let offset = 12; offset + 8 <= bytes.byteLength;) {
    const chunk = view.getUint32(offset);
    const length = view.getUint32(offset + 4, true);
    const end = offset + 8 + length;
    if (end > bytes.byteLength || chunk === 0x64617461) break;
    if (chunk === metadataChunk) {
      try {
        const value = JSON.parse(new TextDecoder().decode(bytes.subarray(offset + 8, end)));
        return value && typeof value === 'object' ? value : null;
      } catch {
        return null;
      }
    }
    offset = end + (length % 2);
  }
  return null;
}
