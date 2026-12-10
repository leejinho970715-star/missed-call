import { sampleVoicemail } from './sample-voicemail.js';

export const slots = [1, 2, 3, 4, 5];
export const sampleRate = 16_000;
export const wavHeaderLength = 44;
export const bytesPerSecond = sampleRate * 2;

export const recordingPath = (slot) => `experience/audio/message-${slot}.wav`;
export const messagePath = (slot) => `experience/audio/message-${slot}.json`;
const siteUrl = (path) => new URL(`../${path}`, import.meta.url);

export async function loadMessageSlot(slot, signal) {
  const options = { cache: 'no-cache', signal };
  const manifest = await fetch(siteUrl(messagePath(slot)), options);
  if (manifest.ok && manifest.headers.get('Content-Type')?.includes('json')) return manifest.json();

  const response = await fetch(siteUrl(recordingPath(slot)), { ...options, method: 'HEAD' });
  if (response.ok && response.headers.get('Content-Type')?.startsWith('audio/')) {
    const size = Number(response.headers.get('Content-Length'));
    return {
      source: 'upload',
      audioRevision: response.headers.get('ETag') ?? response.headers.get('Last-Modified') ?? String(size),
      duration_seconds: size > wavHeaderLength ? (size - wavHeaderLength) / bytesPerSecond : 0,
    };
  }
  return slot === 1 ? { ...sampleVoicemail, source: 'sample' } : null;
}

export async function loadPublishedMessages(messages, signal) {
  const resolved = await Promise.all(messages.map(async (message, index) => {
    try {
      const saved = await loadMessageSlot(slots[index], signal);
      if (!saved) return message;
      if (saved.deleted) return null;

      return {
        ...message,
        caller_name: saved.caller_name || message.caller_name,
        description: saved.description ?? '',
        transcript: saved.transcript ?? '',
        audio_version: saved.source === 'sample' ? sampleVoicemail.audio_version : `published:${saved.audioRevision}`,
        duration_seconds: saved.duration_seconds,
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      return message;
    }
  }));
  return resolved.filter(Boolean);
}

export function isPublishedRecording(id, version) {
  return /^setup-[1-5]$/.test(id) && version.startsWith('published:');
}

export async function loadPublishedRecording(id, version, signal) {
  const slot = Number(id.slice('setup-'.length));
  const url = siteUrl(recordingPath(slot));
  url.searchParams.set('v', version);
  const response = await fetch(url, { signal });
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('audio/')) {
    throw new Error('등록된 음원을 불러올 수 없습니다.');
  }
  return response.blob();
}
