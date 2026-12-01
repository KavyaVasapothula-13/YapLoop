
const joinForm = document.getElementById("joinForm");
const usernameInput = document.getElementById("username");
const errorMessage = document.getElementById("errorMessage");
const joinButton = document.getElementById("joinButton");

joinForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = usernameInput.value.trim();

    errorMessage.textContent = "";

    if (username.length < 3 || username.length > 20) {
        errorMessage.textContent = "Username must be 3–20 characters.";
        return;
    }

    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
        errorMessage.textContent =
            "Use only letters, numbers, and underscores.";
        return;
    }

    joinButton.disabled = true;
    joinButton.textContent = "Joining...";

    try {
        const response = await fetch("/api/join", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
               username,
               token: localStorage.getItem("yaploopToken")
        })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error);
        }

        localStorage.setItem("yaploopUsername", data.username);
        localStorage.setItem("yaploopToken", data.token);

        window.location.href = "/chat.html";

    } catch (error) {
        errorMessage.textContent =
            error.message || "Something went wrong. Try again.";
    } finally {
        joinButton.disabled = false;
        joinButton.textContent = "Start Chatting";
    }
});
