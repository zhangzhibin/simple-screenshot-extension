// 注入 content 并发送指令，留一帧时间让 content 注册好 listener，避免 Receiving end does not exist
async function injectAndSend(tabId, action) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  await new Promise((r) => setTimeout(r, 50));
  chrome.tabs.sendMessage(tabId, action);
}

document.getElementById('selectRegion').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await injectAndSend(tab.id, { action: 'startSelection' });
  window.close();
};

document.getElementById('fullPage').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await injectAndSend(tab.id, { action: 'fullPageScreenshot' });
  window.close();
};

document.getElementById('visibleArea').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await injectAndSend(tab.id, { action: 'visibleAreaScreenshot' });
  window.close();
};
