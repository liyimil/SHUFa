"use client";

import { useState } from "react";
import books from "../lib/seed-index.json";

export function SeedFinder() {
  const [query, setQuery] = useState("");
  const [work, setWork] = useState("");
  const character = query.trim();
  const matches = books.filter(
    (book) =>
      (!work || work === book.accession) &&
      (!character || Object.hasOwn(book.positions, character)),
  );
  return (
    <details className="seed-finder">
      <summary>查找种子字 · 馆藏释文索引</summary>
      <p className="form-help">
        按原字精确查找，不合并异体。去掉全角括号及其中说明，按句号分段，跳过空段，从
        1 开始计数。位置不是图像坐标，请核对作品号、版本和原图后手动标注。
      </p>
      <div className="module-grid">
        <label>
          查单字
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="如：天、園（一次一字）"
          />
        </label>
        <label>
          限定馆藏版本
          <select value={work} onChange={(e) => setWork(e.target.value)}>
            <option value="">全部馆藏</option>
            {books.map((book) => (
              <option key={book.accession} value={book.accession}>
                {book.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status">
        {!work && !character
          ? "输入一个字，或选择作品浏览已定位的候选字。"
          : matches.length
            ? "匹配馆藏：" + matches.length + " 件"
            : "未找到对应线索。请检查原字或切换版本，索引未覆盖所有字形。"}
      </p>
      {(work || character) &&
        matches.map((book) => (
          <div key={book.accession}>
            <a href={book.url} target="_blank" rel="noreferrer">
              {book.title} · {book.accession}
            </a>
            <ul>
              {Object.entries(book.positions)
                .filter(([value]) => !character || value === character)
                .map(([value, location]) => {
                  const [segment, offset] = location.split(":");
                  return (
                    <li key={value}>
                      <strong>{value}</strong> 第 {segment} 段第 {offset} 字
                    </li>
                  );
                })}
            </ul>
            {book.accession === "故書00006900000" && (
              <p className="form-help">
                第 9 段「二、三」依释文标序，原迹倒置。
              </p>
            )}
          </div>
        ))}
      <p className="form-help">
        释文索引改编自國立故宮博物院，台北，
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 4.0
        </a>
        。图档许可须另行核验。
      </p>
    </details>
  );
}
