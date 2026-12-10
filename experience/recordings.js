export const slots = [1, 2, 3, 4, 5];
export const sampleRate = 16_000;
export const wavHeaderLength = 44;
export const bytesPerSecond = sampleRate * 2;

export const recordingPath = (slot) => `experience/audio/message-${slot}.wav`;
const recordingUrl = (slot) => new URL(`../${recordingPath(slot)}`, import.meta.url);

export async function loadPublishedMessages(messages, signal) {
  return Promise.all(messages.map(async (message, index) => {
    const slot = slots[index];
    try {
      const response = await fetch(recordingUrl(slot), { method: 'HEAD', cache: 'no-cache', signal });
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('audio/')) return message;

      const size = Number(response.headers.get('Content-Length'));
      const revision = response.headers.get('ETag') ?? response.headers.get('Last-Modified') ?? String(size);
      return {
        ...message,
        description: '',
        transcript: '',
        audio_version: `published:${revision}`,
        duration_seconds: size > wavHeaderLength ? (size - wavHeaderLength) / bytesPerSecond : 0,
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      return message;
    }
  }));
}

export function isPublishedRecording(id, version) {
  return /^setup-[1-5]$/.test(id) && version.startsWith('published:');
}

export async function loadPublishedRecording(id, version, signal) {
  const slot = Number(id.slice('setup-'.length));
  const url = recordingUrl(slot);
  url.searchParams.set('v', version);
  const response = await fetch(url, { signal });
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('audio/')) {
    throw new Error('등록된 음원을 불러올 수 없습니다.');
  }
  return response.blob();
}
