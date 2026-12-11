import { sampleVoicemail } from './sample-voicemail.js';
import { headerReadLimit, readRecordingMetadata, sampleRate, wavHeaderLength } from './recording-wav.js';

export const slots = [1, 2, 3, 4, 5];
const bytesPerSecond = sampleRate * 2;

export const recordingPath = (slot) => `experience/audio/message-${slot}.wav`;
const messagePath = (slot) => `experience/audio/message-${slot}.json`;
const siteUrl = (path) => new URL(`../${path}`, import.meta.url);
export const deletedMessagesFilename = 'deleted-messages.json';

export async function loadDeletedMessages(signal) {
  const response = await fetch(siteUrl(`experience/audio/${deletedMessagesFilename}`), { cache: 'no-cache', signal });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error('삭제 목록을 불러올 수 없습니다.');
  const saved = await response.json();
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('삭제 목록 형식이 올바르지 않습니다.');
  return Object.fromEntries(Object.entries(saved).filter(([id, version]) =>
    /^setup-[1-5]$/.test(id) && (typeof version === 'string' || version === null),
  ));
}

export function messageAudioVersion(saved) {
  if (!saved) return null;
  return saved.source === 'sample' ? sampleVoicemail.audio_version : `published:${saved.audioRevision}`;
}

export async function loadMessageSlot(slot, signal) {
  const options = { cache: 'no-cache', signal };
  const response = await fetch(siteUrl(recordingPath(slot)), {
    ...options, headers: { Range: `bytes=0-${headerReadLimit - 1}` },
  });
  const hasAudio = response.ok && response.headers.get('Content-Type')?.startsWith('audio/');
  if (hasAudio) {
    const metadata = readRecordingMetadata(await readHeader(response.body));
    if (metadata) return { ...metadata, source: 'upload' };
  } else {
    await response.body?.cancel();
  }

  const manifest = await fetch(siteUrl(messagePath(slot)), options);
  if (manifest.ok && manifest.headers.get('Content-Type')?.includes('json')) return manifest.json();
  await manifest.body?.cancel();
  if (hasAudio) {
    const size = Number(response.headers.get('Content-Range')?.split('/').at(-1) ?? response.headers.get('Content-Length'));
    return {
      source: 'upload',
      audioRevision: response.headers.get('ETag') ?? response.headers.get('Last-Modified') ?? String(size),
      duration_seconds: size > wavHeaderLength ? (size - wavHeaderLength) / bytesPerSecond : 0,
    };
  }
  return slot === 1 ? { ...sampleVoicemail, source: 'sample' } : null;
}

async function readHeader(stream) {
  if (!stream) return new Uint8Array();
  const reader = stream.getReader();
  const bytes = new Uint8Array(headerReadLimit);
  let offset = 0;
  try {
    while (offset < bytes.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, bytes.length - offset);
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes.subarray(0, offset);
  } finally {
    await reader.cancel();
  }
}

export async function loadPublishedMessages(messages, signal) {
  const updates = messages.map(async (message, index) => {
    try {
      const saved = await loadMessageSlot(slots[index], signal);
      if (!saved) return message;
      if (saved.deleted) return null;

      return {
        ...message,
        caller_name: saved.caller_name || message.caller_name,
        description: saved.description ?? '',
        transcript: saved.transcript ?? '',
        audio_version: messageAudioVersion(saved),
        duration_seconds: saved.duration_seconds,
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      return message;
    }
  });
  const [markers, resolved] = await Promise.all([loadDeletedMessages(signal), Promise.all(updates)]);
  return resolved.filter((message) => message &&
    !(Object.hasOwn(markers, message.id) && markers[message.id] === message.audio_version),
  );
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
