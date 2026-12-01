
const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
    {
        sender: {
            type: String,
            required: true,
            trim: true
        },

        receiver: {
            type: String,
            required: true,
            trim: true
        },

        text: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000
        }
    },
    {
        timestamps: true
    }
);

messageSchema.index({ sender: 1, receiver: 1, createdAt: 1 });

const Message = mongoose.model("Message", messageSchema);

module.exports = Message;
