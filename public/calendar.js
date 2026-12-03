class PersianCalendar {
  // ========== STATE ==========
  constructor() {
    this.input = document.getElementById("dateFilter");
    this.button = document.getElementById("dateFilterButton");
    this.popup = document.getElementById("persianCalendar");
    this.viewDate = this.today();

    this.bindEvents();
  }

  bindEvents() {
    this.button.addEventListener("click", (e) => {
      e.stopPropagation();
      this.popup.classList.contains("show") ? this.close() : this.open();
    });

    this.popup.addEventListener("click", (e) => {
      e.stopPropagation();
      const target = e.target.closest("button");
      if (!target) return;

      if (target.dataset.date) {
        this.select(target.dataset.date);
      } else if (target.dataset.step) {
        this.changeMonth(Number(target.dataset.step));
      }
    });

    document.addEventListener("click", () => this.close());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
  }

  // ========== ACTIONS ==========
  open() {
    this.viewDate = this.input.value
      ? PersianCalendar.fromIso(this.input.value)
      : this.today();
    this.render();
    this.popup.classList.add("show");
  }

  close() {
    this.popup.classList.remove("show");
  }

  select(isoDate) {
    this.input.value = isoDate;
    this.input.dispatchEvent(new Event("change"));
    this.close();
  }

  changeMonth(step) {
    const start = this.monthStart(this.viewDate);
    this.viewDate = this.monthStart(this.addDays(start, step > 0 ? 31 : -1));
    this.render();
  }

  // ========== RENDERING ==========
  render() {
    const start = this.monthStart(this.viewDate);
    const nextStart = this.monthStart(this.addDays(start, 31));
    const length = Math.round((nextStart - start) / 86400000);
    const todayIso = this.toIso(this.today());
    // Persian weeks start on Saturday
    const emptyCells = (start.getDay() + 1) % 7;

    const title = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      month: "long",
      year: "numeric",
    }).format(start);

    let days = "<span></span>".repeat(emptyCells);

    for (let day = 1; day <= length; day++) {
      const iso = this.toIso(this.addDays(start, day - 1));
      const classes = ["calendar-day"];
      if (iso === todayIso) classes.push("today");
      if (iso === this.input.value) classes.push("selected");

      days += `<button type="button" class="${classes.join(
        " ",
      )}" data-date="${iso}" ${
        iso > todayIso ? "disabled" : ""
      }>${day.toLocaleString("fa-IR")}</button>`;
    }

    this.popup.innerHTML = `
      <div class="calendar-header">
        <button type="button" class="control-btn" data-step="-1" title="ماه قبل">
          <svg class="icon-regular" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>
        </button>
        <strong>${title}</strong>
        <button type="button" class="control-btn" data-step="1" title="ماه بعد" ${
          this.toIso(nextStart) > todayIso ? "disabled" : ""
        }>
          <svg class="icon-regular" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>
        </button>
      </div>
      <div class="calendar-grid">
        ${["ش", "ی", "د", "س", "چ", "پ", "ج"]
          .map((name) => `<span class="calendar-weekday">${name}</span>`)
          .join("")}
        ${days}
      </div>
    `;
  }

  // ========== UTILITIES ==========
  today() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  }

  addDays(date, amount) {
    const result = new Date(date);
    result.setDate(result.getDate() + amount);
    return result;
  }

  monthStart(date) {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", {
      day: "numeric",
    }).formatToParts(date);
    const day = Number(parts.find((part) => part.type === "day").value);
    return this.addDays(date, 1 - day);
  }

  toIso(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }

  static fromIso(isoDate) {
    const [year, month, day] = isoDate.split("-").map(Number);
    return new Date(year, month - 1, day, 12);
  }

  static format(dateInput) {
    const date =
      typeof dateInput === "string"
        ? PersianCalendar.fromIso(dateInput)
        : dateInput;

    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  }
}

// Show every date in the Persian calendar
BegooYar.prototype.formatDate = (dateInput) =>
  PersianCalendar.format(dateInput);

document.addEventListener("DOMContentLoaded", () => {
  new PersianCalendar();
});
