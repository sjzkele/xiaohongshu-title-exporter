(() => {
  if (window.__xhsTitleCollectorLoaded) return;
  window.__xhsTitleCollectorLoaded = true;

  let stopped = false;
  let running = false;
  let titles = new Map();
  let formats = { csv: true, txt: true };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const clean = (text) => (text || "").replace(/\s+/g, " ").trim();
  const invalidTitle = /^(赞|评论|收藏|分享|关注|笔记|视频|图文|加载中|暂无更多|编辑于|发布于|\d+(\.\d+)?[万wW]?|\d{1,2}[-/.]\d{1,2})$/;

  function profileName() {
    const candidates = [
      document.querySelector(".user-name"),
      document.querySelector("[class*='user-name']"),
      document.querySelector("h1"),
      document.querySelector("[class*='nickname']")
    ];
    return clean(candidates.find((el) => clean(el?.textContent))?.textContent) || "小红书账号";
  }

  function isLikelyProfile() {
    return /\/user\/profile\//.test(location.pathname) ||
      Boolean(document.querySelector("[class*='user-page'], [class*='user-detail'], .user-name"));
  }

  function titleFromCard(link) {
    let node = link;
    for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
      const preferred = node.querySelector?.(
        ".title, [class~='title'], [class*='note-title'], [class*='footer'] [class*='title']"
      );
      const preferredText = clean(preferred?.textContent);
      if (preferredText && preferredText.length <= 150 && !invalidTitle.test(preferredText)) {
        return preferredText;
      }
    }
    const aria = clean(link.getAttribute("aria-label") || link.getAttribute("title"));
    if (aria && aria.length <= 150 && !invalidTitle.test(aria)) return aria;
    return "";
  }

  function scan() {
    const links = document.querySelectorAll(
      "a[href*='/explore/'], a[href*='/discovery/item/']"
    );
    links.forEach((link) => {
      const href = link.href.split("?")[0];
      const title = titleFromCard(link);
      if (title && !titles.has(href)) titles.set(href, title);
    });
    return titles.size;
  }

  async function setState(status, detail, round = 0) {
    await chrome.storage.local.set({
      collectorState: { status, count: titles.size, detail, round, updatedAt: Date.now() }
    });
  }

  function safeFilename(value) {
    return value.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").slice(0, 80);
  }

  function download(filename, content, mime) {
    chrome.runtime.sendMessage({ type: "DOWNLOAD", filename, content, mime });
  }

  async function exportFiles(status = "done") {
    scan();
    const name = profileName();
    const stamp = new Date().toISOString().slice(0, 10);
    const base = `小红书标题_${safeFilename(name)}_${stamp}`;
    const rows = [...titles.entries()];
    if (formats.csv) {
      const quote = (v) => `"${String(v).replaceAll('"', '""')}"`;
      const csv = "\ufeff序号,标题,笔记链接\r\n" +
        rows.map(([url, title], i) => `${i + 1},${quote(title)},${quote(url)}`).join("\r\n");
      download(`${base}.csv`, csv, "text/csv;charset=utf-8");
    }
    if (formats.txt) {
      const text = `${name}｜小红书公开笔记标题\n采集日期：${stamp}\n共 ${rows.length} 篇\n\n` +
        rows.map(([, title], i) => `${i + 1}. ${title}`).join("\n");
      download(`${base}.txt`, text, "text/plain;charset=utf-8");
    }
    await setState(status, `已整理并导出 ${rows.length} 篇公开笔记标题。`);
  }

  async function collect() {
    if (running) return;
    running = true;
    stopped = false;
    titles = new Map();
    let unchanged = 0;
    let previous = -1;
    let round = 0;
    await setState("running", "正在读取当前页面并向下滚动…");

    while (!stopped && unchanged < 8 && round < 500) {
      round += 1;
      const count = scan();
      unchanged = count === previous ? unchanged + 1 : 0;
      previous = count;
      await setState("running", `已发现 ${count} 篇，连续 ${unchanged}/8 次没有新内容。`, round);
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
      await wait(1200 + Math.floor(Math.random() * 500));
    }
    running = false;
    await exportFiles(stopped ? "stopped" : "done");
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "START_COLLECTION") {
      if (!isLikelyProfile()) {
        sendResponse({ ok: false, error: "当前不像账号主页，请先进入目标账号主页。" });
        return;
      }
      if (running) {
        sendResponse({ ok: false, error: "当前页面已经在采集。" });
        return;
      }
      formats = message.formats || formats;
      collect().catch(async (error) => {
        running = false;
        await setState("error", `发生错误：${error.message}`);
      });
      sendResponse({ ok: true });
    }
    if (message?.type === "STOP_COLLECTION") {
      stopped = true;
      sendResponse({ ok: true });
    }
    return true;
  });
})();
