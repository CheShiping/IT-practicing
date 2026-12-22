#!/usr/bin/env node
/**
 * 基本运行验证：用真实浏览器跑一遍主流程
 *   首页 -> 题库 -> 开始练习 -> 作答 -> 判定 -> 结果页 -> 错题本 -> 统计
 * 同时收集 console 错误与未捕获异常。
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:4173";
const OUT = "build/verify";
mkdirSync(OUT, { recursive: true });

const errors = [];

// 浏览器解析顺序：CHROME_PATH → Playwright 自带版本 → 缓存里已有的任意 chromium。
// 不再写死具体版本号：Playwright 升级后会换 revision，写死必然崩。
function cachedChromium() {
  const base =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.platform === "win32"
      ? join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "ms-playwright")
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Caches", "ms-playwright")
        : join(homedir(), ".cache", "ms-playwright"));
  if (!existsSync(base)) return [];
  const rel =
    process.platform === "win32"
      ? ["chrome-win64", "chrome.exe"]
      : process.platform === "darwin"
        ? ["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"]
        : ["chrome-linux", "chrome"];
  return readdirSync(base)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))
    .map((d) => join(base, d, ...rel))
    .filter((p) => existsSync(p));
}

const attempts = [];
if (process.env.CHROME_PATH) attempts.push({ path: process.env.CHROME_PATH, label: "CHROME_PATH" });
attempts.push({ path: null, label: "Playwright 自带版本" });
for (const p of cachedChromium()) attempts.push({ path: p, label: "缓存兜底" });

let browser;
let lastError;
for (const { path, label } of attempts) {
  try {
    browser = await chromium.launch(path ? { executablePath: path } : {});
    console.log(`浏览器：${label}${path ? `（${path}）` : ""}`);
    break;
  } catch (e) {
    lastError = e;
  }
}
if (!browser) {
  console.error(
    `浏览器启动失败：${lastError?.message}\n` +
      `请运行 npx playwright install chromium，或用 CHROME_PATH 指向本机 Chrome。`,
  );
  process.exit(1);
}
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

// 静态托管下 /quiz/:id 这类动态路由由 404.html 空壳兜底，404 状态码是预期行为，不算错误
const isDynamicRouteFallback = (url) =>
  /\/quiz\/[^/]+(\?.*)?$/.test(url) || /\/topics\/[^/]+\/recite(\?.*)?$/.test(url);
page.on("requestfailed", (r) => {
  // 页面跳转会取消还在飞的请求（含 favicon），ERR_ABORTED 不是资源问题
  const why = r.failure()?.errorText ?? "";
  if (why === "net::ERR_ABORTED") return;
  errors.push(`[net] ${r.url()} ${why}`);
});
page.on("response", (r) => {
  if (r.status() >= 400 && !isDynamicRouteFallback(r.url())) {
    errors.push(`[${r.status()}] ${r.url()}`);
  }
});
page.on("console", (m) => {
  if (m.type() === "error" && !/status of 404/.test(m.text())) {
    errors.push(`[console] ${m.text()}`);
  }
});
page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));

const step = async (name, fn) => {
  process.stdout.write(`- ${name} … `);
  try {
    await fn();
    console.log("OK");
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
    errors.push(`[step:${name}] ${e.message}`);
  }
};

await step("打开首页", async () => {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("text=开始刷题", { timeout: 15000 });
  await page.screenshot({ path: `${OUT}/01-home.png`, fullPage: true });
});

await step("首页显示题库题量", async () => {
  const txt = await page.textContent("body");
  const res = await page.evaluate(() => fetch("./data/manifest.json").then((r) => r.json()));
  if (!new RegExp(String(res.totalQuestions)).test(txt)) {
    throw new Error(`未显示题库总量 ${res.totalQuestions}：${txt.slice(0, 120)}`);
  }
});

await step("打开题库选择浮层", async () => {
  await page.click("text=开始刷题");
  await page.waitForSelector("text=选题", { timeout: 15000 });
  await page.screenshot({ path: `${OUT}/02-bank-sheet.png` });
});

await step("选中科目并确认进入练习", async () => {
  await page.locator("button", { hasText: "计算机基础知识" }).first().click();
  await page.waitForSelector("text=二、题型", { timeout: 10000 });
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.waitForSelector("text=提交答案", { timeout: 45000 });
  await page.screenshot({ path: `${OUT}/03-quiz.png`, fullPage: true });
});

await step("章节列表页可用", async () => {
  await page.goto(`${BASE}/library`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=计算机基础知识", { timeout: 15000 });
  await page.screenshot({ path: `${OUT}/02b-library.png`, fullPage: true });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.click("text=开始刷题");
  await page.waitForSelector("text=选题", { timeout: 15000 });
  await page.locator("button", { hasText: "计算机基础知识" }).first().click();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.waitForSelector("text=提交答案", { timeout: 45000 });
});

await step("键盘可达并可选中", async () => {
  let hit = null;
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      return { label: el?.getAttribute("aria-label") };
    });
    if (info.label && info.label.startsWith("选项")) {
      hit = info.label;
      break;
    }
  }
  if (!hit) throw new Error("Tab 无法到达选项控件");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const selected = await page.evaluate(
    () => document.querySelectorAll('[aria-label^="选项"][aria-pressed="true"]').length,
  );
  if (!selected) throw new Error("空格键未能选中选项");
  await page.screenshot({ path: `${OUT}/04b-keyboard.png` });
});

await step("选择选项并提交", async () => {
  await page.locator('[aria-label="选项"] button').first().click();
  await page.click("text=提交答案");
  await page.waitForSelector('[role="status"]', { timeout: 10000 });
  const greens = await page.evaluate(() => {
    const box = document.querySelector('[role="status"]');
    const dot = box?.querySelector("span.rounded-full");
    const title = box?.querySelector("p.font-extrabold");
    const dd = box?.querySelector("dd");
    return {
      dot: dot ? getComputedStyle(dot).backgroundColor : null,
      title: title ? getComputedStyle(title).color : null,
      answer: dd ? getComputedStyle(dd).color : null,
    };
  });
  if (greens.dot !== "rgb(94, 200, 160)") {
    throw new Error(`答对圆点应为薄荷绿，实际 ${greens.dot}`);
  }
  if (greens.title !== "rgb(23, 131, 97)") {
    throw new Error(`「答对了」文字应为青绿，实际 ${greens.title}`);
  }
  if (greens.answer !== "rgb(23, 131, 97)") {
    throw new Error(`「正确答案」应为青绿，实际 ${greens.answer}`);
  }
  await page.screenshot({ path: `${OUT}/04-judged.png`, fullPage: true });
});

await step("进入下一题", async () => {
  await page.click("text=下一题");
  await page.waitForSelector("text=提交答案", { timeout: 10000 });
});

await step("刷新后进度保留", async () => {
  const url = page.url().split("?")[0];
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("text=提交答案", { timeout: 15000 });
  // 刷新后仍停在第 2 题（未作答），回到第 1 题应保留判定结果
  const counter = await page.textContent("body");
  if (!/第\s*2\s*\//.test(counter)) throw new Error("刷新后题号未保持：" + counter.slice(0, 80));
  await page.goto(`${url}?q=1`, { waitUntil: "networkidle" });
  await page.waitForSelector('[role="status"]', { timeout: 15000 });
  const stored = await page.evaluate(() => localStorage.getItem("msz.v1.app") || "");
  if (!stored.includes("ch1-single-1")) throw new Error("本地进度未保存");
});

await step("题号与答题卡题号一致", async () => {
  // 第 182 题是本章多选第一题：原书题号会重新从 1 计，练习序号才是 182
  const base = page.url().split("?")[0];
  if (!/\/quiz\/[^/]+$/.test(base)) throw new Error("当前不在练习页：" + page.url());
  await page.goto(`${base}?q=182`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=提交答案", { timeout: 30000 });

  const read = () =>
    page.evaluate(() => {
      const badge = document.querySelector("article span.num")?.textContent?.trim() ?? "";
      const cells = [...document.querySelectorAll('[aria-current="true"]')].map((e) =>
        (e.textContent ?? "").trim(),
      );
      const m = document.body.innerText.match(/第\s*(\d+)\s*\/\s*(\d+)\s*题/);
      return { badge, cells, pos: m ? Number(m[1]) : 0, total: m ? Number(m[2]) : 0 };
    });

  const at182 = await read();
  if (at182.pos !== 182) throw new Error(`顶部题号应为 182，实际 ${at182.pos}`);
  if (at182.badge !== "182") throw new Error(`题面题号应为 182，实际「${at182.badge}」`);
  if (!at182.cells.length) throw new Error("答题卡没有标出当前题");
  for (const c of at182.cells) {
    if (c !== "182") throw new Error(`答题卡当前格应为 182，实际「${c}」`);
  }
  await page.screenshot({ path: `${OUT}/04c-qno.png`, fullPage: true });

  // 带 ?q= 进来后翻页，不能被旧参数拽回原题
  await page.getByRole("button", { name: "上一题" }).click();
  await page.waitForTimeout(300);
  const at181 = await read();
  if (at181.pos !== 181) throw new Error(`上一题后应在 181，实际 ${at181.pos}`);
  if (at181.badge !== "181") throw new Error(`上一题后题面题号应为 181，实际「${at181.badge}」`);
});

await step("结果页答题卡按练习序号并能跳题", async () => {
  await page.getByRole("button", { name: "返回" }).click();
  await page.getByRole("button", { name: "结束并看结果" }).click();
  await page.waitForURL(/\/quiz\/[^/]+\/result/, { timeout: 15000 });
  await page.waitForSelector('button[aria-label^="第 "]', { timeout: 20000 });

  const nos = await page.$$eval('button[aria-label^="第 "]', (els) =>
    els.map((e) => Number((e.textContent ?? "").trim())),
  );
  for (let i = 0; i < nos.length; i++) {
    if (nos[i] !== i + 1) throw new Error(`答题卡应为连续序号，第 ${i + 1} 格是 ${nos[i]}`);
  }
  await page.screenshot({ path: `${OUT}/04d-result.png`, fullPage: true });
  await page
    .locator('div.card:has(button[aria-label^="第 "])')
    .first()
    .screenshot({ path: `${OUT}/04e-result-sheet.png` });
  await page
    .locator('li.card:has-text("正确答案")')
    .first()
    .screenshot({ path: `${OUT}/04f-result-item.png` });

  await page.locator('button[aria-label^="第 3 题"]').first().click();
  await page.waitForURL(/[?&]q=3(?:&|$)/, { timeout: 10000 });
  await page.waitForSelector("text=提交答案", { timeout: 30000 });
  const m = (await page.textContent("body")).match(/第\s*(\d+)\s*\/\s*\d+\s*题/);
  if (!m || Number(m[1]) !== 3) throw new Error(`点第 3 格后应停在第 3 题，实际 ${m?.[1]}`);
});

await step("错题本可用", async () => {
  await page.goto(`${BASE}/wrong`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/05-wrong.png`, fullPage: true });
});

await step("统计页可用", async () => {
  await page.goto(`${BASE}/stats`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=累计答题", { timeout: 10000 });
  await page.screenshot({ path: `${OUT}/06-stats.png`, fullPage: true });
});

await step("我的页可用", async () => {
  await page.goto(`${BASE}/profile`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=关于", { timeout: 10000 });
  await page.screenshot({ path: `${OUT}/07-profile.png`, fullPage: true });
});

await step("Office 章拆成 Word / Excel / PowerPoint 三个板块", async () => {
  await page.goto(`${BASE}/library`, { waitUntil: "networkidle" });
  await page.locator("button", { hasText: "Office 办公软件" }).first().click();
  for (const t of ["Word 文字处理", "Excel 电子表格", "PowerPoint 演示文稿"]) {
    await page.waitForSelector(`text=${t}`, { timeout: 10000 });
  }
  // 三个板块的题量之和必须等于该章总量（拆板块不能丢题）
  const check = await page.evaluate(async () => {
    const { units } = await fetch("./data/units.json").then((r) => r.json());
    const ch3 = units.filter((u) => u.chapterId === "ch3");
    const sum = (list) => list.reduce((a, u) => a + u.questionCount, 0);
    const mods = {};
    for (const u of ch3) mods[u.moduleId || "-"] = (mods[u.moduleId || "-"] || 0) + u.questionCount;
    return { total: sum(ch3), mods };
  });
  const parts = Object.values(check.mods).reduce((a, b) => a + b, 0);
  if (parts !== check.total) throw new Error(`板块题量和 ${parts} ≠ 章总量 ${check.total}`);
  await page.screenshot({ path: `${OUT}/07b-library-office.png`, fullPage: true });
});

await step("选题浮层按板块过滤题量", async () => {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.click("text=开始刷题");
  await page.waitForSelector("text=选题", { timeout: 15000 });
  await page.locator("button", { hasText: "Office 办公软件" }).first().click();
  await page.waitForSelector("text=二、板块", { timeout: 10000 });
  await page.locator("button", { hasText: "Word 文字处理" }).first().click();
  const expectWord = await page.evaluate(async () => {
    const { units } = await fetch("./data/units.json").then((r) => r.json());
    return units
      .filter((u) => u.chapterId === "ch3" && u.moduleId === "w")
      .reduce((a, u) => a + u.questionCount, 0);
  });
  const sheetText = await page.textContent("body");
  if (!new RegExp(`本次\\s*${expectWord}\\s*题`).test(sheetText)) {
    throw new Error(`Word 板块题量应为 ${expectWord}：` + sheetText.slice(0, 160));
  }
  await page.screenshot({ path: `${OUT}/07c-sheet-module.png` });
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.waitForSelector("text=提交答案", { timeout: 45000 });
  const title = await page.textContent("body");
  if (!title.includes("Word 文字处理")) throw new Error("练习标题没带板块名：" + title.slice(0, 120));
  if (!new RegExp(`/\\s*${expectWord}\\s*题`).test(title)) {
    throw new Error(`本次练习题量应为 ${expectWord}`);
  }
  await page.screenshot({ path: `${OUT}/07d-quiz-word.png`, fullPage: true });
});

await step("正确选项为清新薄荷绿", async () => {
  await page.getByRole("button", { name: "背题" }).click();
  await page.waitForTimeout(200);
  const bg = await page.evaluate(() => {
    const btn = document.querySelector('[aria-label^="选项"][aria-pressed="true"]');
    const mark = btn?.querySelector("span.num");
    return mark ? getComputedStyle(mark).backgroundColor : null;
  });
  if (bg !== "rgb(94, 200, 160)") {
    throw new Error(`正确选项字母块应为清新薄荷绿 #5EC8A0，实际 ${bg}`);
  }
  await page.getByRole("button", { name: "刷题" }).click();
  await page.screenshot({ path: `${OUT}/07e-correct-color.png`, fullPage: true });
});

await step("左右滑动切题并改为水平滑入", async () => {
  const has = await page.evaluate(() => Boolean(document.querySelector("[data-quiz-slide]")));
  if (!has) throw new Error("找不到可滑动的题目容器 data-quiz-slide");

  const pos = async () => {
    const m = (await page.textContent("body")).match(/第\s*(\d+)\s*\/\s*\d+\s*题/);
    return m ? Number(m[1]) : 0;
  };
  const swipe = async (fromX, toX) => {
    await page.evaluate(
      ([from, to]) => {
        const el = document.querySelector("[data-quiz-slide]");
        const mk = (type, x) =>
          new PointerEvent(type, {
            pointerType: "touch",
            bubbles: true,
            clientX: x,
            clientY: 240,
            pointerId: 7,
            isPrimary: true,
          });
        el.dispatchEvent(mk("pointerdown", from));
        el.dispatchEvent(mk("pointerup", to));
      },
      [fromX, toX],
    );
    await page.waitForTimeout(350);
  };

  const before = await pos();
  await swipe(330, 60);
  const afterNext = await pos();
  if (afterNext !== before + 1) throw new Error(`左滑应到第 ${before + 1} 题，实际 ${afterNext}`);
  const animNext = await page.evaluate(
    () => getComputedStyle(document.querySelector("[data-quiz-slide]")).animationName,
  );
  if (!/slide-in-right/.test(animNext)) throw new Error(`左滑应水平滑入，实际 ${animNext}`);

  await swipe(60, 330);
  const afterPrev = await pos();
  if (afterPrev !== before) throw new Error(`右滑应回到第 ${before} 题，实际 ${afterPrev}`);
  const animPrev = await page.evaluate(
    () => getComputedStyle(document.querySelector("[data-quiz-slide]")).animationName,
  );
  if (!/slide-in-left/.test(animPrev)) throw new Error(`右滑应水平滑入，实际 ${animPrev}`);

  const articleAnim = await page.evaluate(
    () => getComputedStyle(document.querySelector("article")).animationName,
  );
  if (articleAnim === "rise-in") throw new Error("题面卡仍有上浮出现动效");

  // 纵向滑动是页面滚动，不能被判成切题
  await page.evaluate(() => {
    const el = document.querySelector("[data-quiz-slide]");
    const mk = (type, y) =>
      new PointerEvent(type, {
        pointerType: "touch",
        bubbles: true,
        clientX: 200,
        clientY: y,
        pointerId: 9,
        isPrimary: true,
      });
    el.dispatchEvent(mk("pointerdown", 300));
    el.dispatchEvent(mk("pointerup", 160));
  });
  await page.waitForTimeout(200);
  const afterVertical = await pos();
  if (afterVertical !== before) {
    throw new Error(`纵向滑动不应切题，实际从第 ${before} 题到了 ${afterVertical}`);
  }

  await page.screenshot({ path: `${OUT}/07f-swipe.png`, fullPage: true });
});

await step("切题不淡出、不产生横向溢出", async () => {
  const anim = await page.evaluate(async () => {
    const el = document.querySelector("[data-quiz-slide]");
    const mk = (type, x) =>
      new PointerEvent(type, {
        pointerType: "touch",
        bubbles: true,
        clientX: x,
        clientY: 240,
        pointerId: 11,
        isPrimary: true,
      });
    el.dispatchEvent(mk("pointerdown", 330));
    el.dispatchEvent(mk("pointerup", 60));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const node = document.querySelector("[data-quiz-slide]");
    return {
      opacity: node ? getComputedStyle(node).opacity : null,
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    };
  });
  if (anim.opacity !== null && Number(anim.opacity) < 0.99) {
    throw new Error(`切题时内容不应淡出，实际 opacity ${anim.opacity}`);
  }
  if (anim.sw > anim.cw) {
    throw new Error(`切题时横向溢出 ${anim.sw - anim.cw}px`);
  }
  await page.screenshot({ path: `${OUT}/07g-no-jitter.png` });
  await page.getByRole("button", { name: "上一题" }).click();
  await page.waitForTimeout(150);
});

await step("题干配图可加载且不溢出", async () => {
  await page.evaluate(() => {
    const s = {
      id: "fig-check",
      unitIds: [],
      chapterIds: ["ch3"],
      mode: "quiz",
      title: "配图校验",
      questionIds: ["ch3-w-comprehensive-11", "ch3-w-single-11"],
      index: 0,
      answers: {},
      revealed: {},
      results: {},
      startedAt: Date.now(),
    };
    // 只替换会话，保留此前用例攒下的进度/笔记/收藏/作答留痕
    const saved = JSON.parse(localStorage.getItem("msz.v1.app") || "{}");
    localStorage.setItem(
      "msz.v1.app",
      JSON.stringify({
        ...saved,
        state: { ...(saved.state || {}), sessions: [s], current: s },
      }),
    );
  });
  await page.goto(`${BASE}/quiz/fig-check`, { waitUntil: "networkidle" });
  const img = page.locator('img[src*="figures/"]').first();
  await img.waitFor({ timeout: 10000 });
  if (!(await img.evaluate((el) => el.complete && el.naturalWidth > 200))) {
    throw new Error("配图未成功加载");
  }
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (over > 0) throw new Error(`配图导致横向溢出 ${over}px`);
  await page.screenshot({ path: `${OUT}/09-figure.png`, fullPage: true });
});

await step("专题册目录可进入", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("text=专项背诵", { timeout: 15000 });
  // 首页的「专项背诵」是小节标题，真正能点的是它下面那张卡，按 href 点更稳
  await page.locator('a[href$="/topics"]').first().click();
  // 等专题页自己的链接，别被首页卡片上的「已上线」骗过去
  await page.waitForSelector('a[href$="/topics/t4"]', { timeout: 15000 });

  const body = await page.textContent("body");
  for (const t of ["简答题专项", "计算题专项", "设计题专项", "综合题专项"]) {
    if (!body.includes(t)) throw new Error(`目录缺少 ${t}`);
  }
  if (!body.includes("已上线")) throw new Error("已上线册子缺少「已上线」标记");
  await page.screenshot({ path: `${OUT}/10-topics.png`, fullPage: true });

  await page.click("text=简答题专项");
  await page.waitForSelector("text=计算机软硬件基础", { timeout: 15000 });
  const groups = await page.locator('a[href*="/recite?g="]').count();
  if (groups !== 7) throw new Error(`板块数应为 7，实际 ${groups}`);
  await page.screenshot({ path: `${OUT}/11-topic-groups.png`, fullPage: true });
});

await step("背题卡默认不露答案", async () => {
  await page.goto(`${BASE}/topics/t4/recite?g=t4-g1`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=第 1 题", { timeout: 15000 });

  const before = await page.textContent("body");
  if (before.includes("电竞选手")) throw new Error("未点开就出现了口诀，答案漏了");
  if (before.includes("第一阶段：采用电子管")) throw new Error("未点开就出现了要点");

  await page.click("text=先在心里答一遍，再对答案");
  await page.waitForSelector("text=电竞选手", { timeout: 10000 });

  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (over > 0) throw new Error(`背题卡横向溢出 ${over}px`);
  await page.screenshot({ path: `${OUT}/12-recite-card.png`, fullPage: true });
});

await step("背题自评写入本地进度", async () => {
  await page.click("text=记住了");
  await page.waitForSelector("text=第 2 题", { timeout: 10000 });
  const kicked = await page.textContent("body");
  if (!kicked.includes("已记住 1")) {
    throw new Error(`标记后应显示「已记住 1」：${kicked.slice(0, 160)}`);
  }
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("text=第 1 题", { timeout: 15000 });
  const after = await page.textContent("body");
  if (!after.includes("已记住 1")) throw new Error("刷新后自评记录丢失");
  await page.screenshot({ path: `${OUT}/13-recite-progress.png` });
});

await step("速览长页齐全且不溢出", async () => {
  await page.goto(`${BASE}/topics/t4/read`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=第 54 题", { timeout: 10000 }).catch(() => {});
  const arts = await page.locator("article").count();
  if (arts !== 54) throw new Error(`速览页应有 54 题，实际 ${arts}`);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) throw new Error(`速览页横向溢出 ${overflow}px`);

  const figs = await page.locator('img[src*="t4-short-"]').count();
  if (figs !== 6) throw new Error(`速览页应有 6 张原书图，实际 ${figs}`);
  const loaded = await page
    .locator('img[src*="t4-short-7"]')
    .evaluate((el) => el.complete && el.naturalWidth > 200);
  if (!loaded) throw new Error("原书图未成功加载");
  await page.screenshot({ path: `${OUT}/14-read.png`, fullPage: true });
});

await step("计算题专项答案标本站补算", async () => {
  await page.goto(`${BASE}/topics/t2/read`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=进制转换", { timeout: 15000 });

  const arts = await page.locator("article").count();
  if (arts !== 50) throw new Error(`计算题速览应有 50 题，实际 ${arts}`);

  const body = await page.textContent("body");
  if (!body.includes("本站补算")) throw new Error("补算答案未标注「本站补算」");
  if (!body.includes("180,000") && !body.includes("300 倍")) {
    throw new Error("压缩比一题答案缺失");
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) throw new Error(`计算题速览横向溢出 ${overflow}px`);
  await page.screenshot({ path: `${OUT}/15-calc-read.png`, fullPage: true });
});

await step("计算题背题卡给出答案与公式", async () => {
  await page.goto(`${BASE}/topics/t2/recite?g=t2-g1`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=第 1 题", { timeout: 15000 });

  const before = await page.textContent("body");
  // 「按位权展开」在本组公式里就有，别用它判答案；用本题算式里的独有片段
  if (before.includes("16 + 8 + 2")) throw new Error("未点开就出现了答案");

  await page.click("text=先在心里答一遍，再对答案");
  await page.waitForSelector("text=16 + 8 + 2", { timeout: 10000 });
  const after = await page.textContent("body");
  if (!after.includes("26")) throw new Error("答案 26 未显示");
  if (!after.includes("本站补算")) throw new Error("答案未标「本站补算」");
  if (!after.includes("本组公式与方法")) throw new Error("缺少本组公式入口");
  await page.screenshot({ path: `${OUT}/16-calc-recite.png`, fullPage: true });
});

await step("原书图点开可放大到可读宽度", async () => {
  await page.goto(`${BASE}/topics/t4/read`, { waitUntil: "networkidle" });
  await page.locator('img[src*="t4-short-28"]').first().click();
  await page.waitForTimeout(500);

  const info = await page.evaluate(() => {
    const img = document.querySelector('[role="dialog"] img');
    if (!img) return null;
    return {
      cw: Math.round(img.getBoundingClientRect().width),
      nw: img.naturalWidth,
      canPan: img.parentElement.scrollWidth > img.parentElement.clientWidth,
    };
  });
  if (!info) throw new Error("弹层里没有图");
  if (info.cw < 700) throw new Error(`弹层图片只有 ${info.cw}px 宽，等于没放大`);
  if (!info.canPan) throw new Error("宽图应可横向拖动");
  await page.screenshot({ path: `${OUT}/17-figure-dialog.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
});

await step("设计题册 25 例可按例背并出流程图", async () => {
  await page.goto(`${BASE}/topics/t1`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=冒泡排序", { timeout: 15000 });
  const groups = await page.locator('a[href*="/recite?g="]').count();
  if (groups !== 11) throw new Error(`设计题册板块应为 11，实际 ${groups}`);

  await page.goto(`${BASE}/topics/t1/recite?g=t1-g6`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=第 5 题", { timeout: 15000 });
  const before = await page.textContent("body");
  if (before.includes("sum = 15")) throw new Error("未点开就出现了答案");

  await page.click("text=先在心里答一遍，再对答案");
  await page.waitForSelector("text=sum = 15", { timeout: 10000 });
  const img = page.locator('img[src*="t1-g6-1"]').first();
  await img.waitFor({ timeout: 10000 });
  // 图是 lazy 的，先滚到它再判加载
  await img.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  if (!(await img.evaluate((el) => el.complete && el.naturalWidth > 200))) {
    throw new Error("设计题例题流程图未加载");
  }
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (over > 0) throw new Error(`设计题背题卡溢出 ${over}px`);
  await page.screenshot({ path: `${OUT}/18-design-recite.png`, fullPage: true });
});

await step("综合题册 26 题带操作要求与参考答案", async () => {
  await page.goto(`${BASE}/topics/t3`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Excel 综合应用题", { timeout: 15000 });

  await page.goto(`${BASE}/topics/t3/read`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=PowerPoint 综合应用题", { timeout: 15000 });
  const arts = await page.locator("article").count();
  if (arts !== 26) throw new Error(`综合题速览应有 26 题，实际 ${arts}`);
  const body = await page.textContent("body");
  if (!body.includes("操作要求")) throw new Error("缺少「操作要求」块");
  if (!body.includes("VLOOKUP")) throw new Error("参考答案缺失");

  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (over > 0) throw new Error(`综合题速览横向溢出 ${over}px`);
  await page.screenshot({ path: `${OUT}/19-t3-read.png`, fullPage: true });
});

await step("背题卡左右滑动切题（触屏）", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/topics/t4/recite?g=t4-g1`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=第 1 题", { timeout: 15000 });

  const swipe = async (fromX, toX) => {
    await page.evaluate(
      ({ a, b }) => {
        const el = document.querySelector("[data-recite-slide]");
        const mk = (type, x) =>
          new PointerEvent(type, {
            pointerType: "touch",
            bubbles: true,
            clientX: x,
            clientY: 240,
            pointerId: 21,
            isPrimary: true,
          });
        el.dispatchEvent(mk("pointerdown", a));
        el.dispatchEvent(mk("pointerup", b));
      },
      { a: fromX, b: toX },
    );
    await page.waitForTimeout(260);
  };

  // 左滑 → 下一题
  await swipe(330, 60);
  let t = await page.textContent("body");
  if (!t.includes("第 2 题")) throw new Error("左滑未切到第 2 题");

  // 右滑 → 上一题
  await swipe(60, 330);
  t = await page.textContent("body");
  if (!t.includes("第 1 题")) throw new Error("右滑未回到第 1 题");

  // 纵向滑动不该切题
  await page.evaluate(() => {
    const el = document.querySelector("[data-recite-slide]");
    const mk = (type, x, y) =>
      new PointerEvent(type, {
        pointerType: "touch",
        bubbles: true,
        clientX: x,
        clientY: y,
        pointerId: 22,
        isPrimary: true,
      });
    el.dispatchEvent(mk("pointerdown", 200, 200));
    el.dispatchEvent(mk("pointerup", 190, 420));
  });
  await page.waitForTimeout(200);
  t = await page.textContent("body");
  if (!t.includes("第 1 题")) throw new Error("纵向滑动误切了题");

  const box = await page.evaluate(() => {
    const node = document.querySelector("[data-recite-slide]");
    return {
      opacity: node ? getComputedStyle(node).opacity : null,
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    };
  });
  if (box.opacity !== null && Number(box.opacity) < 0.99) {
    throw new Error(`切题时内容不应淡出，实际 opacity ${box.opacity}`);
  }
  if (box.sw > box.cw) throw new Error(`滑动后横向溢出 ${box.sw - box.cw}px`);
  await page.screenshot({ path: `${OUT}/22-recite-swipe.png` });
});

await step("专题页逐级退出：题目→册页→专项分类", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/topics/t4/recite?g=t4-g1`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=第 1 题", { timeout: 15000 });

  const path = () => new URL(page.url()).pathname;
  const back = async () => {
    await page.getByRole("button", { name: "返回" }).click();
    await page.waitForTimeout(350);
  };

  await back();
  if (!path().endsWith("/topics/t4")) throw new Error(`题目返回应到册页，实际 ${path()}`);
  await page.waitForSelector("text=计算机软硬件基础", { timeout: 10000 });

  await back();
  if (!path().endsWith("/topics")) throw new Error(`册页返回应到专项分类，实际 ${path()}`);

  await back();
  if (!path().endsWith("/library")) throw new Error(`专项分类返回应到题库，实际 ${path()}`);

  // 再按浏览器后退，不应该又掉回题目里
  await page.goBack();
  await page.waitForTimeout(400);
  if (/\/recite/.test(path())) throw new Error(`浏览器后退又回到了题目页 ${path()}`);
  await page.screenshot({ path: `${OUT}/24-back-chain.png` });
});

await step("800题大专题：14章、按题型开练、插图可加载", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/library`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=800题", { timeout: 10000 });
  await page.click("text=800题");
  await page.waitForURL("**/sichuan", { timeout: 10000 });
  await page.waitForSelector("[data-sc-chapter]", { timeout: 10000 });

  const chapters = await page.locator("[data-sc-chapter]").count();
  if (chapters !== 14) throw new Error(`应显示 14 章，实际 ${chapters}`);
  await page.screenshot({ path: `${OUT}/26-sichuan-chapters.png`, fullPage: true });

  // 第 3 章有配图单选：进练习后图要真的加载出来，且不横向溢出
  const single = page
    .locator("[data-sc-chapter='sc3']")
    .getByRole("button", { name: "开始" })
    .first();
  await single.click();
  await page.waitForSelector("text=第 1 / 59 题", { timeout: 15000 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 1) throw new Error(`390px 横向溢出 ${overflow}px`);
  await page.screenshot({ path: `${OUT}/27-sichuan-quiz.png` });

  // 数据层核对：题量、章节数、图片真实存在
  const meta = await page.evaluate(async (base) => ({
    report: await fetch(`${base}/data/sichuan/report.json`).then((r) => r.json()),
    units: await fetch(`${base}/data/sichuan/units.json`).then((r) => r.json()),
  }), BASE);
  if (meta.report.total !== 1062) throw new Error(`题量应为 1062，实际 ${meta.report.total}`);
  if (meta.report.chapters.length !== 14) throw new Error("章节报告不是 14 章");
  if (meta.units.units.length < 60) throw new Error(`题型小节过少：${meta.units.units.length}`);
  const fig = await page.evaluate(async (base) => {
    const c = await fetch(`${base}/data/chapters/sc3.json`).then((r) => r.json());
    const q = c.questions.find((x) => x.figure);
    if (!q) return null;
    const res = await fetch(`${base}/${q.figure.src}`);
    return { status: res.status, type: res.headers.get("content-type") };
  }, BASE);
  if (!fig || fig.status !== 200 || !fig.type?.includes("image")) {
    throw new Error(`配图未加载：${JSON.stringify(fig)}`);
  }
});

await step("800题作答后章节已练数增加且重做有留痕", async () => {
  // 接上一条用例：当前停在 sc3 单选练习第 1 题
  await page.locator('[aria-label^="选项 "]').first().click();
  await page.getByRole("button", { name: "提交答案" }).click();
  await page.waitForSelector('[role="status"]', { timeout: 10000 });
  const qid = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("msz.v1.app") || "{}").state || {};
    return s.current?.questionIds?.[0] ?? "";
  });
  if (!qid.startsWith("sc3-")) throw new Error(`当前不是 800 题：${qid}`);

  await page.goto(`${BASE}/sichuan`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-sc-chapter='sc3']", { timeout: 10000 });
  const chapter = await page.locator("[data-sc-chapter='sc3']").innerText();
  const m = chapter.match(/已练\s*(\d+)/);
  if (!m || Number(m[1]) < 1) throw new Error(`第3章已练数应≥1，实际「${chapter.slice(0, 80)}」`);
  const unitLine = await page.locator("[data-sc-chapter='sc3'] li").first().innerText();
  if (!/已练\s*[1-9]/.test(unitLine)) throw new Error(`小节已练数未增加：${unitLine}`);
  await page.locator("[data-sc-chapter='sc3']").screenshot({
    path: `${OUT}/30b-sichuan-progress-list.png`,
  });

  // 重开同一小节，题面应显示上次作答
  await page.locator("[data-sc-chapter='sc3']").getByRole("button", { name: "开始" }).first().click();
  await page.waitForSelector("text=提交答案", { timeout: 15000 });
  const strip = await page.locator("[data-last-answer]").first().textContent();
  if (!strip || !/上次作答/.test(strip)) throw new Error(`800题重做没有留痕：${strip ?? "（无）"}`);
  const badCell = await page.locator('button[aria-label^="第 1 题"]').first().getAttribute("aria-label");
  if (!badCell?.includes("上次答错")) throw new Error(`答题卡未标明上次答错：${badCell}`);
  const badBg = await page
    .locator('button[aria-label^="第 1 题"]')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  if (badBg !== "rgb(253, 238, 235)") {
    throw new Error(`上次答错格应为浅红底，实际 ${badBg}`);
  }
  if (!(await page.getByText("上次答错").count())) throw new Error("答题卡缺少「上次答错」图例");
  await page.screenshot({ path: `${OUT}/30-sichuan-progress.png`, fullPage: true });
  await page.getByRole("button", { name: "答题卡" }).first().click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${OUT}/30c-answer-sheet-history.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
});

await step("800题判断题按对错选择自动判分", async () => {
  await page.goto(`${BASE}/sichuan`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-sc-chapter='sc1']", { timeout: 10000 });
  await page
    .locator("[data-sc-chapter='sc1'] li", { hasText: "判断题" })
    .getByRole("button", { name: "开始" })
    .click();
  await page.waitForSelector("article.card", { timeout: 15000 });
  const body = await page.textContent("body");
  if (/先在纸上作答|看参考答案/.test(body)) throw new Error("判断题仍走主观自评");
  const opts = page.getByRole("button", { name: /^选项 / });
  if ((await opts.count()) !== 2) throw new Error(`判断题应有 2 个选项，实际 ${await opts.count()}`);
  const optionText = (await opts.allInnerTexts()).join(" | ");
  if (!optionText.includes("正确") || !optionText.includes("错误")) {
    throw new Error(`判断题选项应为正确/错误：${optionText}`);
  }
  await opts.first().click();
  await page.getByRole("button", { name: "提交答案" }).click();
  await page.waitForSelector('[role="status"]', { timeout: 10000 });
  const verdict = await page.locator('[role="status"]').innerText();
  if (!/答对了|答错了/.test(verdict)) throw new Error(`判断题未自动判定：${verdict}`);
  await page.screenshot({ path: `${OUT}/31-judge-tf.png`, fullPage: true });
});

await step("重做同组题保留上次作答留痕且仍可重做", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.click("text=开始刷题");
  await page.waitForSelector("text=选题", { timeout: 15000 });
  await page.locator("button", { hasText: "计算机基础知识" }).first().click();
  await page.waitForSelector("text=二、题型", { timeout: 10000 });
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.waitForSelector("text=提交答案", { timeout: 45000 });

  const strip = await page.locator("[data-last-answer]").first().textContent();
  if (!strip || !/上次作答/.test(strip) || !/已练\s*1\s*次/.test(strip)) {
    throw new Error(`题面未显示上次作答留痕：${strip ?? "（没有该元素）"}`);
  }
  const cell = await page.locator('button[aria-label^="第 1 题"]').first().getAttribute("aria-label");
  if (!cell?.includes("上次答对")) throw new Error(`答题卡未标明上次答对：${cell}`);
  const goodBg = await page
    .locator('button[aria-label^="第 1 题"]')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  if (goodBg !== "rgb(230, 246, 239)") {
    throw new Error(`上次答对格应为浅绿底，实际 ${goodBg}`);
  }
  const optDisabled = await page.evaluate(
    () => document.querySelector('[aria-label^="选项 "]')?.disabled ?? true,
  );
  if (optDisabled) throw new Error("留痕后选项仍被禁用");
  await page.locator('[aria-label^="选项 "]').first().click();
  const canSubmit = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "提交答案",
    );
    return !btn?.disabled;
  });
  if (!canSubmit) throw new Error("留痕后不能重新作答");

  // 留一组笔记与收藏，下一步验证定向清除不会误删
  await page.getByRole("button", { name: "收藏本题" }).first().click();
  await page.getByRole("button", { name: "笔记" }).first().click();
  await page.locator('textarea[aria-label="笔记内容"]').fill("清除答题记录后我还在");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await page.screenshot({ path: `${OUT}/28-answer-history.png`, fullPage: true });
});

await step("清除答题记录只清作答明细", async () => {
  await page.goto(`${BASE}/profile`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=关于", { timeout: 10000 });
  const before = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("msz.v1.app") || "{}").state || {};
    return {
      notes: Object.keys(s.notes || {}).length,
      favorites: (s.favorites || []).length,
    };
  });
  if (!before.notes || !before.favorites) throw new Error(`前置笔记/收藏未就绪：${JSON.stringify(before)}`);

  await page.getByRole("button", { name: "清除答题记录" }).click();
  await page.getByRole("button", { name: "确认清除" }).click();
  await page.waitForTimeout(300);

  const after = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("msz.v1.app") || "{}").state || {};
    return {
      log: Object.keys(s.answerLog || {}).length,
      progress: Object.keys(s.progress || {}).length,
      wrong: Object.keys(s.wrongBook || {}).length,
      sessions: (s.sessions || []).length,
      notes: Object.keys(s.notes || {}).length,
      favorites: (s.favorites || []).length,
    };
  });
  if (after.log || after.progress || after.wrong || after.sessions) {
    throw new Error(`答题记录未清空：${JSON.stringify(after)}`);
  }
  if (after.notes !== before.notes || after.favorites !== before.favorites) {
    throw new Error(`笔记/收藏被误删：${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  }
  if (!/0\s*题记录/.test(await page.textContent("body"))) throw new Error("我的页记录数未归零");

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.click("text=开始刷题");
  await page.waitForSelector("text=选题", { timeout: 15000 });
  await page.locator("button", { hasText: "计算机基础知识" }).first().click();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.waitForSelector("text=提交答案", { timeout: 45000 });
  if (await page.locator("[data-last-answer]").count()) throw new Error("清除后重做仍显示上次作答");
  await page.screenshot({ path: `${OUT}/29-clear-records.png`, fullPage: true });
});

await step("桌面端布局", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("text=开始刷题", { timeout: 10000 });
  await page.screenshot({ path: `${OUT}/08-desktop.png`, fullPage: true });
});

await browser.close();

if (errors.length) {
  console.log("\n发现问题：");
  for (const e of errors) console.log("  " + e);
  process.exit(1);
}
console.log("\n全部通过，无控制台错误。");
