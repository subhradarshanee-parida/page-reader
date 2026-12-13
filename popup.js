const summarizeButton = document.querySelector("#summarize");
const listenButton = document.querySelector("#listen");
const status = document.querySelector("#status");
const summaryList = document.querySelector("#summary");
const playback = document.querySelector("#playback");

const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const commonWords = new Set(
  ("a an and are as at be been but by can do for from had has have how i in is it its " +
    "of on or s so that the their them there they this to was we were what when which " +
    "who will with would you your").split(" ")
);

let summary = [];
let audioUrl;

function readPageText() {
  const root = document.querySelector('main, [role="main"]') ||
    document.querySelector("article") || document.body;
  if (!root) return "";

  const paragraphs = Array.from(root.querySelectorAll("p, li"))
    .filter((block) => !block.closest('nav, aside, footer, form, [aria-hidden="true"]'))
    .filter((block) => !block.querySelector("p, li"))
    .filter((block) => block.getClientRects().length && getComputedStyle(block).visibility === "visible")
    .map((block) => block.innerText.trim())
    .filter(Boolean);

  return (paragraphs.join("\n") || root.innerText || "").trim().slice(0, 50_000);
}

function summarizeText(text) {
  const sentences = [...new Set(
    text.split(/\n+/)
      .flatMap((paragraph) => Array.from(sentenceSegmenter.segment(paragraph), ({ segment }) =>
        segment.replace(/\s+/g, " ").trim()))
      .filter(Boolean)
  )];

  const candidates = sentences.filter((sentence) =>
    sentence.length >= 45 &&
    sentence.length <= 450 &&
    !sentence.endsWith(":") &&
    !/^(for (?:more|further) information|(?:read|learn|see) more)\b/i.test(sentence)
  );
  if (!candidates.length) {
    const shortSentences = sentences.filter((sentence) => sentence.length <= 450);
    if (shortSentences.length) return shortSentences.slice(0, 3);
    const first = sentences[0];
    if (!first) return [];
    const excerpt = first.slice(0, 450);
    const lastSpace = excerpt.lastIndexOf(" ");
    return [`${lastSpace > 0 ? excerpt.slice(0, lastSpace) : excerpt}…`];
  }

  const terms = candidates.map((sentence) => new Set(
    Array.from(wordSegmenter.segment(sentence.toLowerCase()))
      .filter(({ isWordLike, segment }) => isWordLike && !commonWords.has(segment))
      .map(({ segment }) => segment)
  ));

  const frequency = new Map();
  for (const words of terms) {
    for (const word of words) {
      frequency.set(word, (frequency.get(word) ?? 0) + 1);
    }
  }

  return candidates.map((sentence, index) => {
    const words = terms[index];
    const score = Array.from(words).reduce((total, word) => total + frequency.get(word), 0);
    return { sentence, index, score: score / Math.sqrt(Math.max(words.size, 1)) };
  })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index)
    .map(({ sentence }) => sentence);
}

summarizeButton.addEventListener("click", async () => {
  summarizeButton.disabled = true;
  status.textContent = "Summarizing page…";
  summary = [];
  summaryList.replaceChildren();
  summaryList.hidden = true;
  listenButton.hidden = true;
  playback.hidden = true;

  if (audioUrl) {
    playback.pause();
    playback.removeAttribute("src");
    playback.load();
    URL.revokeObjectURL(audioUrl);
    audioUrl = undefined;
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readPageText
    });
    summary = summarizeText(injection.result);

    if (!summary.length) {
      status.textContent = "No readable text found on this page.";
      return;
    }

    for (const sentence of summary) {
      const item = document.createElement("li");
      item.textContent = sentence;
      summaryList.append(item);
    }
    summaryList.hidden = false;
    listenButton.hidden = false;
    status.textContent = "Summary ready.";
  } catch {
    status.textContent = "Could not summarize this tab. Try a regular webpage.";
  } finally {
    summarizeButton.disabled = false;
  }
});

listenButton.addEventListener("click", async () => {
  summarizeButton.disabled = true;
  listenButton.disabled = true;
  status.textContent = "Preparing audio…";

  try {
    const response = await fetch("http://127.0.0.1:5055/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: summary.join(" ") }),
      signal: AbortSignal.timeout(60_000)
    });
    if (!response.ok) throw new Error(`Piper returned HTTP ${response.status}`);

    audioUrl = URL.createObjectURL(await response.blob());
    playback.src = audioUrl;
    playback.hidden = false;
    listenButton.hidden = true;
    status.textContent = "Audio ready.";
    await playback.play().catch(() => {
      status.textContent = "Press Play to listen.";
    });
  } catch {
    status.textContent = "Could not load audio. Check that Piper is running, then try again.";
  } finally {
    summarizeButton.disabled = false;
    listenButton.disabled = false;
  }
});
