const dialog = document.querySelector('#message-manager');
const frame = dialog.querySelector('iframe');

export function openMessageManager(messageId) {
  const admin = new URL('../admin/', import.meta.url);
  admin.searchParams.set('v', '5');
  admin.searchParams.set('embedded', '1');
  const slot = /^setup-([1-5])$/.exec(messageId ?? '');
  if (slot) admin.searchParams.set('slot', slot[1]);
  frame.src = admin.href;
  dialog.showModal();
}

frame.addEventListener('load', () => {
  frame.contentDocument?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dialog.open) dialog.close();
  });
});

dialog.addEventListener('close', () => frame.removeAttribute('src'));
