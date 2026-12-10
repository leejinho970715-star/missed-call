import { recordingPath, sampleRate, slots, wavHeaderLength } from '../experience/recordings.js';

const repo = 'leejinho970715-star/missed-call';
const api = `https://api.github.com/repos/${repo}`;
const maxFileSize = 100 * 1024 * 1024;
const form = document.querySelector('form');
const slotField = document.querySelector('#slot');
const fileField = document.querySelector('#recording');
const tokenField = document.querySelector('#token');
const preview = document.querySelector('#preview');
const submit = form.querySelector('button');
const status = document.querySelector('#status');
const commitLink = document.querySelector('#commit');
let previewUrl;

fileField.addEventListener('change', () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const file = fileField.files[0];
  previewUrl = file ? URL.createObjectURL(file) : undefined;
  preview.hidden = !previewUrl;
  if (previewUrl) preview.src = previewUrl;
  else preview.removeAttribute('src');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const slot = Number(slotField.value);
  const file = fileField.files[0];
  const token = tokenField.value.trim();
  if (!slots.includes(slot) || !file || !token || submit.disabled) return;

  tokenField.value = '';
  submit.disabled = true;
  slotField.disabled = true;
  fileField.disabled = true;
  tokenField.disabled = true;
  commitLink.hidden = true;
  status.removeAttribute('data-error');

  try {
    status.textContent = '음성 파일을 확인하는 중…';
    const content = await prepareRecording(file);
    status.textContent = `${slot}번 메시지에 업로드하는 중…`;
    const commit = await publishRecording(slot, content, token);
    status.textContent = `${slot}번 메시지 음원을 저장했습니다. GitHub Pages 배포가 끝나면 방문자가 들을 수 있습니다.`;
    commitLink.href = `https://github.com/${repo}/commit/${commit}`;
    commitLink.hidden = false;
  } catch (error) {
    status.setAttribute('data-error', '');
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
    slotField.disabled = false;
    fileField.disabled = false;
    tokenField.disabled = false;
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
  return new Uint8Array(wav).toBase64?.() ?? await asBase64(wav);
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

async function publishRecording(slot, content, token) {
  const url = `${api}/contents/${recordingPath(slot)}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const current = await fetch(`${url}?ref=main`, { headers, cache: 'no-store', redirect: 'error' });
  if (!current.ok && current.status !== 404) await failRequest(current);
  const previous = current.ok ? await current.json() : {};
  const response = await fetch(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    redirect: 'error',
    body: JSON.stringify({
      branch: 'main',
      message: `Publish voicemail recording for slot ${slot}`,
      content,
      sha: previous.sha,
    }),
  });
  if (!response.ok) await failRequest(response);
  const result = await response.json();
  return result.commit.sha;
}

async function failRequest(response) {
  if ([401, 403, 404].includes(response.status)) {
    throw new Error('GitHub가 업로드를 허용하지 않았습니다. 토큰 만료 여부와 missed-call 저장소의 Contents 쓰기 권한을 확인해 주세요.');
  }
  if (response.status === 409) {
    throw new Error('업로드 중에 저장소가 변경됐습니다. 토큰을 다시 입력하고 재시도해 주세요.');
  }
  const details = await response.json().catch(() => ({}));
  throw new Error(`GitHub 업로드 오류 (${response.status})${details.message ? ` ${details.message}` : ''}`);
}
