const $ = (id) => document.getElementById(id);
const els = {
  keyword: $("keyword"), search: $("search"), start: $("start"), stop: $("stop"),
  status: $("status"), count: $("count"), detail: $("detail"), dot: $("dot"),
  progress: $("progress"), error: $("error"), csv: $("csv"), txt: $("txt")
};

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function showError(text = "") { els.error.textContent = text; }

function render(state = {}) {
  const running = state.status === "running";
  els.status.textContent = {
    running: "正在采集", done: "采集完成", stopped: "已停止并导出",
    error: "采集失败", idle: "等待开始"
  }[state.status] || "等待开始";
  els.count.textContent = state.count || 0;
  els.detail.textContent = state.detail || "打开目标账号主页后，即可开始采集。";
  els.dot.classList.toggle("running", running);
  els.start.classList.toggle("hidden", running);
  els.stop.classList.toggle("hidden", !running);
  els.progress.style.width = running ? `${25 + ((state.round || 0) % 10) * 7}%` :
    (state.status === "done" || state.status === "stopped" ? "100%" : "0");
}

els.search.addEventListener("click", async () => {
  const keyword = els.keyword.value.trim();
  if (!keyword) return showError("请先填写昵称或小红书号。");
  showError();
  await chrome.storage.local.set({ lastKeyword: keyword });
  const url = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_search_result_notes`;
  await chrome.tabs.create({ url });
});

els.keyword.addEventListener("keydown", (event) => {
  if (event.key === "Enter") els.search.click();
});

els.start.addEventListener("click", async () => {
  showError();
  const tab = await activeTab();
  if (!tab?.url?.startsWith("https://www.xiaohongshu.com/")) {
    return showError("请先在 Chrome 中打开目标小红书账号主页。");
  }
  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "START_COLLECTION",
      formats: { csv: els.csv.checked, txt: els.txt.checked }
    });
    if (!response?.ok) showError(response?.error || "无法开始，请刷新小红书页面后重试。");
    else window.close();
  } catch {
    showError("扩展未连接到当前页面，请刷新小红书页面后重试。");
  }
});

els.stop.addEventListener("click", async () => {
  const tab = await activeTab();
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "STOP_COLLECTION" });
  } catch {
    showError("无法连接采集页面，请回到正在采集的账号页。");
  }
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.collectorState) render(changes.collectorState.newValue);
});

(async () => {
  const saved = await chrome.storage.local.get(["lastKeyword", "collectorState"]);
  els.keyword.value = saved.lastKeyword || "";
  render(saved.collectorState);
})();
