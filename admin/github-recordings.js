import { messagePath, recordingPath } from '../experience/recordings.js?v=3';

export const repo = 'leejinho970715-star/missed-call';
const api = `https://api.github.com/repos/${repo}`;

export async function publishMessage({ slot, message, recording, token }) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  async function git(path, method = 'GET', body) {
    const response = await fetch(`${api}/git/${path}`, {
      method, headers, cache: 'no-store', redirect: 'error', body: JSON.stringify(body),
    });
    if (!response.ok) await failRequest(response);
    return response.json();
  }

  const { object: head } = await git('ref/heads/main');
  const parent = await git(`commits/${head.sha}`);
  const files = [];

  if (recording) {
    const blob = await git('blobs', 'POST', { content: recording, encoding: 'base64' });
    files.push({ path: recordingPath(slot), mode: '100644', type: 'blob', sha: blob.sha });
    message = { ...message, audioRevision: blob.sha };
  } else if (message.deleted) {
    const current = await git(`trees/${parent.tree.sha}?recursive=1`);
    if (current.tree.some((file) => file.path === recordingPath(slot))) {
      files.push({ path: recordingPath(slot), mode: '100644', type: 'blob', sha: null });
    }
  }

  files.push({ path: messagePath(slot), mode: '100644', type: 'blob', content: JSON.stringify(message, null, 2) + '\n' });
  const tree = await git('trees', 'POST', { base_tree: parent.tree.sha, tree: files });
  const commit = await git('commits', 'POST', {
    message: `${message.deleted ? 'Delete' : 'Save'} voicemail message ${slot}`,
    tree: tree.sha,
    parents: [head.sha],
  });
  await git('refs/heads/main', 'PATCH', { sha: commit.sha, force: false });
  return { commit: commit.sha, message };
}

async function failRequest(response) {
  const details = await response.json().catch(() => ({}));
  if ([401, 403, 404].includes(response.status)) {
    throw new Error('GitHub가 저장을 허용하지 않았습니다. 토큰 만료 여부와 missed-call 저장소의 Contents 쓰기 권한을 확인해 주세요.');
  }
  if (response.status === 409 || /fast.forward/i.test(details.message ?? '')) {
    throw new Error('저장 중에 저장소가 변경됐습니다. 페이지를 새로고침하고 다시 시도해 주세요.');
  }
  throw new Error(`GitHub 저장 오류 (${response.status})${details.message ? ` ${details.message}` : ''}`);
}
