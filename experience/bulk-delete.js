import { deletedMessagesFilename, loadDeletedMessages } from './recordings.js?v=8';
import { downloadFromPhone } from './file-download.js';

const dialog = document.querySelector('#bulk-delete');
const heading = dialog.querySelector('h2');
const status = dialog.querySelector('[role=status]');
const actions = dialog.querySelector('.bulk-delete-links');
const download = actions.querySelector('[download]');
let request;
let fileUrl;

downloadFromPhone(download);

function reset() {
  request?.abort();
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = undefined;
  download.removeAttribute('href');
  actions.hidden = true;
}

dialog.addEventListener('close', reset);

export function useBulkSelection({ items, screen, createElement, useState, useEffect }) {
  const [selected, setSelected] = useState(null);
  useEffect(() => setSelected(null), [screen]);
  const active = selected !== null;
  const button = (label, action, props = {}) => createElement('button', {
    type: 'button', className: 'phone-action', onClick: action, ...props,
  }, label);

  function pick(message, checked) {
    setSelected((previous) => {
      const next = new Map(previous);
      if (checked) next.set(message.id, message.audio_version ?? null);
      else next.delete(message.id);
      return next;
    });
  }

  const allVisible = active && items.length > 0 && items.every((message) => selected.has(message.id));
  const toggleVisible = () => setSelected((previous) => {
    const next = new Map(previous);
    for (const message of items) {
      if (allVisible) next.delete(message.id);
      else next.set(message.id, message.audio_version ?? null);
    }
    return next;
  });

  const controls = active || items.length > 0 ? createElement('div', { className: 'message-selection-actions' },
    active
      ? [
        button(allVisible ? '전체 해제' : '전체 선택', toggleVisible, { key: 'all', disabled: !items.length }),
        button('취소', () => setSelected(null), { key: 'cancel' }),
        button(`${selected.size}건 삭제 준비`, () => openBulkDeletion(selected), { key: 'delete', disabled: !selected.size }),
      ]
      : button('선택 삭제', () => setSelected(new Map())),
  ) : null;

  function checkbox(message, time) {
    if (!active) return null;
    return createElement('label', { className: 'message-checkbox' },
      createElement('input', {
        type: 'checkbox', checked: selected.has(message.id),
        'aria-label': `${message.caller_name} ${time} 선택`, onChange: (event) => pick(message, event.target.checked),
      }),
    );
  }

  return { active, controls, checkbox };
}

export async function openBulkDeletion(selected) {
  if (!selected.size || dialog.open) return;
  reset();
  const { signal } = request = new AbortController();
  heading.textContent = `${selected.size}건 삭제`;
  status.textContent = '삭제 파일을 준비하는 중…';
  dialog.showModal();

  try {
    const existing = await loadDeletedMessages(signal);
    if (signal.aborted) return;
    const merged = { ...existing, ...Object.fromEntries(selected) };
    fileUrl = URL.createObjectURL(new Blob([JSON.stringify(merged, null, 2) + '\n'], { type: 'application/json' }));
    download.href = fileUrl;
    download.download = deletedMessagesFilename;
    status.textContent = '삭제 파일을 올리면 두 목록에서 선택한 메시지가 사라집니다.';
    actions.hidden = false;
  } catch (error) {
    if (!signal.aborted) status.textContent = error.message || '삭제 파일을 준비하지 못했습니다.';
  }
}
