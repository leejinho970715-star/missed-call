export function downloadFromPhone(link) {
  link.addEventListener('click', (event) => {
    if (window.top === window) return;
    let hostDocument;
    try { hostDocument = window.top.document; } catch { return; }

    event.preventDefault();
    const download = hostDocument.createElement('a');
    download.href = link.href;
    download.download = link.download;
    download.hidden = true;
    hostDocument.body.append(download);
    download.click();
    download.remove();
  });
}
