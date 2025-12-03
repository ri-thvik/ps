const Driver = require('../models/Driver');
const User = require('../models/User');
const logger = require('../utils/logger');

// @desc    Register as driver
// @route   POST /api/drivers/onboard
// @access  Private
exports.onboardDriver = async (req, res) => {
    try {
        const { vehicleType, vehicleNumber, vehicleModel, vehicleColor } = req.body;

        let driver = await Driver.findOne({ userId: req.user.id });
        if (driver) {
            return res.status(400).json({ success: false, message: 'User is already a driver' });
        }

        driver = await Driver.create({
            userId: req.user.id,
            vehicleType,
            vehicleNumber,
            vehicleModel,
            vehicleColor,
            // Initialize location with default coordinates (Bangalore)
            location: {
                type: 'Point',
                coordinates: [77.5946, 12.9716], // [lng, lat]
                lastUpdate: Date.now()
            }
        });

        // Update user role
        await User.findByIdAndUpdate(req.user.id, { role: 'driver' });

        // Populate userId before sending response
        await driver.populate('userId');

        res.status(201).json({ success: true, data: driver });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Get current driver profile
// @route   GET /api/drivers/me
// @access  Private
exports.getDriverProfile = async (req, res) => {
    try {
        const driver = await Driver.findOne({ userId: req.user.id }).populate('userId');
        if (!driver) {
            return res.status(404).json({ success: false, message: 'Driver profile not found' });
        }
        res.status(200).json({ success: true, data: driver });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Update driver status (online/offline)
// @route   PUT /api/drivers/status
// @access  Private
exports.updateStatus = async (req, res) => {
    try {
        const { status, lat, lng } = req.body;

        const driver = await Driver.findOne({ userId: req.user.id });
        if (!driver) {
            return res.status(404).json({ success: false, message: 'Driver profile not found' });
        }

        driver.status = status;
        if (lat && lng) {
            driver.location = {
                type: 'Point',
                coordinates: [lng, lat],
                lastUpdate: Date.now()
            };
        }
        await driver.save();

        res.status(200).json({ success: true, data: driver });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};
