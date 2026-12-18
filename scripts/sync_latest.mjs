#!/usr/bin/env node
/**
 * Fetch latest 30 verified free AI & cloud items from https://wool.softsky.site/rss.xml
 * and update the auto-synced table in README.md between markers.
 */
import fs from "node:fs"
import path from "node:path"

const RSS_URL = process.env.WOOL_RSS_URL || "https://wool.softsky.site/rss.xml"
const README_PATH = path.resolve("README.md")
const START_MARKER = "<!-- LATEST_WOOL_START -->"
const END_MARKER = "<!-- LATEST_WOOL_END -->"

function decodeXml(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
}

function escapeMd(str) {
  return String(str || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, " ")
    .trim()
}

function parseRssItems(xml) {
  const items = []
  const itemRe = /<item>([\s\S]*?)<\/item>/gi
  let m
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1]
    const get = (tag) => {
      const r = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block)
      return r ? decodeXml(r[1].trim()) : ""
    }
    const rawTitle = get("title")
    const link = get("link")
    const category = get("category") || "免费资源"
    const pubDate = get("pubDate")
    if (!rawTitle || !link) continue
    const cleanTitle = rawTitle.replace(/^\[[^\]]+\]\s*/, "").trim()
    let dateStr = ""
    if (pubDate) {
      const d = new Date(pubDate)
      if (!Number.isNaN(d.getTime())) {
        const bj = new Date(d.getTime() + 8 * 3600 * 1000)
        dateStr = bj.toISOString().slice(5, 16).replace("T", " ")
      }
    }
    items.push({ title: cleanTitle, link, category, dateStr })
    if (items.length >= 30) break
  }
  return items
}

async function main() {
  const res = await fetch(RSS_URL, {
    headers: { "user-agent": "SoftSky-Radar-Sync/1.0" },
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`Failed to fetch RSS: HTTP ${res.status}`)
  const xml = await res.text()
  const items = parseRssItems(xml)
  if (items.length === 0) {
    throw new Error("Parsed 0 items from RSS feed")
  }

  const nowBj = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ")
  const lines = [
    START_MARKER,
    `> 🔄 自动同步时间：\`${nowBj} (UTC+8)\` ｜ 数据源：[RSS 订阅](https://wool.softsky.site/rss.xml) ｜ [查看全部 19,200+ 条最新资源 →](https://wool.softsky.site/?sort=new)`,
    "",
    "| # | 分类 | 最新免费资源 | 更新时间 (UTC+8) |",
    "| :---: | :--- | :--- | :---: |",
    ...items.map(
      (it, idx) =>
        `| ${idx + 1} | \`${escapeMd(it.category)}\` | [${escapeMd(it.title).slice(0, 72)}](${it.link}) | ${it.dateStr || "-"} |`
    ),
    END_MARKER,
  ]
  const block = lines.join("\n")

  let readme = fs.readFileSync(README_PATH, "utf8")
  if (readme.includes(START_MARKER) && readme.includes(END_MARKER)) {
    const re = new RegExp(`${START_MARKER}[\\s\\S]*?${END_MARKER}`)
    readme = readme.replace(re, block)
  } else {
    readme = readme.trimEnd() + `\n\n## 🔥 今日最新免费羊毛速递（TOP 30）\n\n${block}\n`
  }

  fs.writeFileSync(README_PATH, readme, "utf8")
  console.log(`SYNCED_OK count=${items.length}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
