
const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor("#111827");
  tg.setBackgroundColor("#0b1020");
}

const initData = tg?.initData || "";

const headers = {
  "Content-Type": "application/json",
  "X-Telegram-Init-Data": initData
};

const notice = document.getElementById("notice");

let currentUser = null;
let selectedAnswer = null;
let quizData = null;

function showNotice(message) {
  notice.textContent = message;
  notice.classList.add("show");

  setTimeout(() => {
    notice.classList.remove("show");
  }, 2800);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

// Navigation
function setupNavigation() {
  const buttons = document.querySelectorAll(".nav-item");
  const pages = document.querySelectorAll(".page");

  buttons.forEach(button => {
    button.addEventListener("click", () => {
      const pageName = button.dataset.page;

      buttons.forEach(item => item.classList.remove("active"));
      pages.forEach(page => page.classList.remove("active"));

      button.classList.add("active");

      const target = document.getElementById(`page-${pageName}`);

      if (target) {
        target.classList.add("active");
      }

      if (tg?.HapticFeedback) {
        tg.HapticFeedback.selectionChanged();
      }
    });
  });
}

// Update all points displays
function updatePoints(points) {
  const value = Number(points) || 0;

  document.getElementById("points").textContent = value;
  document.getElementById("wallet-points").textContent = value;
  document.getElementById("profile-points").textContent = `${value} PTS`;
}

// Create task cards
function renderTasks(tasks, containerId) {
  const container = document.getElementById(containerId);

  if (!container) return;

  container.innerHTML = "";

  if (!Array.isArray(tasks) || tasks.length === 0) {
    container.innerHTML =
      '<div class="loading">No tasks available right now.</div>';
    return;
  }

  tasks.forEach((task, index) => {
    const card = document.createElement("article");
    card.className = "task";

    const icon = document.createElement("div");
    icon.className = "task-icon";
    icon.textContent = index === 0 ? "☀️" : "🧠";

    const info = document.createElement("div");
    info.className = "task-info";

    const title = document.createElement("h3");
    title.textContent = task.title;

    const desc = document.createElement("p");
    desc.textContent = task.description;

    const reward = document.createElement("div");
    reward.className = "reward";
    reward.textContent = `+${task.points} points`;

    info.append(title, desc, reward);

    const button = document.createElement("button");
    button.textContent = task.claimed ? "Completed" : "Claim";
    button.disabled = Boolean(task.claimed);

    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Please wait...";

      try {
        const result = await api(
          `/api/tasks/${encodeURIComponent(task.id)}/claim`,
          {
            method: "POST",
            body: "{}"
          }
        );

        updatePoints(result.points);

        showNotice(`You earned ${result.awarded} points!`);

        await loadTasks();
        await loadWallet();

      } catch (error) {
        button.disabled = false;
        button.textContent = "Claim";
        showNotice(error.message);
      }
    });

    card.append(icon, info, button);
    container.append(card);
  });
}

// Load tasks
async function loadTasks() {
  const data = await api("/api/tasks");
  const tasks = data.tasks || [];

  document.getElementById("task-count").textContent =
    `${tasks.length} tasks`;

  document.getElementById("home-task-count").textContent =
    `${tasks.length} tasks`;

  renderTasks(tasks, "tasks");
  renderTasks(tasks, "home-tasks");
}

// Load profile
async function loadProfile() {
  const data = await api("/api/me");

  currentUser = data.user;

  updatePoints(currentUser.points);

  const firstName = currentUser.first_name || "Rewardio Member";

  document.getElementById("greeting").textContent =
    `Hello, ${firstName}! Keep collecting points.`;

  document.getElementById("profile-name").textContent = firstName;

  document.getElementById("profile-username").textContent =
    currentUser.username
      ? `@${currentUser.username}`
      : "Telegram account";
}

// Load daily quiz
async function loadQuiz() {
  const questionElement = document.getElementById("quiz-question");
  const optionsElement = document.getElementById("quiz-options");
  const submitButton = document.getElementById("quiz-submit");
  const messageElement = document.getElementById("quiz-message");

  try {
    quizData = await api("/api/quiz/today");

    selectedAnswer = null;
    optionsElement.innerHTML = "";

    questionElement.textContent = quizData.question;

    if (quizData.completed) {
      messageElement.textContent =
        "You have already completed today's quiz.";

      submitButton.disabled = true;
      submitButton.textContent = "Completed";
      return;
    }

    messageElement.textContent =
      `Choose the correct answer to earn ${quizData.points} points.`;

    quizData.options.forEach((option, index) => {
      const button = document.createElement("button");

      button.className = "quiz-option";
      button.textContent = option;

      button.addEventListener("click", () => {
        selectedAnswer = index;

        document.querySelectorAll(".quiz-option").forEach(item => {
          item.classList.remove("selected");
        });

        button.classList.add("selected");
        submitButton.disabled = false;
      });

      optionsElement.append(button);
    });

    submitButton.disabled = true;
    submitButton.textContent = "Submit Answer";

  } catch (error) {
    questionElement.textContent = "Unable to load today's quiz.";
    messageElement.textContent = error.message;
    submitButton.disabled = true;
  }
}

// Submit quiz answer
async function submitQuiz() {
  const submitButton = document.getElementById("quiz-submit");
  const messageElement = document.getElementById("quiz-message");

  if (selectedAnswer === null) {
    showNotice("Please select an answer first.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Checking...";

  try {
    const result = await api("/api/quiz/answer", {
      method: "POST",
      body: JSON.stringify({
        answer: selectedAnswer
      })
    });

    if (result.correct) {
      messageElement.textContent =
        `Correct answer! You earned ${result.awarded} points. 🎉`;

      showNotice(`+${result.awarded} points added!`);
    } else {
      messageElement.textContent =
        "Not quite right. Better luck next time!";
    }

    updatePoints(result.points);

    submitButton.textContent = "Completed";

    document.querySelectorAll(".quiz-option").forEach(button => {
      button.disabled = true;
    });

    await loadWallet();

  } catch (error) {
    submitButton.disabled = false;
    submitButton.textContent = "Try Again";
    showNotice(error.message);
  }
}

// Load wallet history
async function loadWallet() {
  try {
    const data = await api("/api/wallet/history");
    const container = document.getElementById("wallet-history");

    container.innerHTML = "";

    const items = data.items || [];

    if (items.length === 0) {
      container.innerHTML =
        '<div class="loading">No transactions yet.</div>';
      return;
    }

    items.forEach(item => {
      const row = document.createElement("div");
      row.className = "history-item";

      const details = document.createElement("div");

      const title = document.createElement("strong");
      title.textContent = item.title || item.type || "Transaction";

      const date = document.createElement("p");
      date.className = "muted";

      const parsedDate = new Date(item.created_at);

      date.textContent = Number.isNaN(parsedDate.getTime())
        ? ""
        : parsedDate.toLocaleString();

      details.append(title, date);

      const points = document.createElement("strong");

      const amount = Number(item.points) || 0;

      points.textContent =
        `${amount > 0 ? "+" : ""}${amount} PTS`;

      row.append(details, points);
      container.append(row);
    });

  } catch (error) {
    document.getElementById("wallet-history").innerHTML =
      '<div class="loading">Could not load transaction history.</div>';
  }
}

// Start application
async function start() {
  setupNavigation();

  document.getElementById("quiz-submit")
    .addEventListener("click", submitQuiz);

  if (!initData) {
    document.getElementById("tasks").innerHTML =
      '<div class="loading">Open Rewardio from its Telegram bot menu.</div>';

    document.getElementById("home-tasks").innerHTML =
      '<div class="loading">Telegram login is required.</div>';

    document.getElementById("greeting").textContent =
      "Telegram login is required.";

    document.getElementById("points").textContent = "0";

    document.getElementById("wallet-points").textContent = "0";

    document.getElementById("profile-points").textContent = "0 PTS";

    showNotice("Please open Rewardio inside Telegram.");

    return;
  }

  try {
    await loadProfile();

    await Promise.all([
      loadTasks(),
      loadQuiz(),
      loadWallet()
    ]);

  } catch (error) {
    showNotice(error.message);

    document.getElementById("tasks").innerHTML =
      '<div class="loading">Unable to load application data.</div>';

    document.getElementById("home-tasks").innerHTML =
      '<div class="loading">Unable to load application data.</div>';
  }
}

start();
