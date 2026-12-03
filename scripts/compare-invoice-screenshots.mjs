import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire("d:/Project Invoice/package.json");
const { chromium } = require("playwright");

const BASE_DIR = path.resolve(process.argv[2]);
const AFTER_DIR = path.resolve(process.argv[3]);
const FILES = [
  { name: "print-light.png", inset: 5 },
  { name: "print-dark.png", inset: 5 },
  { name: "print-media.png", inset: 5 },
  { name: "preview-light.png", inset: 5, maxWidth: 480, maxHeight: 690 },
  { name: "preview-dark.png", inset: 5, maxWidth: 480, maxHeight: 690 },
];

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let totalDiffs = 0;

    for (const entry of FILES) {
      const beforePath = path.join(BASE_DIR, entry.name);
      const afterPath = path.join(AFTER_DIR, entry.name);
      if (!fs.existsSync(beforePath) || !fs.existsSync(afterPath)) {
        throw new Error(`Missing screenshot pair for ${entry.name}`);
      }
      const b64Before = fs.readFileSync(beforePath).toString("base64");
      const b64After = fs.readFileSync(afterPath).toString("base64");

      const result = await page.evaluate(
        async ([a, b, spec]) => {
          const load = (src) =>
            new Promise((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = reject;
              img.src = `data:image/png;base64,${src}`;
            });
          const [imgA, imgB] = await Promise.all([load(a), load(b)]);
          if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
            return { diffPixels: -1, checkedPixels: 0 };
          }
          const cA = document.createElement("canvas");
          const cB = document.createElement("canvas");
          cA.width = cB.width = imgA.width;
          cA.height = cB.height = imgA.height;
          const ctxA = cA.getContext("2d");
          const ctxB = cB.getContext("2d");
          ctxA.drawImage(imgA, 0, 0);
          ctxB.drawImage(imgB, 0, 0);
          const dA = ctxA.getImageData(0, 0, imgA.width, imgA.height).data;
          const dB = ctxB.getImageData(0, 0, imgA.width, imgA.height).data;

          const startX = spec.inset;
          const startY = spec.inset;
          const endX = spec.maxWidth
            ? Math.min(imgA.width - spec.inset, spec.inset + spec.maxWidth)
            : imgA.width - spec.inset;
          const endY = spec.maxHeight
            ? Math.min(imgA.height - spec.inset, spec.inset + spec.maxHeight)
            : imgA.height - spec.inset;

          let diffPixels = 0;
          for (let y = startY; y < endY; y += 1) {
            for (let x = startX; x < endX; x += 1) {
              const idx = (y * imgA.width + x) * 4;
              if (
                dA[idx] !== dB[idx] ||
                dA[idx + 1] !== dB[idx + 1] ||
                dA[idx + 2] !== dB[idx + 2]
              ) {
                diffPixels += 1;
              }
            }
          }
          return {
            diffPixels,
            checkedPixels: (endX - startX) * (endY - startY),
          };
        },
        [b64Before, b64After, entry],
      );

      console.log(
        `${entry.name}: diffPixels=${result.diffPixels}/${result.checkedPixels}`,
      );
      if (result.diffPixels !== 0) {
        totalDiffs += Math.abs(result.diffPixels);
      }
    }

    if (totalDiffs > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
