import { loadDeletedMessages, loadMessageSlot, loadPublishedRecording, messageAudioVersion, recordingPath, slots } from '../experience/recordings.js?v=8';
import { encodeRecording, maxUploadBytes, sampleRate, wavHeaderLength } from '../experience/recording-wav.js';
import { loadSampleVoicemail } from '../experience/sample-voicemail.js';
import { downloadFromPhone } from '../experience/file-download.js';
import { hideMessages, isLocallyHidden } from '../experience/local-deletion.js';

const maxFileSize = 100 * 1024 * 1024;
const form = document.querySelector('form');
const slotField = document.querySelector('#slot');
const fileField = document.querySelector('#recording');
const preview = document.querySelector('#preview');
const save = document.querySelector('#save');
const remove = document.querySelector('#delete');
const status = document.querySelector('#status');
const messageState = document.querySelector('#message-state');
const publish = document.querySelector('#publish');
const download = document.querySelector('#download');
const details = Object.fromEntries(['caller', 'description', 'transcript'].map((field) => [field, document.querySelector(`#${field}`)]));
const controls = [slotField, fileField, ...Object.values(details)];
let current;
let selection = 0;
let previewUrl;
let publishUrl;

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
form.addEventListener('input', clearPreparedFile);
downloadFromPhone(download);

function clearPreparedFile() {
  if (!publishUrl) return;
  URL.revokeObjectURL(publishUrl);
  publishUrl = undefined;
  download.removeAttribute('href');
  publish.hidden = true;
  status.textContent = '';
}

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
  clearPreparedFile();
  fileField.value = '';
  updatePreview();
  messageState.textContent = '메시지 정보를 불러오는 중…';
  try {
    const [message, deleted] = await Promise.all([loadMessageSlot(slot), loadDeletedMessages()]);
    const id = `setup-${slot}`;
    const version = messageAudioVersion(message);
    const isDeleted = isLocallyHidden(id, version) || (Object.hasOwn(deleted, id) && deleted[id] === version);
    if (requested === selection) showCurrent(isDeleted ? { deleted: true } : message);
  } catch {
    if (requested === selection) messageState.textContent = '불러오지 못했습니다. 선택을 바꾸거나 새로고침해 주세요.';
  }
}
selectMessage();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const slot = Number(slotField.value);
  const file = fileField.files[0];
  const deleting = event.submitter === remove;
  const registered = Boolean(current && !current.deleted);
  if (!slots.includes(slot) || save.disabled || (deleting && !registered)) return;
  clearPreparedFile();
  status.removeAttribute('data-error');
  if (deleting) {
    hideMessages(new Map([[`setup-${slot}`, messageAudioVersion(current)]]));
    showCurrent({ deleted: true });
    fileField.value = '';
    updatePreview();
    status.textContent = `${slot}번 메시지를 이 브라우저에서 삭제했습니다.`;
    return;
  }
  if (!registered && !file) {
    status.setAttribute('data-error', '');
    status.textContent = '새 메시지에는 음성 파일이 필요합니다.';
    fileField.focus();
    return;
  }
  save.disabled = true;
  remove.disabled = true;
  controls.forEach((field) => { field.disabled = true; });

  try {
    status.textContent = '음성 파일을 확인하는 중…';
    const original = file ?? await (current.source === 'sample'
      ? loadSampleVoicemail()
      : loadPublishedRecording(`setup-${slot}`, `published:${current.audioRevision}`));
    const samples = await prepareRecording(original);
    const message = {
      caller_name: details.caller.value.trim() || '발신자 표시 제한',
      description: details.description.value.trim(),
      transcript: details.transcript.value.trim(),
      audioRevision: file ? crypto.randomUUID() : current.audioRevision ?? current.audio_version,
      duration_seconds: samples.length / sampleRate,
    };
    publishUrl = URL.createObjectURL(encodeRecording(samples, message));
    const filename = recordingPath(slot).split('/').at(-1);
    download.href = publishUrl;
    download.download = filename;
    status.textContent = `${slot}번 메시지 게시 파일을 준비했습니다. GitHub에서 파일 이름을 ${filename} 그대로 사용하세요.`;
    publish.hidden = false;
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
  if (!frameCount || frameCount * 2 + wavHeaderLength > maxUploadBytes) {
    throw new Error('변환한 음원이 25 MiB를 넘거나 비어 있습니다. 짧은 음성 파일을 선택해 주세요.');
  }
  const renderer = new OfflineAudioContext(1, frameCount, sampleRate);
  const source = renderer.createBufferSource();
  source.buffer = decoded;
  source.connect(renderer.destination);
  source.start();
  const mono = await renderer.startRendering();
  return mono.getChannelData(0);
}
