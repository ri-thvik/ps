require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const connectDB = require('./src/config/database');
const redis = require('./src/config/redis');
const logger = require('./src/utils/logger');
const authRoutes = require('./src/routes/authRoutes');

// Initialize App
const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*", // Allow all for dev, restrict in prod
        methods: ["GET", "POST"]
    }
});

// Socket.io Connection
require('./src/socket/socketHandler')(io);

// Middleware
app.use(cors());
app.use(helmet());
app.use(express.json());

// Database Connection
connectDB();

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/drivers', require('./src/routes/driverRoutes'));
app.use('/api/trips', require('./src/routes/tripRoutes'));

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    logger.info(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});
