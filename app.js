const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor("#111827");
  tg.setBackgroundColor("#0b1020");
}
const initData = tg?.initData || "";
const headers = { "Content-Type": "application/json", "X-Telegram-Init-Data": initData };
const notice = document.getElementById("notice");
function showNotice(message) {
  notice.textContent = message;
  notice.classList.add("show");
  setTimeout(() => notice.classList.remove("show"), 2800);
}
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function renderTasks(tasks) {
  const container = document.getElementById("tasks");
  document.getElementById("task-count").textContent = `${tasks.length} tasks`;
  container.innerHTML = "";
  tasks.forEach((task, index) => {
    const card = document.createElement("article");
    card.className = "task";
    const icon = document.createElement("div");
    icon.className = "task-icon";
    icon.textContent = index === 0 ? "☀️" : "🧠";
    const info = document.createElement("div");
    info.className = "task-info";
    const title = document.createElement("h3"); title.textContent = task.title;
    const desc = document.createElement("p"); desc.textContent = task.description;
    const reward = document.createElement("div"); reward.className = "reward"; reward.textContent = `+${task.points} points`;
    info.append(title, desc, reward);
    const button = document.createElement("button");
    button.textContent = task.claimed ? "Completed" : "Claim";
    button.disabled = task.claimed;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const result = await api(`/api/tasks/${encodeURIComponent(task.id)}/claim`, { method: "POST", body: "{}" });
        document.getElementById("points").textContent = result.points;
        button.textContent = "Completed";
        showNotice(`You earned ${result.awarded} points!`);
      } catch (error) {
        button.disabled = false;
        showNotice(error.message);
      }
    });
    card.append(icon, info, button);
    container.append(card);
  });
}
async function start() {
  if (!initData) {
    document.getElementById("tasks").innerHTML = '<div class="loading">Open Rewardio from its Telegram bot menu after deployment.</div>';
    document.getElementById("greeting").textContent = "Telegram login is required.";
    document.getElementById("points").textContent = "0";
    return;
  }
  try {
    const [me, tasks] = await Promise.all([api("/api/me"), api("/api/tasks")]);
    document.getElementById("points").textContent = me.user.points;
    document.getElementById("greeting").textContent = `Hello, ${me.user.first_name || "there"}! Keep collecting points.`;
    renderTasks(tasks.tasks);
  } catch (error) {
    document.getElementById("tasks").innerHTML = "";
    showNotice(error.message);
  }
}
start();
