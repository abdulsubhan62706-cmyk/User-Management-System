const express = require("express");

const protect = require("../middleware/auth");

const router = express.Router();

const {
    createUser,
    loginUser,
    getUsers,
    getUserById,
    updateUser,
    deleteUser,
} = require("../controllers/userController");

// Create User
router.post("/", createUser);

router.post("/login", loginUser);

// Get All Users
router.get("/", protect, getUsers);

// Get Single User
router.get("/:id", protect, getUserById);

// Update User
router.put("/:id", protect, updateUser);

// Delete User
router.delete("/:id", protect, deleteUser);

module.exports = router;