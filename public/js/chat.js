
const username = localStorage.getItem("yaploopUsername");
const token = localStorage.getItem("yaploopToken");

const currentUsername = document.getElementById("currentUsername");
const logoutButton = document.getElementById("logoutButton");

const searchForm = document.getElementById("searchForm");
const searchUsername = document.getElementById("searchUsername");
const searchResult = document.getElementById("searchResult");

const incomingRequests = document.getElementById("incomingRequests");
const friendsList = document.getElementById("friendsList");

const emptyChat = document.getElementById("emptyChat");
const conversation = document.getElementById("conversation");
const chatUsername = document.getElementById("chatUsername");
const messagesContainer = document.getElementById("messages");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");

let selectedUser = null;
let friends = [];

if (!username || !token) {
    window.location.href = "/";
} else {
    currentUsername.textContent = username;
}

const socket = io();

async function apiRequest(url, body = {}) {
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ ...body, token })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "Something went wrong.");
    }

    return data;
}

// Register socket session
socket.on("connect", () => {
    socket.emit("register-session", token);
    loadFriends();
});

socket.on("session-invalid", () => {
    localStorage.removeItem("yaploopUsername");
    localStorage.removeItem("yaploopToken");
    alert("Your session has expired. Please join again.");
    window.location.href = "/";
});

socket.on("session-ended", () => {
    localStorage.removeItem("yaploopUsername");
    localStorage.removeItem("yaploopToken");
    window.location.href = "/";
});

// Load friends and incoming requests
async function loadFriends() {
    try {
        const data = await apiRequest("/api/friends/list");

        friends = data.friends;

        renderFriends(data.friends);
        renderRequests(data.requests);

    } catch (error) {
        console.error("Loading friends:", error);
        friendsList.textContent = error.message;
    }
}

// Display accepted friends
function renderFriends(friendUsers) {
    friendsList.innerHTML = "";

    if (friendUsers.length === 0) {
        friendsList.textContent = "No friends yet. Find someone! 🔎";
        return;
    }

    friendUsers.forEach(friend => {
        const item = document.createElement("li");
        const button = document.createElement("button");

        button.type = "button";
        button.className = "online-user-button";
        button.textContent = friend.username;

        button.addEventListener("click", () => {
            openConversation(friend.username);
        });

        item.appendChild(button);
        friendsList.appendChild(item);
    });
}

// Display incoming friend requests
function renderRequests(requests) {
    incomingRequests.innerHTML = "";

    if (requests.length === 0) {
        incomingRequests.textContent = "No new requests.";
        return;
    }

    requests.forEach(request => {
        const item = document.createElement("li");

        const name = document.createElement("span");
        name.textContent = request.username + " ";

        const acceptButton = document.createElement("button");
        acceptButton.type = "button";
        acceptButton.textContent = "Accept";

        acceptButton.addEventListener("click", async () => {
            acceptButton.disabled = true;

            try {
                const result = await apiRequest(
                    "/api/friends/accept",
                    { userId: request._id }
                );

                alert(result.message);
                await loadFriends();

            } catch (error) {
                alert(error.message);
                acceptButton.disabled = false;
            }
        });

        item.append(name, acceptButton);
        incomingRequests.appendChild(item);
    });
}

// Search for a username
searchForm.addEventListener("submit", async event => {
    event.preventDefault();

    const search = searchUsername.value.trim();

    if (!search) return;

    searchResult.textContent = "Searching...";

    try {
        const data = await apiRequest("/api/users/search", {
            username: search
        });

        const foundUser = data.user;

        searchResult.innerHTML = "";

        const name = document.createElement("p");
        name.textContent = foundUser.username;

        const actionButton = document.createElement("button");
        actionButton.type = "button";

        if (foundUser.alreadyFriends) {
            actionButton.textContent = "Already friends";
            actionButton.disabled = true;

        } else if (foundUser.requestSent) {
            actionButton.textContent = "Request sent";
            actionButton.disabled = true;

        } else if (foundUser.requestReceived) {
            actionButton.textContent = "Check friend requests";
            actionButton.disabled = true;

        } else {
            actionButton.textContent = "Add Friend";

            actionButton.addEventListener("click", async () => {
                actionButton.disabled = true;

                try {
                    const result = await apiRequest(
                        "/api/friends/request",
                        { userId: foundUser.id }
                    );

                    actionButton.textContent = "Request sent";
                    alert(result.message);

                } catch (error) {
                    alert(error.message);
                    actionButton.disabled = false;
                }
            });
        }

        searchResult.append(name, actionButton);

    } catch (error) {
        searchResult.textContent = error.message;
    }
});

// Open a conversation with an accepted friend
function openConversation(otherUser) {
    const isFriend = friends.some(
        friend => friend.username.toLowerCase() === otherUser.toLowerCase()
    );

    if (!isFriend) {
        alert("You can only chat with your accepted friends.");
        return;
    }

    selectedUser = otherUser;

    emptyChat.hidden = true;
    conversation.hidden = false;

    chatUsername.textContent = otherUser;
    messagesContainer.textContent = "Loading messages...";

    socket.emit("load-messages", otherUser);
    messageInput.focus();
}

// Load previous messages
socket.on("conversation-history", data => {
    if (
        !selectedUser ||
        data.username.toLowerCase() !== selectedUser.toLowerCase()
    ) {
        return;
    }

    messagesContainer.innerHTML = "";

    if (data.messages.length === 0) {
        messagesContainer.textContent = "Say hi! 👋";
        return;
    }

    data.messages.forEach(displayMessage);
});

// Display a message safely
function displayMessage(message) {
    const messageElement = document.createElement("div");

    const isMine =
        message.sender.toLowerCase() === username.toLowerCase();

    messageElement.className = isMine
        ? "message message-mine"
        : "message message-theirs";

    const sender = document.createElement("strong");
    sender.textContent = isMine ? "You" : message.sender;

    const text = document.createElement("p");
    text.textContent = message.text;

    const time = document.createElement("small");
    time.textContent = new Date(message.createdAt).toLocaleTimeString(
        [],
        { hour: "2-digit", minute: "2-digit" }
    );

    messageElement.append(sender, text, time);
    messagesContainer.appendChild(messageElement);

    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Send a message
messageForm.addEventListener("submit", event => {
    event.preventDefault();

    const text = messageInput.value.trim();

    if (!text || !selectedUser) return;

    socket.emit("private-message", {
        receiver: selectedUser,
        text
    });

    messageInput.value = "";
    messageInput.focus();
});

// Receive messages
socket.on("private-message", message => {
    if (!selectedUser) return;

    const belongsToConversation =
        (
            message.sender.toLowerCase() === username.toLowerCase() &&
            message.receiver.toLowerCase() === selectedUser.toLowerCase()
        ) ||
        (
            message.receiver.toLowerCase() === username.toLowerCase() &&
            message.sender.toLowerCase() === selectedUser.toLowerCase()
        );

    if (belongsToConversation) {
        displayMessage(message);
    }
});

// Display server errors
socket.on("chat-error", error => {
    alert(error);
});

// Leave Yaploop
logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;

    try {
        await fetch("/api/leave", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ token })
        });
    } catch (error) {
        console.error("Leave error:", error);
    }

    socket.disconnect();

    localStorage.removeItem("yaploopUsername");
    localStorage.removeItem("yaploopToken");

    window.location.href = "/";
});
