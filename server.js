// Import required packages
const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");

// Load environment variables from .env file
dotenv.config();

// Create an Express application
const app = express();

// Middleware to parse incoming JSON data
app.use(express.json());

// Import database connection
const connectDB = require("./config/db");

// Connect to MongoDB
connectDB();

// Import user routes
const userRoutes = require("./routes/userRoutes");

// Use user routes
app.use("/api/users", userRoutes);

// Default route
app.get("/", (req, res) => {
    res.send("User Management System API is running...");
});

// Define the server port
const PORT = process.env.PORT || 5000;

// Start the server
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});