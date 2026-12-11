const keyPrefix = 'missed-call:hidden:';
const changeEvent = 'missed-call:local-deletion';
const messageIds = ['setup-1', 'setup-2', 'setup-3', 'setup-4', 'setup-5'];
const temporary = new Map();

function readHiddenMessages() {
  const hidden = new Map();
  for (const id of messageIds) {
    try {
      const stored = localStorage.getItem(keyPrefix + id);
      if (stored !== null) hidden.set(id, JSON.parse(stored));
    } catch {
      // Keep the in-memory deletion available when storage is blocked.
    }
  }
  for (const [id, version] of temporary) hidden.set(id, version);
  return hidden;
}

export function isLocallyHidden(id, version) {
  return readHiddenMessages().get(id) === (version ?? null);
}

export function hideMessages(selected) {
  for (const [id, version] of selected) {
    if (!messageIds.includes(id)) continue;
    try {
      localStorage.setItem(keyPrefix + id, JSON.stringify(version ?? null));
      temporary.delete(id);
    } catch {
      temporary.set(id, version ?? null);
    }
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function useVisibleMessages(messages, useState, useEffect) {
  const [hidden, setHidden] = useState(readHiddenMessages);
  useEffect(() => {
    const update = (event) => {
      if (event.type === changeEvent || event.key === null || event.key?.startsWith(keyPrefix)) {
        setHidden(readHiddenMessages());
      }
    };
    window.addEventListener(changeEvent, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(changeEvent, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return messages.filter(({ id, audio_version }) => hidden.get(id) !== (audio_version ?? null));
}
