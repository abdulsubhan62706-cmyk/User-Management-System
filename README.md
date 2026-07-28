# User Management System

A RESTful User Management System built using Node.js, Express.js, MongoDB, and JWT Authentication.

## Features

- User Registration
- User Login
- Password Hashing using bcrypt
- JWT Authentication
- Protected Routes
- CRUD Operations
- MongoDB Database

## Tech Stack

- Node.js
- Express.js
- MongoDB
- Mongoose
- JWT
- bcryptjs
- Postman

## Installation

Clone the repository

```bash
git clone <repository-url>
```

Install dependencies

```bash
npm install
```

Create a .env file

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
```

Run the server

```bash
npm run dev
```

## API Endpoints

| Method | Endpoint | Description |
|---------|----------|-------------|
| POST | /api/users | Register User |
| POST | /api/users/login | Login User |
| GET | /api/users | Get All Users |
| GET | /api/users/:id | Get User By ID |
| PUT | /api/users/:id | Update User |
| DELETE | /api/users/:id | Delete User |

## Author

Abdul Subhan