class FeedClip {
  // ========== STATE ==========
  constructor() {
    this.header = document.querySelector(".feed-header");
    this.targets = [
      document.getElementById("feed"),
      document.getElementById("loadMore"),
    ];

    this.bindEvents();
    this.update();
  }

  bindEvents() {
    window.addEventListener("scroll", () => this.update(), { passive: true });
    window.addEventListener("resize", () => this.update());
    new ResizeObserver(() => this.update()).observe(this.targets[0]);
  }

  // ========== CLIPPING ==========
  // Hide everything that scrolls above the bottom edge of the header
  update() {
    const edge = this.header.getBoundingClientRect().bottom;

    this.targets.forEach((el) => {
      const hidden = Math.max(0, edge - el.getBoundingClientRect().top);
      el.style.clipPath = hidden ? `inset(${hidden}px -2rem -2rem -2rem)` : "";
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new FeedClip();
});
