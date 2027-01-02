const $ = (selector) => document.querySelector(selector);
const video = $("video");
const reason = $("#reason");
const labels = { pending: "待审", pass: "通过", reject: "退回" };
const groups = { player: "播放器", translate: "翻译", other: "其他", insights: "洞察", general: "通用" };
const prefix = "youtweak:review:v1:";
const languages = { "zh-CN": "中文", "en-US": "英语", "ja-JP": "日语" };
const lists = new Map();
const decisions = new Map();
let current,
	items,
	filter = "all",
	writable = true;

function unavailable() {
	writable = false;
	$("#saved").textContent = "存储不可用，请及时导出";
	$("#saved").className = "warn";
}

function read(key) {
	try {
		return localStorage.getItem(prefix + key);
	} catch {
		unavailable();
		return null;
	}
}

function save(key, value) {
	try {
		localStorage.setItem(prefix + key, value);
		if (writable) $("#saved").textContent = "已自动保存到本机";
	} catch {
		unavailable();
	}
}

function review(item) {
	return decisions.get(item.key) ?? { status: "pending", reason: "", updatedAt: null };
}

function matches(item) {
	const text = [item.id, item.title, groups[item.group], review(item).reason].join(" ").toLowerCase();
	return (filter === "all" || filter === review(item).status) && text.includes($("#search").value.trim().toLowerCase());
}

function draw() {
	for (const button of $("#locales").children) {
		const locale = button.dataset.locale;
		const list = lists.get(locale);
		const reviewed = list.filter((item) => review(item).status !== "pending").length;
		button.textContent = languages[locale] + " " + reviewed + "/" + list.length;
		button.setAttribute("aria-pressed", String(locale === current.locale));
	}
	const counts = { all: items.length, pending: 0, pass: 0, reject: 0 };
	for (const item of items) counts[review(item).status]++;
	$("#progress").textContent = counts.pass + counts.reject + " / " + items.length;
	$("#ok").style.width = (counts.pass / items.length) * 100 + "%";
	$("#bad").style.width = (counts.reject / items.length) * 100 + "%";
	for (const button of document.querySelectorAll("[data-filter]")) {
		const type = button.dataset.filter;
		button.textContent = (labels[type] ?? "全部") + " " + counts[type];
		button.setAttribute("aria-pressed", String(filter === type));
	}
	const status = review(current).status;
	$("#verdict").dataset.status = status;
	$("#verdict").textContent = labels[status];
	$("#clear").disabled = status === "pending";
	$("#note").hidden = status !== "reject";
	$("#continue").textContent = counts.pending ? "下一条待审 →" : "完成审查";
	$("#done").hidden = counts.pending > 0;
	$("#done").textContent = "已全部审查，" + counts.pass + " 条通过，" + counts.reject + " 条退回。可导出审查结果。";
	const nav = $("nav");
	const old = nav.scrollTop;
	nav.replaceChildren();
	let section;
	for (const item of items.filter(matches)) {
		if (section !== item.group) {
			section = item.group;
			const heading = document.createElement("h3");
			heading.textContent = groups[section] ?? section;
			nav.append(heading);
		}
		const button = document.createElement("button");
		const mark = document.createElement("i");
		const num = document.createElement("small");
		num.textContent = String(item.index + 1).padStart(2, "0");
		const { status, reason } = review(item);
		mark.textContent = { pending: "○", pass: "✓", reject: "×" }[status];
		button.title = reason || item.id;
		button.dataset.status = status;
		button.setAttribute("aria-label", item.title + "，" + labels[status]);
		button.setAttribute("aria-current", String(current === item));
		button.append(num, item.title, mark);
		button.onclick = () => show(item);
		nav.append(button);
	}
	if (!nav.childElementCount) {
		const empty = document.createElement("p");
		empty.textContent = "没有匹配的视频";
		nav.append(empty);
	}
	nav.scrollTop = old;
	const active = nav.querySelector("[aria-current=true]");
	if (active) {
		const pos = active.getBoundingClientRect(),
			box = nav.getBoundingClientRect();
		if (pos.top < box.top) nav.scrollTop += pos.top - box.top - 4;
		else if (pos.bottom > box.bottom) nav.scrollTop += pos.bottom - box.bottom + 4;
	}
}

function play() {
	video.play().catch(() => {});
}

function show(item) {
	if (!item) return;
	current = item;
	save(item.locale + ":cursor", item.id);
	$("#count").textContent = String(item.index + 1).padStart(2, "0") + " / " + items.length;
	$("#group").textContent = groups[item.group] ?? item.group;
	$("#mode").textContent = item.panel ? (item.group === "insights" ? "实拍洞察" : "面板演示") : "YouTube 页面";
	$("h2").textContent = item.title;
	$("#filename").textContent = item.id + "/" + item.locale + ".webm";
	reason.value = review(item).reason;
	$("#error").hidden = true;
	$("#pass").disabled = true;
	video.src = item.path;
	video.muted = true;
	draw();
	play();
}

function record(status, note = "") {
	const entry = { status, reason: note, updatedAt: new Date().toISOString() };
	decisions.set(current.key, entry);
	save(current.key, JSON.stringify(entry));
	draw();
}

function move(step, accept = matches) {
	for (let i = 1; i <= items.length; i++) {
		const item = items[(current.index + step * i + items.length) % items.length];
		if (accept(item)) {
			if (item !== current) show(item);
			return;
		}
	}
	video.pause();
}

function exportResults(format) {
	const rows = items.map((item) => ({
		id: item.id,
		title: item.title,
		locale: item.locale,
		file: item.id + "/" + item.locale + ".webm",
		version: item.version,
		...review(item),
	}));
	let content, mime;
	const now = new Date().toISOString();
	if (format === "json") {
		content = JSON.stringify({ schema: 1, exportedAt: now, videos: rows }, null, 2);
		mime = "application/json";
	} else {
		const cells = [
			["功能编号", "功能名称", "语言", "文件", "视频版本", "审查结果", "退回理由", "更新时间"],
			...rows.map((r) => [r.id, r.title, r.locale, r.file, r.version, labels[r.status], r.reason, r.updatedAt]),
		];
		content =
			"\uFEFF" +
			cells
				.map((row) =>
					row
						.map((value) => {
							let text = String(value ?? "");
							if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
							return '"' + text.replaceAll('"', '""') + '"';
						})
						.join(","),
				)
				.join("\r\n");
		mime = "text/csv;charset=utf-8";
	}
	const a = document.createElement("a");
	a.href = URL.createObjectURL(new Blob([content], { type: mime }));
	a.download = "YouTweak-review-" + current.locale + "-" + now.replace(/[:.]/g, "-") + "." + format;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function selectLocale(locale) {
	if (current?.locale === locale) return;
	items = lists.get(locale);
	filter = "all";
	$("#search").value = "";
	save("locale", locale);
	const cursor = read(locale + ":cursor");
	show(items.find((item) => item.id === cursor) ?? items.find((item) => review(item).status === "pending") ?? items[0]);
}

function start() {
	const order = Object.keys(groups);
	for (const item of window.reviewVideos) {
		item.locale ??= "zh-CN";
		item.group = item.id.startsWith("widget-") ? "other" : item.id.split("-")[0];
		item.key = item.locale + ":" + item.id + ":" + item.version;
		if (!lists.has(item.locale)) lists.set(item.locale, []);
		lists.get(item.locale).push(item);
		try {
			const saved = JSON.parse(read(item.key));
			if (saved && Object.hasOwn(labels, saved.status) && typeof saved.reason === "string") decisions.set(item.key, saved);
		} catch {
			unavailable();
		}
	}
	for (const [locale, list] of lists) {
		list.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.id.localeCompare(b.id));
		list.forEach((item, index) => (item.index = index));
		const button = document.createElement("button");
		button.dataset.locale = locale;
		button.onclick = () => selectLocale(locale);
		$("#locales").append(button);
	}
	video.onloadedmetadata = () => {
		$("#pass").disabled = false;
	};
	video.onerror = () => {
		$("#error").hidden = false;
		$("#pass").disabled = true;
	};
	$("#pass").onclick = () => {
		record("pass");
		move(1, (item) => matches(item) && (filter === "reject" || filter === "pass" || review(item).status === "pending"));
	};
	$("#reject").onclick = () => {
		record("reject", review(current).reason);
		reason.value = review(current).reason;
		reason.focus();
	};
	$("#clear").onclick = () => {
		record("pending");
		reason.value = "";
	};
	reason.oninput = () => record("reject", reason.value);
	$("#continue").onclick = () => {
		reason.blur();
		filter = "all";
		$("#search").value = "";
		draw();
		move(1, (item) => review(item).status === "pending");
	};
	$("#prev").onclick = () => move(-1);
	$("#next").onclick = () => move(1);
	$("#replay").onclick = () => {
		video.currentTime = 0;
		play();
	};
	$("#json").onclick = () => exportResults("json");
	$("#csv").onclick = () => exportResults("csv");
	$("#filters").onclick = (e) => {
		const type = e.target.dataset.filter;
		if (!type) return;
		filter = type;
		if (!matches(current) && items.some(matches)) show(items.find(matches));
		else draw();
	};
	$("#search").oninput = draw;
	document.addEventListener("keydown", (e) => {
		if (e.target === reason && e.ctrlKey && e.key === "Enter") {
			e.preventDefault();
			$("#continue").click();
			return;
		}
		if (e.isComposing || e.repeat || e.target.matches("input,textarea,select") || e.ctrlKey || e.metaKey || e.altKey) return;
		const key = e.key.toLowerCase();
		if (key === " ") {
			if (e.target === video) return;
			e.preventDefault();
			video.paused ? play() : video.pause();
			return;
		}
		const action = { arrowleft: "#prev", arrowright: "#next", y: "#pass", n: "#reject" }[key];
		if (action) {
			e.preventDefault();
			$(action).click();
		}
	});
	const last = read("locale");
	selectLocale(lists.has(last) ? last : lists.has("en-US") ? "en-US" : lists.keys().next().value);
}

if (location.protocol === "file:") {
	const local = document.createElement("script");
	local.onload = local.onerror = start;
	local.src = "local.js";
	document.head.append(local);
} else start();
