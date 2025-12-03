const Trip = require('../models/Trip');
const Driver = require('../models/Driver');
const logger = require('../utils/logger');

// @desc    Create a new trip
// @route   POST /api/trips
// @access  Private
exports.createTrip = async (req, res) => {
    try {
        const { vehicleType, pickup, drop, fare } = req.body;

        const trip = await Trip.create({
            riderId: req.user.id,
            vehicleType,
            pickup: {
                address: pickup.address,
                location: {
                    type: 'Point',
                    coordinates: [pickup.lng, pickup.lat]
                }
            },
            drop: {
                address: drop.address,
                location: {
                    type: 'Point',
                    coordinates: [drop.lng, drop.lat]
                }
            },
            fare: {
                amount: fare,
            },
            status: 'searching'
        });

        // Trigger matching logic (simplified for now)
        // In a real app, this would be an event or background job
        findDriver(trip._id);

        res.status(201).json({ success: true, data: trip });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// Simplified matching logic
const findDriver = async (tripId) => {
    try {
        const trip = await Trip.findById(tripId);
        if (!trip) return;

        // Find nearest online driver of same vehicle type
        const drivers = await Driver.find({
            vehicleType: trip.vehicleType,
            status: 'online',
            location: {
                $near: {
                    $geometry: trip.pickup.location,
                    $maxDistance: 5000 // 5km
                }
            }
        }).limit(1);

        if (drivers.length > 0) {
            const driver = drivers[0];
            // Assign driver (in real app, send offer first)
            trip.driverId = driver._id;
            trip.status = 'driver_assigned';
            trip.otp = Math.floor(1000 + Math.random() * 9000).toString();
            await trip.save();

            // Update driver status
            driver.status = 'busy';
            await driver.save();

            logger.info(`Driver ${driver._id} assigned to trip ${trip._id}`);
        } else {
            logger.info(`No drivers found for trip ${trip._id}`);
        }
    } catch (err) {
        logger.error(`Matching error: ${err.message}`);
    }
};

// @desc    Get trip details
// @route   GET /api/trips/:id
// @access  Private
exports.getTrip = async (req, res) => {
    try {
        const trip = await Trip.findById(req.params.id).populate('driverId').populate('riderId');
        if (!trip) {
            return res.status(404).json({ success: false, message: 'Trip not found' });
        }
        res.status(200).json({ success: true, data: trip });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Accept a trip (driver)
// @route   POST /api/trips/:id/accept
// @access  Private
exports.acceptTrip = async (req, res) => {
    try {
        const trip = await Trip.findById(req.params.id);

        if (!trip) {
            return res.status(404).json({ success: false, message: 'Trip not found' });
        }

        if (trip.status !== 'searching') {
            return res.status(400).json({ success: false, message: 'Trip is not available' });
        }

        // Find driver profile
        const driver = await Driver.findOne({ userId: req.user.id });
        if (!driver) {
            return res.status(404).json({ success: false, message: 'Driver profile not found' });
        }

        // Update trip
        trip.driverId = driver._id;
        trip.status = 'driver_assigned';
        trip.otp = Math.floor(1000 + Math.random() * 9000).toString();
        await trip.save();

        // Update driver status
        driver.status = 'busy';
        await driver.save();

        // Populate driver and rider info
        await trip.populate('driverId');
        await trip.populate('riderId');

        logger.info(`Driver ${driver._id} accepted trip ${trip._id}`);

        res.status(200).json({ success: true, data: trip });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Reject a trip (driver)
// @route   POST /api/trips/:id/reject
// @access  Private
exports.rejectTrip = async (req, res) => {
    try {
        const trip = await Trip.findById(req.params.id);

        if (!trip) {
            return res.status(404).json({ success: false, message: 'Trip not found' });
        }

        logger.info(`Trip ${trip._id} rejected by driver`);

        res.status(200).json({ success: true, message: 'Trip rejected' });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Update trip status
// @route   PUT /api/trips/:id/status
// @access  Private
exports.updateTripStatus = async (req, res) => {
    try {
        const { status } = req.body;
        const trip = await Trip.findById(req.params.id);

        if (!trip) {
            return res.status(404).json({ success: false, message: 'Trip not found' });
        }

        // Validate status transitions
        const validStatuses = ['driver_assigned', 'driver_arrived', 'trip_started', 'trip_completed', 'cancelled'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }

        trip.status = status;

        if (status === 'trip_completed') {
            trip.completedAt = Date.now();

            // Update driver status back to online
            const driver = await Driver.findById(trip.driverId);
            if (driver) {
                driver.status = 'online';
                driver.metrics.totalTrips += 1;
                driver.metrics.totalEarnings += trip.fare.amount;
                await driver.save();
            }
        }

        await trip.save();
        await trip.populate('driverId');
        await trip.populate('riderId');

        logger.info(`Trip ${trip._id} status updated to ${status}`);

        res.status(200).json({ success: true, data: trip });
    } catch (err) {
        logger.error(err.message);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};
