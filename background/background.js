chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "scroll_to_element" && request.tabId && request.uuid) {
    chrome.scripting.executeScript({
      target: { tabId: request.tabId },
      func: (targetUuid) => {
        const target = document.querySelector(`[data-ax-uuid="${targetUuid}\"]`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const orig = target.style.cssText;
          target.style.setProperty('outline', '6px solid #ff0000', 'important');
          target.style.setProperty('box-shadow', '0 0 0 5000px rgba(0,0,0,0.6)', 'important');
          target.style.setProperty('z-index', '2147483647', 'important');
          target.style.setProperty('position', 'relative', 'important');
          setTimeout(() => { target.style.cssText = orig; }, 3500);
        }
      },
      args: [request.uuid]
    });
  }
});