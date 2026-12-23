const titleField = document.getElementById("ribbonTitle");
let savedTitle = window.VSTD?.title || document.title,
  titleHost = "",
  savingTitle = false;
function syncTitle() {
  titleField.value = savedTitle;
  titleField.readOnly =
    savingTitle || !canEditDeck() || (parent !== window && !titleHost);
}
function finishTitle(title) {
  if (title) {
    savedTitle = title;
    document.title = title;
  } else toast("Could not rename this presentation");
  savingTitle = false;
  syncTitle();
}
window.addEventListener("message", (event) => {
  if (parent === window || event.source !== parent || event.origin === "null")
    return;
  if (
    event.data?.type === "vstd:editor-title" &&
    typeof event.data.title === "string" &&
    !savingTitle
  ) {
    titleHost = event.data.canRename ? event.origin : "";
    if (document.activeElement !== titleField) finishTitle(event.data.title);
  }
  if (
    event.origin === titleHost &&
    event.data?.type === "vstd:rename-result" &&
    savingTitle
  )
    finishTitle(event.data.title);
});
titleField.addEventListener("keydown", (event) => {
  if (event.key === "Escape") titleField.value = savedTitle;
  if (event.key === "Escape" || event.key === "Enter") {
    event.preventDefault();
    titleField.blur();
  }
});
titleField.addEventListener("blur", async () => {
  const title = titleField.value.trim();
  if (!title || title === savedTitle || titleField.readOnly || !canEditDeck()) {
    syncTitle();
    return;
  }
  savingTitle = true;
  titleField.readOnly = true;
  if (titleHost) {
    parent.postMessage({ type: "vstd:rename", title }, titleHost);
    return;
  }
  try {
    const response = await fetch(
      "/api/deck/" + encodeURIComponent(window.VSTD.deck) + "/title",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      },
    );
    finishTitle(response.ok ? (await response.json()).title : null);
  } catch {
    finishTitle(null);
  }
});
