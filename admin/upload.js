import { loadMessageSlot, sampleRate, slots, wavHeaderLength } from '../experience/recordings.js?v=3';
import { publishMessage, repo } from './github-recordings.js?v=4';

const maxFileSize = 100 * 1024 * 1024;
const form = document.querySelector('form');
const slotField = document.querySelector('#slot');
const fileField = document.querySelector('#recording');
const tokenField = document.querySelector('#token');
const preview = document.querySelector('#preview');
const save = document.querySelector('#save');
const remove = document.querySelector('#delete');
const status = document.querySelector('#status');
const messageState = document.querySelector('#message-state');
const commitLink = document.querySelector('#commit');
const details = Object.fromEntries(['caller', 'description', 'transcript'].map((field) => [field, document.querySelector(`#${field}`)]));
const controls = [slotField, fileField, tokenField, ...Object.values(details)];
const sessionChanges = new Map();
let current;
let selection = 0;
let previewUrl;

const view = new URLSearchParams(location.search);
if (view.get('embedded') === '1' && window.parent !== window) {
  document.body.classList.add('embedded');
  document.documentElement.classList.add('embedded-view');
}
const initialSlot = Number(view.get('slot'));
if (slots.includes(initialSlot)) slotField.value = String(initialSlot);

function updatePreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const file = fileField.files[0];
  previewUrl = file ? URL.createObjectURL(file) : undefined;
  preview.hidden = !previewUrl;
  if (previewUrl) preview.src = previewUrl;
  else preview.removeAttribute('src');
}
fileField.addEventListener('change', updatePreview);
slotField.addEventListener('change', selectMessage);

function showCurrent(message) {
  current = message;
  const registered = Boolean(current && !current.deleted);
  details.caller.value = current?.caller_name ?? '';
  details.description.value = current?.description ?? '';
  details.transcript.value = current?.transcript ?? '';
  messageState.textContent = registered ? '음원 등록됨' : current?.deleted ? '삭제됨 · 다시 등록할 수 있습니다.' : '음원 미등록';
  save.disabled = false;
  remove.disabled = !registered;
}

async function selectMessage() {
  const requested = ++selection;
  const slot = Number(slotField.value);
  save.disabled = true;
  remove.disabled = true;
  fileField.value = '';
  updatePreview();
  messageState.textContent = '메시지 정보를 불러오는 중…';
  try {
    const message = sessionChanges.get(slot) ?? await loadMessageSlot(slot);
    if (requested === selection) showCurrent(message);
  } catch {
    if (requested === selection) messageState.textContent = '불러오지 못했습니다. 선택을 바꾸거나 새로고침해 주세요.';
  }
}
selectMessage();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const slot = Number(slotField.value);
  const file = fileField.files[0];
  const token = tokenField.value.trim();
  const deleting = event.submitter === remove;
  const registered = Boolean(current && !current.deleted);
  if (!slots.includes(slot) || !token || save.disabled || (deleting && !registered)) return;
  commitLink.hidden = true;
  status.removeAttribute('data-error');
  if (!deleting && !registered && !file) {
    status.setAttribute('data-error', '');
    status.textContent = '새 메시지에는 음성 파일이 필요합니다.';
    fileField.focus();
    return;
  }
  if (deleting && !confirm(`${slot}번 메시지를 공개 음성 사서함에서 삭제할까요?`)) return;

  tokenField.value = '';
  save.disabled = true;
  remove.disabled = true;
  controls.forEach((field) => { field.disabled = true; });

  try {
    let recording;
    let message = { deleted: true };
    if (!deleting) {
      if (file) {
        status.textContent = '음성 파일을 확인하는 중…';
        recording = await prepareRecording(file);
      }
      message = {
        caller_name: details.caller.value.trim() || '발신자 표시 제한',
        description: details.description.value.trim(),
        transcript: details.transcript.value.trim(),
        source: recording ? 'upload' : current.source,
        audioRevision: recording ? undefined : current.audioRevision,
        duration_seconds: recording?.duration ?? current.duration_seconds,
      };
    }
    status.textContent = `${slot}번 메시지 ${deleting ? '삭제' : '저장'} 중…`;
    const { commit, message: saved } = await publishMessage({ slot, message, recording: recording?.content, token });
    sessionChanges.set(slot, saved);
    showCurrent(saved);
    fileField.value = '';
    updatePreview();
    status.textContent = `${slot}번 메시지를 ${deleting ? '삭제' : '저장'}했습니다. GitHub Pages 배포가 끝나면 반영됩니다.`;
    commitLink.href = `https://github.com/${repo}/commit/${commit}`;
    commitLink.hidden = false;
  } catch (error) {
    status.setAttribute('data-error', '');
    status.textContent = error.message;
  } finally {
    controls.forEach((field) => { field.disabled = false; });
    save.disabled = false;
    remove.disabled = !current || Boolean(current.deleted);
  }
});

async function prepareRecording(file) {
  if (!file.size || file.size > maxFileSize) {
    throw new Error('100MB 이하의 비어 있지 않은 음성 파일을 선택해 주세요.');
  }

  const decoder = new AudioContext();
  let decoded;
  try {
    decoded = await decoder.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('이 파일을 읽을 수 없습니다. 브라우저에서 재생되는 MP3, WAV 또는 M4A 파일을 선택해 주세요.');
  } finally {
    await decoder.close();
  }

  const frameCount = Math.ceil(decoded.duration * sampleRate);
  if (!frameCount || frameCount * 2 + wavHeaderLength > maxFileSize) {
    throw new Error('변환한 음원이 너무 길거나 비어 있습니다. 짧은 파일을 선택해 주세요.');
  }
  const renderer = new OfflineAudioContext(1, frameCount, sampleRate);
  const source = renderer.createBufferSource();
  source.buffer = decoded;
  source.connect(renderer.destination);
  source.start();
  const mono = await renderer.startRendering();
  const wav = encodeWav(mono.getChannelData(0));
  const content = new Uint8Array(wav).toBase64?.() ?? await asBase64(wav);
  return { content, duration: frameCount / sampleRate };
}

function encodeWav(samples) {
  const byteLength = samples.length * 2;
  const wav = new ArrayBuffer(wavHeaderLength + byteLength);
  const view = new DataView(wav);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, wav.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, byteLength, true);
  for (let i = 0; i < samples.length; i++) {
    const amplitude = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(wavHeaderLength + i * 2, amplitude < 0 ? amplitude * 32768 : amplitude * 32767, true);
  }
  return wav;
}

function asBase64(wav) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('음성 파일을 변환할 수 없습니다.'));
    reader.readAsDataURL(new Blob([wav], { type: 'audio/wav' }));
  });
}
