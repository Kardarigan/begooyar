class FeedClip {
  // ========== STATE ==========
  constructor() {
    this.container = document.querySelector(".feed-container");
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
  update() {
    this.clipContainer();
    this.clipContent();
  }

  // Hide the part of the container that scrolls above the header
  clipContainer() {
    const offset =
      this.header.getBoundingClientRect().top -
      this.container.getBoundingClientRect().top;
    const radius = getComputedStyle(this.header).borderTopLeftRadius;

    this.container.style.clipPath =
      offset > this.container.clientTop
        ? `inset(${offset}px 0 0 0 round ${radius} ${radius} 0 0)`
        : "";
  }

  // Hide everything that scrolls above the bottom edge of the header
  clipContent() {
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
