const toggle = document.querySelector("#enabled");
const status = document.querySelector("#status");

async function loadSetting() {
  try {
    const { enabled } = await chrome.storage.local.get({ enabled: false });
    toggle.checked = enabled;
    status.textContent = enabled ? "Reader is On" : "Reader is Off";
    toggle.disabled = false;
  } catch {
    status.textContent = "Could not load the reader setting.";
  }
}

toggle.addEventListener("change", async () => {
  const enabled = toggle.checked;
  if (!enabled) chrome.tts.stop();
  toggle.disabled = true;

  try {
    await chrome.storage.local.set({ enabled });
    status.textContent = enabled ? "Reader is On" : "Reader is Off";
  } catch {
    toggle.checked = !enabled;
    status.textContent = "Could not save the reader setting.";
  } finally {
    toggle.disabled = false;
  }
});

loadSetting();
document.querySelector("#read-aloud").addEventListener("click", async () => {
  if (toggle.disabled || !toggle.checked) {
    status.textContent = "Enable Page Reader first.";
    return;
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result: text }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const content = document.querySelector("main, article") || document.body;
        return content.innerText.trim();
      }
    });

    if (!text) {
      status.textContent = "No readable text found.";
      return;
    }

    const chunks = text.match(/.{1,2500}(?:\s|$)|.{1,2500}/gs);
    chrome.tts.stop();
status.textContent = "Waiting for speech…";

for (const chunk of chunks) {
  await chrome.tts.speak(chunk, {
    enqueue: true,
    onEvent(event) {
      if (event.type === "start") {
        status.textContent = "Speech engine started.";
      }
      if (event.type === "error") {
        status.textContent = event.errorMessage || "Speech engine reported an error.";
      }
    }
  });
}
  } catch {
    status.textContent = "Could not read this tab. Try a regular webpage.";
  }
});
document.querySelector("#podcast-summary").addEventListener("click", async () => {
  status.textContent = "Asking Piper to speak…";

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const text = `Welcome to Page Reader. Today we're looking at ${tab?.title || "this page"}.`;
    const response = await fetch("http://127.0.0.1:5055/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text })
    });

    if (!response.ok) throw new Error(`Piper returned HTTP ${response.status}`);

    const audioUrl = URL.createObjectURL(await response.blob());
    const audio = new Audio(audioUrl);
    audio.addEventListener("ended", () => URL.revokeObjectURL(audioUrl), { once: true });

    await audio.play();
    status.textContent = "Playing the Piper test…";
  } catch (error) {
    status.textContent = `Piper test failed. ${error.message}`;
  }
});