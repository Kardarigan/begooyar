const DRAFT_KEY = "begooyar-draft";

// ========== DRAFT ==========
const updateCharCount = BegooYar.prototype.updateCharCount;

// Runs while typing and after a message is sent
BegooYar.prototype.updateCharCount = function () {
  updateCharCount.call(this);

  try {
    const text = this.messageInput.value;
    text
      ? localStorage.setItem(DRAFT_KEY, text)
      : localStorage.removeItem(DRAFT_KEY);
  } catch (error) {
    console.warn("Draft not saved:", error);
  }
};

function restoreDraft() {
  const input = document.getElementById("messageInput");

  try {
    const draft = localStorage.getItem(DRAFT_KEY);
    if (!draft) return;

    input.value = draft;
    input.dispatchEvent(new Event("input"));
  } catch (error) {
    console.warn("Draft not restored:", error);
  }
}

// ========== EMPTY STATE ==========
const showEmptyState = BegooYar.prototype.showEmptyState;

BegooYar.prototype.showEmptyState = function () {
  showEmptyState.call(this);
  if (this.isSearching || this.isFilteringByDate) return;

  this.feed.querySelector("h3").textContent = "هنوز پیامی نیست";
  this.feed.querySelector("p").textContent = "اولین نفر تو باش...";
};

document.addEventListener("DOMContentLoaded", restoreDraft);
