const express = require('express');
const { onboardDriver, getDriverProfile, updateStatus } = require('../controllers/driverController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.post('/onboard', protect, onboardDriver);
router.get('/me', protect, getDriverProfile);
router.put('/status', protect, updateStatus);

module.exports = router;
