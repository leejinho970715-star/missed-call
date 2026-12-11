const dialog = document.querySelector('#message-manager');
const panel = dialog.querySelector('.message-manager-panel');

export function openMessageManager(messageId) {
  const admin = new URL('../admin/', import.meta.url);
  admin.searchParams.set('v', '10');
  admin.searchParams.set('embedded', '1');
  const slot = /^setup-([1-5])$/.exec(messageId ?? '');
  if (slot) admin.searchParams.set('slot', slot[1]);

  // A fresh frame keeps its navigation out of the phone's back history.
  const frame = document.createElement('iframe');
  frame.title = '음원 등록, 수정 및 삭제';
  frame.src = admin.href;
  frame.addEventListener('load', () => {
    frame.contentDocument?.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dialog.open) dialog.close();
    });
  });
  panel.replaceChildren(frame);
  dialog.showModal();
}

dialog.addEventListener('close', () => panel.replaceChildren());
