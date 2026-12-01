
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: true,
            trim: true,
            minlength: 3,
            maxlength: 20
        },

        usernameLower: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },
        sessionTokenHash: {
           type: String,
            required: true
        },

        friends: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User"
            }
        ],

        incomingRequests: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User"
            }
        ],

        outgoingRequests: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User"
            }
        ]
    },
    { timestamps: true }
);

const User = mongoose.model("User", userSchema);

module.exports = User;
