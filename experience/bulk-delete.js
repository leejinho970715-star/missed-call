import { hideMessages } from './local-deletion.js';

export function useBulkSelection({ items, screen, createElement, useState, useEffect }) {
  const [selected, setSelected] = useState(null);
  const [lastDeletion, setLastDeletion] = useState(0);
  useEffect(() => {
    setSelected(null);
    setLastDeletion(0);
  }, [screen]);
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

  const deleteSelected = () => {
    hideMessages(selected);
    setLastDeletion(selected.size);
    setSelected(null);
  };

  const controls = active || items.length > 0 ? createElement('div', { className: 'message-selection-actions' },
    active
      ? [
        button(allVisible ? '전체 해제' : '전체 선택', toggleVisible, { key: 'all', disabled: !items.length }),
        button('취소', () => setSelected(null), { key: 'cancel' }),
        button(`${selected.size}건 삭제`, deleteSelected, { key: 'delete', disabled: !selected.size }),
      ]
      : button('선택 삭제', () => { setLastDeletion(0); setSelected(new Map()); }),
  ) : null;

  const status = lastDeletion ? createElement('p', {
    className: 'message-deletion-status', role: 'status',
  }, `이 브라우저에서 ${lastDeletion}건 삭제했습니다.`) : null;

  function checkbox(message, time) {
    if (!active) return null;
    return createElement('label', { className: 'message-checkbox' },
      createElement('input', {
        type: 'checkbox', checked: selected.has(message.id),
        'aria-label': `${message.caller_name} ${time} 선택`, onChange: (event) => pick(message, event.target.checked),
      }),
    );
  }

  return { active, controls, status, checkbox };
}
