/** Render a full report outside its scroll container, then download it as a PNG. */
export async function downloadReportImage(source: HTMLElement, fileName: string): Promise<void> {
  const host = document.createElement("div");
  Object.assign(host.style, { position: "fixed", left: "-100000px", top: "0", pointerEvents: "none" });
  host.setAttribute("aria-hidden", "true");
  const snapshot = source.cloneNode(true) as HTMLElement;
  snapshot.classList.add("report-image-export");
  snapshot.querySelectorAll("[data-report-controls]").forEach((node) => node.remove());
  snapshot.querySelectorAll<HTMLElement>("[data-report-first-page]").forEach((node) => {
    node.style.minHeight = "0";
    node.style.justifyContent = "flex-start";
  });
  Object.assign(snapshot.style, {
    position: "relative",
    width: "1080px",
    maxWidth: "none",
    height: "auto",
    maxHeight: "none",
    overflow: "visible",
    padding: "32px",
    boxSizing: "border-box",
    pointerEvents: "none",
    backgroundColor: getComputedStyle(source).getPropertyValue("--site-surface").trim() || "#fcfdfb",
  });
  // System fonts keep Chinese text available in the image without external font requests.
  snapshot.style.setProperty("--site-font", 'Arial, "Microsoft YaHei", "PingFang SC", sans-serif');
  snapshot.style.setProperty("--font-serif", '"Times New Roman", "Songti SC", SimSun, serif');
  snapshot.querySelectorAll<HTMLElement>("[class*='line-clamp-']").forEach((node) => {
    Object.assign(node.style, { display: "block", webkitLineClamp: "unset", overflow: "visible" });
  });
  snapshot.querySelectorAll<HTMLElement>(".grid").forEach((node) => {
    node.style.gridTemplateColumns = "repeat(3, minmax(0, 1fr))";
  });
  snapshot.querySelectorAll<HTMLElement>(".eyebrow, span[class~='pb-0.5']").forEach((node) => {
    node.style.whiteSpace = "nowrap";
    node.style.flexShrink = "0";
  });
  host.appendChild(snapshot);
  document.body.appendChild(host);
  let url: string | undefined;
  try {
    const { toBlob } = await import("html-to-image");
    const width = Math.ceil(snapshot.getBoundingClientRect().width);
    const height = Math.ceil(snapshot.scrollHeight);
    const blob = await toBlob(snapshot, {
      width,
      height,
      pixelRatio: 2,
      skipFonts: true,
      backgroundColor: snapshot.style.backgroundColor,
      style: { position: "relative", left: "0", top: "0", margin: "0", transform: "none" },
    });
    if (!blob || !blob.size) throw new Error("图片生成失败，请重试。");
    url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    host.remove();
    if (url) window.setTimeout(() => URL.revokeObjectURL(url!), 30_000);
  }
}
