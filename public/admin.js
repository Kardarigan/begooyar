const keyInput = document.getElementById("authorInput");
const linkInput = document.getElementById("searchInput");
const reportsBox = document.getElementById("reports");

// ========== API ==========
async function adminFetch(path, id) {
  const response = await fetch(`/api/admin/${path}`, {
    method: id ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${sessionStorage.getItem("begooyar-admin")}`,
      "Content-Type": "application/json",
    },
    body: id ? JSON.stringify({ id }) : undefined,
  });

  if (response.status === 401) throw new Error("کلید اشتباهه");
  if (response.status === 404) throw new Error("پیدا نشد");
  if (!response.ok) throw new Error("یه مشکلی پیش اومد");
  return response.json();
}

async function runAction(path, id) {
  try {
    await adminFetch(path, id);
    await loadReports();
  } catch (error) {
    window.alert(error.message);
  }
}

// ========== RENDERING ==========
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function createReportCard(report) {
  const card = createElement("div", "reply-card", "");
  const type = report.type === "reply" ? "پاسخ" : "پیام";

  const remove = createElement("button", "reply-btn", "حذف");
  remove.addEventListener("click", () => {
    if (window.confirm("برای همیشه حذف بشه؟")) runAction("delete", report.id);
  });

  const keep = createElement("button", "cancel-reply-btn", "نگه دار");
  keep.addEventListener("click", () => runAction("dismiss", report.id));

  const actions = createElement("div", "reply-actions", "");
  actions.append(keep, remove);

  card.append(
    createElement(
      "div",
      "reply-author",
      `${type} از ${report.author} (${report.total} گزارش)`
    ),
    createElement("div", "reply-text", report.text),
    actions
  );

  return card;
}

async function loadReports() {
  const reports = await adminFetch("reports");

  reportsBox.replaceChildren(
    ...(reports.length
      ? reports.map(createReportCard)
      : [createElement("p", "no-replies", "گزارشی نیست")])
  );
}

// ========== EVENTS ==========
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  sessionStorage.setItem("begooyar-admin", keyInput.value.trim());

  try {
    await loadReports();
    keyInput.value = "";
  } catch (error) {
    window.alert(error.message);
  }
});

document.getElementById("deleteForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const value = linkInput.value.trim();
  const id = value.includes("?m=") ? value.split("?m=")[1] : value;

  if (window.confirm("برای همیشه حذف بشه؟")) {
    runAction("delete", decodeURIComponent(id));
    linkInput.value = "";
  }
});
