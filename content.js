async function setUpPrompt() {
  const { enabled } = await chrome.storage.local.get({ enabled: false });
  if (!enabled) return;

  const host = document.createElement("div");
  Object.assign(host.style, {
    position: "fixed",
    top: "16px",
    right: "16px",
    zIndex: "2147483647"
  });

  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <section aria-label="Page Reader">
      <p role="status">Should I read this page aloud?</p>
      <button type="button" id="read">Read aloud</button>
      <button type="button" id="skip">Skip</button>
    </section>
  `;

  Object.assign(shadow.querySelector("section").style, {
    padding: "16px",
    border: "1px solid #ccd3df",
    borderRadius: "12px",
    background: "white",
    color: "#172033",
    boxShadow: "0 4px 16px #0003",
    font: "15px system-ui, sans-serif"
  });

  const message = shadow.querySelector("p");
  message.style.margin = "0 0 12px";
  const readButton = shadow.querySelector("#read");
  const skipButton = shadow.querySelector("#skip");

  function showWhenVisible() {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", showWhenVisible);
    document.documentElement.append(host);
  }

  readButton.addEventListener("click", () => {
    message.textContent = "Read aloud selected.";
    readButton.remove();
    skipButton.textContent = "Close";
    skipButton.focus();
  });

  skipButton.addEventListener("click", () => host.remove());

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.enabled?.newValue === false) {
      document.removeEventListener("visibilitychange", showWhenVisible);
      host.remove();
    }
  });

  document.addEventListener("visibilitychange", showWhenVisible);
  showWhenVisible();
}

setUpPrompt().catch(console.error);