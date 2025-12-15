let currentChatId = null;

document.addEventListener("DOMContentLoaded", () => {
  loadChatList();
  showEmptyState();
});

function showEmptyState() {
  const chatBox = document.getElementById("chat-box");
  chatBox.innerHTML = `
    <div class="empty-state">
      <div class="empty-state-icon">💬</div>
      <div>
        <h3 style="margin-bottom: 10px; color: #495057;">Welcome to Gemini Chat!</h3>
        <p>Select a chat or create a new one to get started</p>
      </div>
    </div>
  `;
}

async function loadChatList() {
  try {
    const response = await fetch("/get_chats");
    const chats = await response.json();
    const list = document.getElementById("chat-list");
    list.innerHTML = "";

    if (chats.length === 0) {
      list.innerHTML = `
        <div style="text-align: center; color: #adb5bd; padding: 20px; font-size: 14px;">
          No chats yet.<br>Create one to start!
        </div>
      `;
      return;
    }

    chats.forEach((chat) => {
      const div = document.createElement("div");
      div.className = "chat-item";
      div.innerText = chat.title;
      div.onclick = () => loadChat(chat.id, chat.title);

      // Highlight active chat
      if (currentChatId === chat.id) {
        div.classList.add("active");
      }

      list.appendChild(div);
    });
  } catch (error) {
    console.error("Error loading chat list:", error);
  }
}

async function createNewChat() {
  try {
    const response = await fetch("/new_chat", { method: "POST" });
    const data = await response.json();

    if (data.error) {
      alert("Error creating chat: " + data.error);
      return;
    }

    await loadChatList();
    loadChat(data.chat_id, data.title);
  } catch (error) {
    console.error("Error creating new chat:", error);
    alert("Failed to create new chat");
  }
}

async function loadChat(chatId, title) {
  try {
    currentChatId = chatId;
    document.getElementById("chat-header").innerText = title;
    const chatBox = document.getElementById("chat-box");
    chatBox.innerHTML =
      '<div style="text-align: center; padding: 20px; color: #adb5bd;">Loading...</div>';

    // Update active state in sidebar
    loadChatList();

    // Enable inputs
    document.getElementById("user-input").disabled = false;
    document.getElementById("send-btn").disabled = false;
    document.getElementById("user-input").focus();

    // Load messages from DB
    const response = await fetch(`/load_chat/${chatId}`);
    const messages = await response.json();

    if (messages.error) {
      chatBox.innerHTML = `<div class="message error-msg">Error loading chat: ${messages.error}</div>`;
      return;
    }

    chatBox.innerHTML = "";

    if (messages.length === 0) {
      chatBox.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">👋</div>
          <div>
            <p>Start a conversation!</p>
          </div>
        </div>
      `;
    } else {
      messages.forEach((msg) => {
        const style = msg.role === "user" ? "user-msg" : "bot-msg";
        chatBox.innerHTML += `<div class="message ${style}">${escapeHtml(
          msg.content
        )}</div>`;
      });
      scrollToBottom();
    }
  } catch (error) {
    console.error("Error loading chat:", error);
    document.getElementById(
      "chat-box"
    ).innerHTML = `<div class="message error-msg">Failed to load chat</div>`;
  }
}

function handleEnter(event) {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
}

async function sendMessage() {
  const inputField = document.getElementById("user-input");
  const chatBox = document.getElementById("chat-box");
  const message = inputField.value.trim();

  if (message === "" || !currentChatId) return;

  // Disable send button while processing
  const sendBtn = document.getElementById("send-btn");
  sendBtn.disabled = true;
  inputField.disabled = true;

  // Remove empty state if present
  const emptyState = chatBox.querySelector(".empty-state");
  if (emptyState) {
    chatBox.innerHTML = "";
  }

  // Show user message immediately
  chatBox.innerHTML += `<div class="message user-msg">${escapeHtml(
    message
  )}</div>`;
  inputField.value = "";
  scrollToBottom();

  // Show typing indicator
  const typingId = "typing-indicator";
  chatBox.innerHTML += `
    <div id="${typingId}" class="message bot-msg" style="opacity: 0.6;">
      <span style="display: inline-block; animation: pulse 1.5s ease-in-out infinite;">●</span>
      <span style="display: inline-block; animation: pulse 1.5s ease-in-out 0.2s infinite;">●</span>
      <span style="display: inline-block; animation: pulse 1.5s ease-in-out 0.4s infinite;">●</span>
    </div>
  `;
  scrollToBottom();

  try {
    const response = await fetch("/send_message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: currentChatId, message: message }),
    });

    const data = await response.json();

    // Remove typing indicator
    const typingIndicator = document.getElementById(typingId);
    if (typingIndicator) {
      typingIndicator.remove();
    }

    if (data.error) {
      chatBox.innerHTML += `<div class="message error-msg">Error: ${escapeHtml(
        data.error
      )}</div>`;
    } else {
      chatBox.innerHTML += `<div class="message bot-msg">${escapeHtml(
        data.reply
      )}</div>`;

      // Update header if title changed
      if (data.updated_title) {
        document.getElementById("chat-header").innerText = data.updated_title;
      }

      // Refresh sidebar to show updated title
      loadChatList();
    }

    scrollToBottom();
  } catch (error) {
    console.error("Error:", error);

    // Remove typing indicator
    const typingIndicator = document.getElementById(typingId);
    if (typingIndicator) {
      typingIndicator.remove();
    }

    chatBox.innerHTML += `<div class="message error-msg">Failed to send message. Please try again.</div>`;
    scrollToBottom();
  } finally {
    // Re-enable inputs
    sendBtn.disabled = false;
    inputField.disabled = false;
    inputField.focus();
  }
}

function scrollToBottom() {
  const chatBox = document.getElementById("chat-box");
  chatBox.scrollTop = chatBox.scrollHeight;
}

// Escape HTML to prevent XSS attacks
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Add CSS animation for typing indicator
const style = document.createElement("style");
style.textContent = `
  @keyframes pulse {
    0%, 100% { opacity: 0.3; }
    50% { opacity: 1; }
  }
`;
document.head.appendChild(style);
