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
let adInProgress = false;

const AD_REWARD = 5;

// Helpers
function showNotice(message) {
  if (!notice) return;

  notice.textContent = message;
  notice.classList.add("show");

  setTimeout(() => {
    notice.classList.remove("show");
  }, 3500);
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

// Create rewarded ad card
function renderAdCard(containerId) {
  const container = document.getElementById(containerId);

  if (!container) return;

  const card = document.createElement("article");
  card.className = "task";

  const icon = document.createElement("div");
  icon.className = "task-icon";
  icon.textContent = "🎁";

  const info = document.createElement("div");
  info.className = "task-info";

  const title = document.createElement("h3");
  title.textContent = "Watch an Ad";

  const description = document.createElement("p");
  description.textContent =
    "Watch a rewarded ad and earn points.";

  const reward = document.createElement("div");
  reward.className = "reward";
  reward.textContent = `+${AD_REWARD} points`;

  info.append(title, description, reward);

  const button = document.createElement("button");
  button.textContent = `Watch Ad +${AD_REWARD}`;
  button.className = "watch-ad-button";

  button.addEventListener("click", () => {
    watchRewardedAd(button);
  });

  card.append(icon, info, button);
  container.append(card);
}

// Check Monetag SDK availability
function getMonetagFunction() {
  return window.show_12569820;
}

// Wait for server-side postback confirmation
async function waitForAdReward(ymid) {
  const attempts = 20;

  for (let i = 0; i < attempts; i++) {
    await wait(1500);

    const result = await api(
      `/api/ads/status/${encodeURIComponent(ymid)}`
    );

    if (result.status === "rewarded") {
      return result;
    }

    if (result.status === "not_valued") {
      return result;
    }
  }

  return null;
}

// Watch rewarded ad
async function watchRewardedAd(button) {
  if (adInProgress) return;

  if (!initData) {
    showNotice("Please open Rewardio inside Telegram.");
    return;
  }

  const showAd = getMonetagFunction();

  if (typeof showAd !== "function") {
    showNotice("The ad is not ready. Please try again later.");
    return;
  }

  adInProgress = true;

  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Preparing ad...";

  try {
    // Create a unique ad record on our server
    const created = await api("/api/ads/create", {
      method: "POST",
      body: "{}"
    });

    const ymid = created.ymid;

    if (!ymid) {
      throw new Error("Could not prepare the ad.");
    }

    button.textContent = "Loading ad...";

    // Show Rewarded Interstitial
    const adResult = await showAd({
      ymid,
      requestVar: "rewardio_watch_button"
    });

    // The SDK may resolve even when the event is not monetized.
    if (adResult?.reward_event_type !== "valued") {
      showNotice("This ad did not qualify for a reward.");
      return;
    }

    button.textContent = "Verifying reward...";

    // Wait for the Monetag server-to-server postback
    const confirmation = await waitForAdReward(ymid);

    if (confirmation?.status === "rewarded") {
      await loadProfile();
      await loadWallet();

      showNotice(`Success! You earned ${AD_REWARD} points! 🎉`);

      if (tg?.HapticFeedback) {
        tg.HapticFeedback.notificationOccurred("success");
      }

    } else if (confirmation?.status === "not_valued") {
      showNotice("This ad was not eligible for points.");

    } else {
      showNotice(
        "Your ad is awaiting confirmation. Please check your wallet shortly."
      );
    }

  } catch (error) {
    console.error("Rewarded ad error:", error);

    showNotice(
      "The ad could not be verified. Please try again later."
    );

  } finally {
    adInProgress = false;
    button.disabled = false;
    button.textContent = originalText;
  }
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

  // Add the ad card to both pages
  renderAdCard("tasks");
  renderAdCard("home-tasks");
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
