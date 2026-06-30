chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    collectorState: { status: "idle", count: 0, detail: "打开目标账号主页后，即可开始采集。" }
  });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "DOWNLOAD") return;
  const mime = message.mime || "text/plain;charset=utf-8";
  const url = `data:${mime},${encodeURIComponent(message.content)}`;
  chrome.downloads.download({
    url,
    filename: message.filename,
    saveAs: false
  });
});
