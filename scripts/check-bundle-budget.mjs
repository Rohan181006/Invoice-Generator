import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const STATIC_CHUNKS_DIR = path.resolve(".next/static/chunks");
const MAX_SINGLE_CHUNK_KB = Number(process.env.MAX_SINGLE_CHUNK_KB ?? 85);

function listJsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listJsFiles(full));
    } else if (entry.name.endsWith(".js")) {
      results.push(full);
    }
  }
  return results;
}

function main() {
  const files = listJsFiles(STATIC_CHUNKS_DIR);
  if (files.length === 0) {
    throw new Error("No built client chunks found in .next/static/chunks. Run next build first.");
  }

  const measured = files.map((filePath) => {
    const raw = fs.readFileSync(filePath);
    const gzipBytes = zlib.gzipSync(raw).length;
    return {
      file: path.relative(STATIC_CHUNKS_DIR, filePath),
      gzipKB: Number((gzipBytes / 1024).toFixed(1)),
    };
  });

  measured.sort((a, b) => b.gzipKB - a.gzipKB);
  console.log("Top 10 client JS chunks (gzipped):");
  console.table(measured.slice(0, 10));

  const oversized = measured.filter((entry) => entry.gzipKB > MAX_SINGLE_CHUNK_KB);
  if (oversized.length > 0) {
    throw new Error(
      `Bundle budget exceeded (max single chunk ${MAX_SINGLE_CHUNK_KB} KB gzip): ${oversized
        .map((c) => `${c.file}=${c.gzipKB}KB`)
        .join(", ")}`,
    );
  }
  console.log(`Bundle budget passed: all ${measured.length} client chunks <= ${MAX_SINGLE_CHUNK_KB} KB gzip.`);
}

main();
