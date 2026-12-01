
require("dotenv").config();

const connectDB = require("./database");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const crypto = require("crypto");

const Message = require("./models/Message");
const User = require("./models/User");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

const activeUsers = new Map();

// Create a hash of a session token.
function hashToken(token) {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
}

// Find an active user using their session token.
function findUserByToken(token) {
    return [...activeUsers.values()].find(
        user => user.token === token
    );
}

// Broadcast currently connected users.
function broadcastOnlineUsers() {
    const users = [...activeUsers.values()]
        .filter(user => user.socketId)
        .map(user => user.username);

    io.emit("online-users", users);
}

// Homepage.
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../public/index.html"));
});

// Health check.
app.get("/health", (req, res) => {
    res.json({
        message: "Yaploop server is working!"
    });
});


// JOIN YAPLOOP
app.post("/api/join", async (req, res) => {
    try {
        const username = req.body.username?.trim();

        if (!username || username.length < 3 || username.length > 20) {
            return res.status(400).json({
                error: "Username must be 3–20 characters."
            });
        }

        if (!/^[a-zA-Z0-9_]+$/.test(username)) {
            return res.status(400).json({
                error: "Use only letters, numbers, and underscores."
            });
        }

        const key = username.toLowerCase();

        const existingUser = await User.findOne({
            usernameLower: key
        });

        let token;

        if (existingUser) {
            token = req.body.token;

            if (!token || typeof token !== "string") {
                return res.status(409).json({
                    error: "This username is already registered. Use your original browser to return."
                });
            }

            if (hashToken(token) !== existingUser.sessionTokenHash) {
                return res.status(403).json({
                    error: "Invalid session. This username belongs to another browser."
                });
            }

        } else {
            token = crypto.randomUUID();

            await User.create({
                username,
                usernameLower: key,
                sessionTokenHash: hashToken(token)
            });
        }

        // Do not allow another session to take an online username.
        const activeUser = activeUsers.get(key);

        if (
            activeUser?.socketId &&
            activeUser.token !== token
        ) {
            return res.status(409).json({
                error: "That username is already online."
            });
        }

        // Preserve the existing socket if this is the same session.
        activeUsers.set(key, {
            username: existingUser ? existingUser.username : username,
            token,
            socketId: activeUser?.token === token
                ? activeUser.socketId
                : null
        });

        res.json({
            username: existingUser ? existingUser.username : username,
            token
        });

    } catch (error) {
        console.error("Join error:", error);

        res.status(500).json({
            error: "Could not join Yaploop. Please try again."
        });
    }
});


// SEARCH FOR USERS
app.post("/api/users/search", async (req, res) => {
    try {
        const { username, token } = req.body;

        if (!token || typeof token !== "string") {
            return res.status(401).json({
                error: "Please join Yaploop again."
            });
        }

        const searchName = username?.trim();

        if (!searchName || !/^[a-zA-Z0-9_]{3,20}$/.test(searchName)) {
            return res.status(400).json({
                error: "Enter a valid username."
            });
        }

        const currentUser = await User.findOne({
            sessionTokenHash: hashToken(token)
        });

        if (!currentUser) {
            return res.status(401).json({
                error: "Invalid session. Please join again."
            });
        }

        const foundUser = await User.findOne({
            usernameLower: searchName.toLowerCase()
        });

        if (!foundUser || foundUser._id.equals(currentUser._id)) {
            return res.status(404).json({
                error: "User not found."
            });
        }

        const alreadyFriends = currentUser.friends.some(
            id => id.equals(foundUser._id)
        );

        const requestSent = currentUser.outgoingRequests.some(
            id => id.equals(foundUser._id)
        );

        const requestReceived = currentUser.incomingRequests.some(
            id => id.equals(foundUser._id)
        );

        res.json({
            user: {
                id: foundUser._id,
                username: foundUser.username,
                alreadyFriends,
                requestSent,
                requestReceived
            }
        });

    } catch (error) {
        console.error("User search error:", error);

        res.status(500).json({
            error: "Could not search for this user."
        });
    }
});


// SEND FRIEND REQUEST
app.post("/api/friends/request", async (req, res) => {
    try {
        const { userId, token } = req.body;

        if (!token || !userId) {
            return res.status(400).json({
                error: "Missing required information."
            });
        }

        if (!/^[a-fA-F0-9]{24}$/.test(userId)) {
            return res.status(400).json({
                error: "Invalid user."
            });
        }

        const currentUser = await User.findOne({
            sessionTokenHash: hashToken(token)
        });

        if (!currentUser) {
            return res.status(401).json({
                error: "Invalid session. Please join again."
            });
        }

        const targetUser = await User.findById(userId);

        if (!targetUser) {
            return res.status(404).json({
                error: "User not found."
            });
        }

        if (currentUser._id.equals(targetUser._id)) {
            return res.status(400).json({
                error: "You cannot add yourself!"
            });
        }

        if (currentUser.friends.some(id => id.equals(targetUser._id))) {
            return res.status(409).json({
                error: "You are already friends."
            });
        }

        if (currentUser.outgoingRequests.some(id => id.equals(targetUser._id))) {
            return res.status(409).json({
                error: "Friend request already sent."
            });
        }

        if (currentUser.incomingRequests.some(id => id.equals(targetUser._id))) {
            return res.status(409).json({
                error: "This user has already sent you a request. Accept it instead!"
            });
        }

        currentUser.outgoingRequests.push(targetUser._id);
        targetUser.incomingRequests.push(currentUser._id);

        await currentUser.save();
        await targetUser.save();

        res.json({
            message: `Friend request sent to ${targetUser.username}!`
        });

    } catch (error) {
        console.error("Friend request error:", error);

        res.status(500).json({
            error: "Could not send friend request."
        });
    }
});


// LOAD FRIENDS AND INCOMING REQUESTS
app.post("/api/friends/list", async (req, res) => {
    try {
        const { token } = req.body;

        if (!token || typeof token !== "string") {
            return res.status(401).json({
                error: "Please join again."
            });
        }

        const user = await User.findOne({
            sessionTokenHash: hashToken(token)
        })
            .populate("friends", "username")
            .populate("incomingRequests", "username");

        if (!user) {
            return res.status(401).json({
                error: "Invalid session."
            });
        }

        res.json({
            friends: user.friends,
            requests: user.incomingRequests
        });

    } catch (error) {
        console.error("Friend list error:", error);

        res.status(500).json({
            error: "Could not load friends."
        });
    }
});


// ACCEPT FRIEND REQUEST
app.post("/api/friends/accept", async (req, res) => {
    try {
        const { token, userId } = req.body;

        if (!token || !userId) {
            return res.status(400).json({
                error: "Missing information."
            });
        }

        if (!/^[a-fA-F0-9]{24}$/.test(userId)) {
            return res.status(400).json({
                error: "Invalid user."
            });
        }

        const currentUser = await User.findOne({
            sessionTokenHash: hashToken(token)
        });

        if (!currentUser) {
            return res.status(401).json({
                error: "Invalid session."
            });
        }

        const requester = await User.findById(userId);

        if (!requester) {
            return res.status(404).json({
                error: "User not found."
            });
        }

        const hasRequest = currentUser.incomingRequests.some(
            id => id.equals(requester._id)
        );

        if (!hasRequest) {
            return res.status(400).json({
                error: "No pending request from this user."
            });
        }

        currentUser.incomingRequests.pull(requester._id);
        requester.outgoingRequests.pull(currentUser._id);

        if (!currentUser.friends.some(id => id.equals(requester._id))) {
            currentUser.friends.push(requester._id);
        }

        if (!requester.friends.some(id => id.equals(currentUser._id))) {
            requester.friends.push(currentUser._id);
        }

        await currentUser.save();
        await requester.save();

        res.json({
            message: "Friend request accepted! (●'◡'●)"
        });

    } catch (error) {
        console.error("Accept request error:", error);

        res.status(500).json({
            error: "Could not accept request."
        });
    }
});


// LEAVE YAPLOOP
app.post("/api/leave", (req, res) => {
    const { token } = req.body;

    const user = findUserByToken(token);

    if (!user) {
        return res.status(404).json({
            error: "Session not found."
        });
    }

    const key = user.username.toLowerCase();

    if (user.socketId) {
        io.to(user.socketId).emit("session-ended");

        io.sockets.sockets
            .get(user.socketId)
            ?.disconnect(true);
    }

    activeUsers.delete(key);
    broadcastOnlineUsers();

    res.json({
        message: "You left Yaploop."
    });
});


// SOCKET.IO CONNECTION
io.on("connection", socket => {

    // REGISTER OR RESTORE USER SESSION
    socket.on("register-session", async token => {
        try {
            if (typeof token !== "string" || !token) {
                socket.emit("session-invalid");
                return;
            }

            const dbUser = await User.findOne({
                sessionTokenHash: hashToken(token)
            });

            if (!dbUser) {
                socket.emit("session-invalid");
                return;
            }

            const key = dbUser.usernameLower;

            activeUsers.set(key, {
                username: dbUser.username,
                token,
                socketId: socket.id
            });

            socket.data.username = dbUser.username;
            socket.data.token = token;

            broadcastOnlineUsers();

        } catch (error) {
            console.error("Session registration error:", error);

            socket.emit(
                "chat-error",
                "Could not connect your session."
            );
        }
    });


    // LOAD CONVERSATION HISTORY
    socket.on("load-messages", async otherUsername => {
        try {
            const user = findUserByToken(socket.data.token);

            if (!user || user.socketId !== socket.id) {
                socket.emit("session-invalid");
                return;
            }

            if (
                typeof otherUsername !== "string" ||
                !/^[a-zA-Z0-9_]{3,20}$/.test(otherUsername) ||
                otherUsername.toLowerCase() === user.username.toLowerCase()
            ) {
                return;
            }

            const currentUser = await User.findOne({
                usernameLower: user.username.toLowerCase()
            });

            const otherUser = await User.findOne({
                usernameLower: otherUsername.toLowerCase()
            });

            if (!currentUser || !otherUser) {
                socket.emit("chat-error", "User not found.");
                return;
            }

            const areFriends = currentUser.friends.some(
                id => id.equals(otherUser._id)
            );

            if (!areFriends) {
                socket.emit(
                    "chat-error",
                    "You can only chat with accepted friends."
                );
                return;
            }

            const messages = await Message.find({
                $or: [
                    {
                        sender: currentUser.username,
                        receiver: otherUser.username
                    },
                    {
                        sender: otherUser.username,
                        receiver: currentUser.username
                    }
                ]
            })
                .sort({ createdAt: -1 })
                .limit(100)
                .lean();

            socket.emit("conversation-history", {
                username: otherUser.username,
                messages: messages.reverse()
            });

        } catch (error) {
            console.error("Message history error:", error.message);

            socket.emit(
                "chat-error",
                "Could not load messages."
            );
        }
    });


    // SEND PRIVATE MESSAGE
    socket.on("private-message", async data => {
        try {
            const user = findUserByToken(socket.data.token);

            if (!user || user.socketId !== socket.id) {
                socket.emit("session-invalid");
                return;
            }

            const receiverName = data?.receiver;

            const messageText = typeof data?.text === "string"
                ? data.text.trim()
                : "";

            if (
                typeof receiverName !== "string" ||
                !/^[a-zA-Z0-9_]{3,20}$/.test(receiverName) ||
                receiverName.toLowerCase() === user.username.toLowerCase() ||
                !messageText ||
                messageText.length > 2000
            ) {
                socket.emit("chat-error", "Invalid message.");
                return;
            }

            const currentUser = await User.findOne({
                usernameLower: user.username.toLowerCase()
            });

            const targetUser = await User.findOne({
                usernameLower: receiverName.toLowerCase()
            });

            if (!currentUser || !targetUser) {
                socket.emit("chat-error", "User not found.");
                return;
            }

            const areFriends = currentUser.friends.some(
                id => id.equals(targetUser._id)
            );

            const areMutualFriends = targetUser.friends.some(
                id => id.equals(currentUser._id)
            );

            if (!areFriends || !areMutualFriends) {
                socket.emit(
                    "chat-error",
                    "You can only message accepted friends."
                );
                return;
            }

            // SAVE MESSAGE FIRST, EVEN IF THE FRIEND IS OFFLINE.
            const savedMessage = await Message.create({
                sender: currentUser.username,
                receiver: targetUser.username,
                text: messageText
            });

            const message = savedMessage.toObject();

            // Show the saved message to the sender.
            socket.emit("private-message", message);

            // Deliver immediately if the friend is online.
            const receiver = activeUsers.get(
                targetUser.username.toLowerCase()
            );

            if (receiver?.socketId) {
                io.to(receiver.socketId).emit(
                    "private-message",
                    message
                );
            }

        } catch (error) {
            console.error("Sending message error:", error.message);

            socket.emit(
                "chat-error",
                "Could not send your message."
            );
        }
    });


    // HANDLE DISCONNECTION
    socket.on("disconnect", () => {
        const user = findUserByToken(socket.data.token);

        if (user && user.socketId === socket.id) {
            user.socketId = null;
            broadcastOnlineUsers();
        }
    });

});


// START SERVER
async function startServer() {
    await connectDB();

    const PORT = process.env.PORT || 5000;

    server.listen(PORT, () => {
        console.log(`Yaploop running at http://localhost:${PORT}`);
    });
}

startServer();
